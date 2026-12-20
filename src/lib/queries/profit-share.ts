import { prisma } from '../db'
import { getCompany } from '../settings'
import { summarizeAging } from '../rules/aging'
import { addDays } from '../rules/dates'
import { salesPointsExcluded } from '../rules/brokerage'
import { collectedExVat, emptyCosts, overrunPercent, projectProfit, projectRates, sumCosts, type CostCategory, type CostSet } from '../rules/settlement'
import {
  contractPoints,
  POINT_ROLES,
  quarterKey,
  quarterMonths,
  quarterRange,
  shareByWeight,
  splitPayment,
  staffWeight,
  sumPoints,
  type PointRole,
  type ProfitSharePolicy,
} from '../rules/profit-share'

export async function getProfitSharePolicy(): Promise<ProfitSharePolicy & { updatedAt: Date }> {
  return prisma.profitSharePolicy.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} })
}

export function asPointRole(v: string | null | undefined): PointRole | null {
  return v && (POINT_ROLES as readonly string[]).includes(v) ? (v as PointRole) : null
}

/** Chức danh thuộc Ban Giám đốc: tầng Ban Giám đốc của Quỹ hiệu quả quý (05.1 Điều 7, 9b; 05.3 "Tham so" danh sách BGĐ) */
export const FUND_STATUS: Record<string, { label: string; tone: 'gray' | 'amber' | 'green' }> = {
  NHAP: { label: 'Đang lập', tone: 'gray' },
  DE_XUAT: { label: 'Giám đốc đã đề xuất, chờ HĐTV phê duyệt', tone: 'amber' },
  DA_DUYET: { label: 'HĐTV đã phê duyệt', tone: 'green' },
}

export const BOARD_ROLES = ['GIAM_DOC', 'PGD_KINH_DOANH', 'PGD_KY_THUAT'] as const

const contractInclude = {
  segment: { select: { contributionFloor: true } },
  budget: true,
  costs: { where: { status: 'DA_DUYET' }, select: { category: true, amount: true, date: true } },
  receivables: { select: { payments: { select: { amount: true, date: true } } } },
  brokerRegistration: { select: { kind: true, userId: true } },
} as const

type ContractForProfit = NonNullable<Awaited<ReturnType<typeof loadContractForProfit>>>

export async function loadContractForProfit(id: string) {
  return prisma.contract.findUnique({ where: { id }, include: contractInclude })
}

/**
 * Lợi nhuận đóng góp thực tế của công trình (05.1 Điều 3, 5; 05.3 sheet "Cong trinh"), tính như thẻ Dự toán - quyết toán:
 * doanh thu quyết toán (chưa có thì giá trị hợp đồng), chi phí trực tiếp đã duyệt, tiền đã thu đến trước ngày `until` (nếu có).
 */
export function contractActual(c: ContractForProfit, company: { overheadRate: number; warrantyReservePct: number }, until?: Date) {
  const costs: CostSet = emptyCosts()
  for (const x of c.costs) if (!until || x.date < until) costs[x.category as CostCategory] += x.amount
  const paid = c.receivables.flatMap((r) => r.payments).filter((p) => !until || p.date < until).reduce((s, p) => s + p.amount, 0)
  const b = c.budget
  const rates = projectRates(b, company)
  const revenue = b?.settledRevenue ?? c.value
  const result = projectProfit({
    revenue,
    costs,
    warrantyReserve: b ? b.warrantyReserve : !!c.warrantyDays,
    ...rates,
    brokerFee: c.brokerFee,
    contributionFloor: c.segment.contributionFloor,
    collected: collectedExVat(paid, c),
  })
  // Chi vượt dự toán (tổng chi trực tiếp so với dự toán đã lập), căn cứ giảm điểm 05.1 Điều 7.3
  const overrunPct = b ? overrunPercent(b.materials + b.labor + b.machinery + b.other, sumCosts(costs)) : null
  return { ...result, revenue, labor: costs.NHAN_CONG, overrunPct }
}

export type QuarterBuild = Awaited<ReturnType<typeof buildQuarter>>

/**
 * Tổng hợp quý: LNĐG đã thu ghi điểm theo hợp đồng (phần thu thêm so với các quý đã HĐTV duyệt), điểm theo người,
 * nhân sự cố định và trọng số tầng nhân viên, tỷ lệ nợ quá hạn cuối quý.
 */
export async function buildQuarter(year: number, quarter: number, policy: ProfitSharePolicy) {
  const key = quarterKey(year, quarter)
  const range = quarterRange(year, quarter)
  const lastDay = addDays(range.lt, -1)
  const company = await getCompany()
  const warnings: string[] = []

  // Hợp đồng có mã công trình đã nghiệm thu trước cuối quý (05.3: quý theo tháng nghiệm thu; doanh thu thu sau ghi vào quý thu tiền)
  const contracts = await prisma.contract.findMany({
    where: { projectCode: { not: null }, completedAt: { lt: range.lt }, status: { in: ['HOAN_THANH', 'THANH_LY'] } },
    include: contractInclude,
    orderBy: { projectCode: 'asc' },
  })
  const credits = await prisma.quarterFundContract.findMany({
    where: { contractId: { in: contracts.map((c) => c.id) }, fund: { status: 'DA_DUYET', id: { not: key } } },
    select: { contractId: true, credited: true },
  })
  const before = new Map<string, number>()
  for (const x of credits) before.set(x.contractId, (before.get(x.contractId) ?? 0) + x.credited)

  const rows = contracts.map((c) => {
    const a = contractActual(c, company, range.lt)
    const creditedBefore = before.get(c.id) ?? 0
    const credited = Math.max(0, a.contributionCollected - creditedBefore)
    const salesExcluded = c.brokerFee > 0 && salesPointsExcluded(c.salesRoleId, c.brokerRegistration)
    const penaltyRole = asPointRole(c.penaltyRole)
    if (a.overrunPct !== null && a.overrunPct >= company.overrunReportPct && !penaltyRole) {
      warnings.push(`${c.projectCode}: chi vượt dự toán ${a.overrunPct.toFixed(1).replace('.', ',')}% nhưng chưa xác định vai trò chịu trách nhiệm giảm điểm (05.1 Điều 7.3)`)
    }
    if (credited > 0 && (!c.salesRoleId || !c.techRoleId || !c.opsRoleId)) warnings.push(`${c.projectCode}: chưa giao đủ 03 vai trò (05.1 Điều 4.2)`)
    return {
      contract: c,
      actual: a,
      creditedBefore,
      credited,
      salesExcluded,
      penaltyRole,
      points: contractPoints({ contributionCollected: credited, holders: { KD: c.salesRoleId, KT: c.techRoleId, DH: c.opsRoleId }, salesExcluded, penaltyRole }, policy),
    }
  })

  const members = sumPoints(rows.flatMap((r) => r.points))
  const users = await prisma.user.findMany({ where: { id: { in: members.map((m) => m.userId) } }, select: { id: true, name: true, title: true, role: true } })
  const userMap = new Map(users.map((u) => [u.id, u]))
  const boardUsers = await prisma.user.findMany({ where: { role: { in: [...BOARD_ROLES] }, active: true }, select: { id: true, name: true, title: true, role: true }, orderBy: { name: 'asc' } })
  const board = boardUsers.map((u) => ({ user: u, points: members.find((m) => m.userId === u.id) ?? { userId: u.id, KD: 0, KT: 0, DH: 0, total: 0 } }))
  const outside = members.filter((m) => !boardUsers.some((u) => u.id === m.userId)).map((m) => ({ user: userMap.get(m.userId), points: m }))
  if (outside.length) {
    warnings.push(`Điểm của người không thuộc Ban Giám đốc (${outside.map((o) => o.user?.name ?? '').join(', ')}) chỉ ghi nhận, không chia tầng Ban Giám đốc (05.1 Điều 7: điểm đóng góp của Ban Giám đốc)`)
  }

  // Nhân sự cố định ngoài Ban Giám đốc: dòng lương CD, không thuộc BGĐ, của các bảng lương tháng trong quý
  const months = quarterMonths(year, quarter)
  const payrolls = await prisma.payroll.findMany({
    where: { id: { in: months } },
    include: { lines: { where: { kind: 'CD', board: false }, include: { employee: { select: { id: true, code: true, fullName: true, positionId: true } } } } },
    orderBy: { id: 'asc' },
  })
  const missing = months.filter((m) => !payrolls.some((p) => p.id === m && p.status === 'DA_DUYET'))
  if (missing.length) warnings.push(`Bảng lương tháng ${missing.map((m) => `${m.slice(5)}/${m.slice(0, 4)}`).join(', ')} chưa duyệt: tầng nhân viên dùng số liệu các tháng đã có`)
  const staffMap = new Map<string, { employee: { id: string; code: string; fullName: string }; positionName: string; titleSalary: number; kpiScores: number[]; months: number }>()
  for (const p of payrolls) {
    for (const l of p.lines) {
      const s = staffMap.get(l.employeeId) ?? { employee: l.employee, positionName: l.positionName, titleSalary: 0, kpiScores: [], months: 0 }
      s.titleSalary = l.titleSalary
      s.positionName = l.positionName
      s.months += 1
      if (l.kpiScore !== null) s.kpiScores.push(l.kpiScore)
      staffMap.set(l.employeeId, s)
    }
  }
  const staff = [...staffMap.values()].sort((a, b) => a.employee.code.localeCompare(b.employee.code)).map((s) => ({ ...s, ...staffWeight(s, policy) }))
  const departments = new Set(
    (await prisma.employee.findMany({ where: { id: { in: staff.map((s) => s.employee.id) } }, select: { position: { select: { department: true } } } })).map((e) => e.position.department),
  )
  if (departments.size >= 2) {
    warnings.push('Có từ 02 phòng chuyên môn có nhân viên: tầng nhân viên chia trước cho các phòng theo quỹ lương chức danh x điểm KPI phòng, Trưởng phòng đề xuất chia trong phòng (05.1 Điều 9b.3). Phần mềm chia chung toàn Công ty để tham khảo')
  }

  // Tỷ lệ nợ quá hạn trên 30 ngày tại ngày cuối quý: số đã thu tính đến hết quý
  const receivables = await prisma.receivable.findMany({ where: { issueDate: { lt: range.lt } }, select: { amount: true, dueDate: true, payments: { select: { amount: true, date: true } } } })
  const aging = summarizeAging(
    receivables.map((r) => ({ amount: r.amount, dueDate: r.dueDate, paidAmount: r.payments.filter((p) => p.date < range.lt).reduce((s, p) => s + p.amount, 0) })),
    lastDay,
  )

  // Lũy kế các quý trước trong năm (05.3 sheet "Quy" cột E)
  const prior = await prisma.quarterFund.findMany({ where: { year, quarter: { lt: quarter } }, select: { id: true, quarter: true, status: true, profitBeforeBonus: true, fund: true } })
  for (let q = 1; q < quarter; q++) {
    const f = prior.find((x) => x.quarter === q)
    if (!f) warnings.push(`Chưa có số liệu Quý ${q}/${year}: lợi nhuận lũy kế năm chưa gồm quý này`)
    else if (f.status !== 'DA_DUYET') warnings.push(`Quỹ Quý ${q}/${year} chưa được HĐTV phê duyệt`)
  }
  const priorProfit = prior.reduce((s, f) => s + f.profitBeforeBonus, 0)
  const priorFunds = prior.filter((f) => f.status === 'DA_DUYET').reduce((s, f) => s + f.fund, 0)

  // Thưởng đội thi công đã duyệt của các công trình nghiệm thu trong quý (05.3 sheet "Thang" cột I)
  const teamBonuses = await prisma.teamBonus.findMany({ where: { status: { in: ['DA_DUYET', 'DA_CHI'] }, contract: { completedAt: range } }, select: { amount: true } })

  return {
    key,
    range,
    rows,
    board,
    outside,
    staff,
    hasStaff: staff.length > 0,
    overdueRatio: aging.over30Ratio,
    overdueLimit: company.overdueRatioLimit,
    priorProfit,
    priorFunds,
    teamBonusSuggested: teamBonuses.reduce((s, t) => s + t.amount, 0),
    warnings,
  }
}

/** Dòng chia quỹ: tầng Ban Giám đốc theo tổng điểm; tầng nhân viên theo trọng số (05.1 Điều 9b, 9c) */
export function fundLines(build: QuarterBuild, tiers: { boardTier: number; staffTier: number }, policy: ProfitSharePolicy) {
  const boardShares = shareByWeight(tiers.boardTier, build.board.map((b) => b.points.total))
  const staffShares = shareByWeight(tiers.staffTier, build.staff.map((s) => s.weight))
  const lines = [
    ...build.board.map((b, k) => ({
      tier: 'BGD',
      userId: b.user.id,
      employeeId: null as string | null,
      name: b.user.name,
      title: b.user.title,
      salesPts: b.points.KD,
      techPts: b.points.KT,
      opsPts: b.points.DH,
      titleSalary: null as number | null,
      avgKpi: null as number | null,
      months: null as number | null,
      weight: b.points.total,
      share: boardShares[k],
      note: null as string | null,
    })),
    ...build.staff.map((s, k) => ({
      tier: 'NV',
      userId: null as string | null,
      employeeId: s.employee.id,
      name: s.employee.fullName,
      title: s.positionName,
      salesPts: 0,
      techPts: 0,
      opsPts: 0,
      titleSalary: s.titleSalary,
      avgKpi: s.avgKpi,
      months: s.months,
      weight: s.weight,
      share: staffShares[k],
      note: s.eligible ? null : s.avgKpi === null ? 'Chưa có điểm KPI' : `KPI bình quân dưới ${policy.staffMinKpi}: không được chia`,
    })),
  ]
  return lines.map((l, sortOrder) => ({ ...l, sortOrder, ...splitPayment(l.share, policy) }))
}
