'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/db'
import { requireUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { audit } from '@/lib/audit'
import { bool, num, str, type ActionState } from '@/lib/action'
import { getCompany } from '@/lib/settings'
import { roundVnd } from '@/lib/rules/money'
import {
  parseQuarter,
  POINT_ROLES,
  PROFIT_SHARE_FIELDS,
  quarterFund,
  RATING_MAX,
  RATING_MIN,
  SKILL_LEVELS,
  teamBonus,
  teamSplit,
  type ProfitSharePolicy,
  type SkillLevel,
} from '@/lib/rules/profit-share'
import { buildQuarter, contractActual, fundLines, getProfitSharePolicy, loadContractForProfit } from '@/lib/queries/profit-share'

/** Số dòng thành viên đội tối đa trên một phiếu thưởng */
const MAX_MEMBERS = 15

function revalidate(contractId?: string) {
  revalidatePath('/quy-hieu-qua', 'layout')
  revalidatePath('/viec-can-lam')
  if (contractId) revalidatePath(`/hop-dong/${contractId}`)
}

const money = (v: number | null) => (v === null ? null : roundVnd(v))

/** Phòng HCKT nhập số liệu kế toán của quý, phần mềm tính Quỹ hiệu quả quý và bảng chia (05.1 Điều 8, 9, 9a, 9b, 9c) */
export async function saveQuarterFund(key: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageProfitShare(user)) return { error: 'Chỉ Phòng Hành chính - Kế toán, Giám đốc lập số liệu' }
  const q = parseQuarter(key)
  if (!q) return { error: 'Quý không hợp lệ' }
  const existing = await prisma.quarterFund.findUnique({ where: { id: key } })
  if (existing && existing.status !== 'NHAP') return { error: 'Quỹ đã trình HĐTV; trả lại trước khi sửa' }
  const revenue = money(num(fd, 'revenue'))
  const grossProfit = money(num(fd, 'grossProfit'))
  const actualOverhead = money(num(fd, 'actualOverhead'))
  const teamBonusTotal = money(num(fd, 'teamBonus'))
  const overdueRatio = num(fd, 'overdueRatio')
  if (revenue === null || grossProfit === null || actualOverhead === null || teamBonusTotal === null) return { error: 'Nhập doanh thu, lợi nhuận gộp, chi phí chung thực tế, thưởng đội thi công của quý' }
  if (revenue < 0 || actualOverhead < 0 || teamBonusTotal < 0) return { error: 'Doanh thu, chi phí chung, thưởng đội không âm' }
  if (overdueRatio === null || overdueRatio < 0 || overdueRatio > 100) return { error: 'Tỷ lệ nợ quá hạn từ 0 đến 100%' }
  const policy = await getProfitSharePolicy()
  const build = await buildQuarter(q.year, q.quarter, policy)
  const profitBeforeBonus = grossProfit - actualOverhead - teamBonusTotal
  const r = quarterFund(
    {
      profitBeforeBonus,
      priorProfit: build.priorProfit,
      priorFunds: build.priorFunds,
      cashFlowPositive: bool(fd, 'cashFlowPositive'),
      cashReserveOk: bool(fd, 'cashReserveOk'),
      overdueRatio,
      overdueLimit: build.overdueLimit,
      hasStaff: build.hasStaff,
    },
    policy,
  )
  const lines = fundLines(build, r, policy)
  // Tầng có tiền nhưng không có ai đủ điều kiện nhận: báo để Giám đốc trình HĐTV quyết định (Quy chế 05.1 không quy định)
  const warnings = [...build.warnings]
  for (const [tier, amount, label] of [['BGD', r.boardTier, 'Tầng Ban Giám đốc chưa có điểm đóng góp trong quý'], ['NV', r.staffTier, 'Tầng nhân viên không có người đủ điều kiện chia']] as const) {
    const given = lines.filter((l) => l.tier === tier).reduce((s, l) => s + l.share, 0)
    if (amount > 0 && given === 0) warnings.push(`${label}: ${amount.toLocaleString('vi-VN')} đồng chưa chia được; Giám đốc trình HĐTV quyết định`)
  }
  const { updatedAt: _u, ...policySnapshot } = policy
  const data = {
    year: q.year,
    quarter: q.quarter,
    revenue,
    grossProfit,
    actualOverhead,
    teamBonus: teamBonusTotal,
    profitBeforeBonus,
    priorProfit: build.priorProfit,
    priorFunds: build.priorFunds,
    ytdProfit: r.ytdProfit,
    cashFlowPositive: bool(fd, 'cashFlowPositive'),
    cashReserveOk: bool(fd, 'cashReserveOk'),
    overdueRatio,
    overdueLimit: build.overdueLimit,
    hasStaff: build.hasStaff,
    eligible: r.eligible,
    fund: r.fund,
    boardTier: r.boardTier,
    staffTier: r.staffTier,
    payNow: r.payNow,
    held: r.held,
    policy: policySnapshot,
    warnings,
    note: str(fd, 'note'),
  }
  await prisma.$transaction(async (tx) => {
    await tx.quarterFund.upsert({ where: { id: key }, create: { id: key, ...data, createdById: user.id }, update: data })
    await tx.quarterFundContract.deleteMany({ where: { fundId: key } })
    await tx.quarterFundLine.deleteMany({ where: { fundId: key } })
    await tx.quarterFundContract.createMany({
      data: build.rows.map((x) => ({
        fundId: key,
        contractId: x.contract.id,
        projectCode: x.contract.projectCode!,
        title: x.contract.title,
        revenue: x.actual.revenue,
        contribution: x.actual.contribution,
        meetsFloor: x.actual.meetsFloor,
        collectedRatio: x.actual.collectedRatio,
        contributionCollected: x.actual.contributionCollected,
        creditedBefore: x.creditedBefore,
        credited: x.credited,
        salesUserId: x.contract.salesRoleId,
        techUserId: x.contract.techRoleId,
        opsUserId: x.contract.opsRoleId,
        salesExcluded: x.salesExcluded,
        penaltyRole: x.penaltyRole,
      })),
    })
    await tx.quarterFundLine.createMany({ data: lines.map((l) => ({ fundId: key, ...l })) })
    await audit(tx, { userId: user.id, action: existing ? 'TINH_LAI' : 'LAP', entity: 'QuarterFund', entityId: key })
  })
  revalidate()
  return { ok: r.eligible ? 'Đã tính Quỹ hiệu quả quý' : 'Đã lưu: chưa đủ điều kiện trích quỹ' }
}

/** Giám đốc đề xuất trình HĐTV (05.1 Điều 9d.1) */
export async function proposeQuarterFund(key: string): Promise<ActionState> {
  const user = await requireUser()
  if (!can.proposeFund(user)) return { error: 'Giám đốc đề xuất Quỹ hiệu quả quý' }
  const f = await prisma.quarterFund.findUnique({ where: { id: key } })
  if (!f) return { error: 'Chưa lập số liệu quý' }
  if (f.status !== 'NHAP') return { error: 'Đã đề xuất' }
  await prisma.$transaction(async (tx) => {
    await tx.quarterFund.update({ where: { id: key }, data: { status: 'DE_XUAT', proposedById: user.id, proposedAt: new Date() } })
    await audit(tx, { userId: user.id, action: 'DE_XUAT', entity: 'QuarterFund', entityId: key })
  })
  revalidate()
  return { ok: 'Đã trình HĐTV' }
}

/** HĐTV phê duyệt; Chủ tịch HĐTV ghi số nghị quyết. Giám đốc không tự phê duyệt phần của mình (05.1 Điều 9d.1) */
export async function approveQuarterFund(key: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.approveFund(user)) return { error: 'Hội đồng thành viên phê duyệt Quỹ hiệu quả quý' }
  const resolutionNo = str(fd, 'resolutionNo')
  if (!resolutionNo) return { error: 'Nhập số nghị quyết HĐTV' }
  const f = await prisma.quarterFund.findUnique({ where: { id: key } })
  if (f?.status !== 'DE_XUAT') return { error: 'Quỹ chưa được Giám đốc đề xuất' }
  const earlier = await prisma.quarterFund.count({ where: { year: f.year, quarter: { lt: f.quarter }, status: { not: 'DA_DUYET' } } })
  if (earlier) return { error: 'Còn quý trước trong năm chưa phê duyệt' }
  await prisma.$transaction(async (tx) => {
    await tx.quarterFund.update({ where: { id: key }, data: { status: 'DA_DUYET', resolutionNo, approvedById: user.id, approvedAt: new Date() } })
    await audit(tx, { userId: user.id, action: 'DUYET', entity: 'QuarterFund', entityId: key, detail: resolutionNo })
  })
  revalidate()
  return { ok: 'Đã phê duyệt' }
}

/** Trả lại để sửa: Giám đốc rút đề xuất; Chủ tịch HĐTV trả lại đề xuất hoặc mở lại quỹ đã duyệt (ghi lý do) */
export async function returnQuarterFund(key: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  const reason = str(fd, 'reason')
  if (!reason) return { error: 'Nhập lý do' }
  const f = await prisma.quarterFund.findUnique({ where: { id: key } })
  if (!f || f.status === 'NHAP') return { error: 'Quỹ đang lập' }
  if (f.status === 'DE_XUAT' && !(can.approveFund(user) || can.proposeFund(user))) return { error: 'Bạn không có quyền' }
  if (f.status === 'DA_DUYET') {
    if (!can.approveFund(user)) return { error: 'Chủ tịch HĐTV mở lại quỹ đã phê duyệt' }
    const later = await prisma.quarterFund.count({ where: { OR: [{ year: f.year, quarter: { gt: f.quarter } }, { year: { gt: f.year } }], status: { not: 'NHAP' } } })
    if (later) return { error: 'Quý sau đã trình hoặc đã duyệt dựa trên quý này; trả lại quý sau trước' }
  }
  await prisma.$transaction(async (tx) => {
    await tx.quarterFund.update({ where: { id: key }, data: { status: 'NHAP', proposedById: null, proposedAt: null, approvedById: null, approvedAt: null, resolutionNo: null } })
    await audit(tx, { userId: user.id, action: 'TRA_LAI', entity: 'QuarterFund', entityId: key, detail: reason })
  })
  revalidate()
  return { ok: 'Đã trả lại' }
}

/** Giám đốc sửa tham số khi HĐTV điều chỉnh Quy chế 05.1 */
export async function saveProfitSharePolicy(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageSettings(user)) return { error: 'Chỉ Giám đốc sửa tham số' }
  const data: Partial<ProfitSharePolicy> = {}
  for (const [k, f] of Object.entries(PROFIT_SHARE_FIELDS) as Array<[keyof ProfitSharePolicy, (typeof PROFIT_SHARE_FIELDS)[keyof ProfitSharePolicy]]>) {
    const v = num(fd, k)
    if (v === null || v < f.min || v > f.max) return { error: `${f.label}: từ ${f.min} đến ${f.max}` }
    if (f.int && !Number.isInteger(v)) return { error: `${f.label}: số nguyên` }
    data[k] = v
  }
  if (data.roleSalesPct! + data.roleTechPct! + data.roleOpsPct! !== 100) return { error: 'Tổng tỷ lệ 03 vai trò phải bằng 100%' }
  await prisma.$transaction(async (tx) => {
    await tx.profitSharePolicy.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data })
    await audit(tx, { userId: user.id, action: 'SUA', entity: 'ProfitSharePolicy', entityId: '1' })
  })
  revalidate()
  return { ok: 'Đã lưu tham số' }
}

/** Giám đốc xác định vai trò chịu trách nhiệm giảm điểm khi chi vượt dự toán từ 5% hoặc có khiếu nại chất lượng có căn cứ (05.1 Điều 7.3) */
export async function savePenaltyRole(contractId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.proposeFund(user)) return { error: 'Giám đốc xác định vai trò chịu trách nhiệm' }
  const role = str(fd, 'penaltyRole')
  if (role && !(POINT_ROLES as readonly string[]).includes(role)) return { error: 'Vai trò không hợp lệ' }
  const note = str(fd, 'penaltyNote')
  if (role && !note) return { error: 'Ghi lý do (vượt dự toán, khiếu nại chất lượng có căn cứ)' }
  const locked = await prisma.quarterFundContract.count({ where: { contractId, credited: { gt: 0 }, fund: { status: { not: 'NHAP' } } } })
  if (locked) return { error: 'Điểm của hợp đồng đã trình HĐTV; trả lại quỹ quý trước khi sửa' }
  await prisma.$transaction(async (tx) => {
    await tx.contract.update({ where: { id: contractId }, data: { penaltyRole: role, penaltyNote: role ? note : null } })
    await audit(tx, { userId: user.id, action: 'SUA', entity: 'Contract', entityId: contractId, detail: `Vai trò giảm điểm: ${role ?? 'không'}` })
  })
  revalidate(contractId)
  return { ok: 'Đã lưu' }
}

function readMembers(fd: FormData): { members: Array<{ name: string; skill: SkillLevel; days: number; rating: number }>; error?: string } {
  const members: Array<{ name: string; skill: SkillLevel; days: number; rating: number }> = []
  for (let i = 0; i < MAX_MEMBERS; i++) {
    const name = str(fd, `name-${i}`)
    if (!name) continue
    const skill = str(fd, `skill-${i}`)
    const days = num(fd, `days-${i}`)
    const rating = num(fd, `rating-${i}`)
    if (!skill || !(SKILL_LEVELS as readonly string[]).includes(skill)) return { members, error: `${name}: chọn tay nghề` }
    if (days === null || days < 0) return { members, error: `${name}: nhập ngày công thực tế` }
    if (rating === null || rating < RATING_MIN || rating > RATING_MAX) return { members, error: `${name}: hệ số đánh giá từ 0 đến 1,2` }
    members.push({ name, skill: skill as SkillLevel, days, rating })
  }
  return { members }
}

/** Lập phiếu thưởng đội thi công, chăm sóc (Lớp A, 05.1 Điều 6): Phòng HCKT, Giám đốc; người phụ trách Kỹ thuật chấm hệ số đánh giá */
export async function saveTeamBonus(contractId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  const c = await prisma.contract.findUnique({ where: { id: contractId }, include: { teamBonus: true } })
  if (!c?.projectCode) return { error: 'Hợp đồng chưa có mã công trình' }
  if (!(can.manageProfitShare(user) || c.techRoleId === user.id)) return { error: 'Phòng HCKT, Giám đốc, người phụ trách Kỹ thuật lập phiếu thưởng đội' }
  if (c.teamBonus && c.teamBonus.status !== 'NHAP') return { error: 'Phiếu đã duyệt' }
  const teamLabor = money(num(fd, 'teamLabor'))
  if (teamLabor === null || teamLabor < 0) return { error: 'Nhập tiền công của đội tại công trình' }
  const { members, error } = readMembers(fd)
  if (error) return { error }
  const data = {
    firstPass: bool(fd, 'firstPass'),
    onTime: bool(fd, 'onTime'),
    noSafetyIncident: bool(fd, 'noSafetyIncident'),
    noComplaint: bool(fd, 'noComplaint'),
    lumpSum: bool(fd, 'lumpSum'),
    teamLabor,
    note: str(fd, 'note'),
  }
  await prisma.$transaction(async (tx) => {
    const tb = await tx.teamBonus.upsert({ where: { contractId }, create: { contractId, ...data, createdById: user.id }, update: data })
    await tx.teamBonusMember.deleteMany({ where: { teamBonusId: tb.id } })
    await tx.teamBonusMember.createMany({ data: members.map((m, sortOrder) => ({ teamBonusId: tb.id, sortOrder, ...m })) })
    await audit(tx, { userId: user.id, action: c.teamBonus ? 'SUA' : 'LAP', entity: 'TeamBonus', entityId: tb.id })
  })
  revalidate(contractId)
  return { ok: 'Đã lưu phiếu thưởng đội' }
}

/** Giám đốc duyệt thưởng đội: chốt số thưởng theo tiền đã thu và chia cho từng người (05.1 Điều 2.4, 6) */
export async function approveTeamBonus(contractId: string): Promise<ActionState> {
  const user = await requireUser()
  if (!can.proposeFund(user)) return { error: 'Giám đốc duyệt thưởng đội thi công' }
  const tb = await prisma.teamBonus.findUnique({ where: { contractId }, include: { members: { orderBy: { sortOrder: 'asc' } } } })
  if (!tb || tb.status !== 'NHAP') return { error: 'Không có phiếu đang lập' }
  const c = await loadContractForProfit(contractId)
  if (!c?.completedAt) return { error: 'Công trình chưa nghiệm thu hoàn thành' }
  const [company, policy] = await Promise.all([getCompany(), getProfitSharePolicy()])
  const a = contractActual(c, company)
  const amount = teamBonus({ meetsFloor: a.meetsFloor, conditions: tb, lumpSum: tb.lumpSum, contribution: a.contribution, teamLabor: tb.teamLabor, collectedRatio: a.collectedRatio }, policy)
  if (amount <= 0) return { error: 'Không có thưởng: chưa đạt biên sàn, thiếu điều kiện, tổ giao khoán hoặc chưa thu tiền' }
  if (!tb.members.length) return { error: 'Nhập thành viên đội để chia thưởng' }
  const split = teamSplit(amount, tb.members.map((m) => ({ days: m.days, skill: m.skill as SkillLevel, rating: m.rating })))
  if (split.every((m) => m.points === 0)) return { error: 'Tổng điểm của đội bằng 0' }
  await prisma.$transaction(async (tx) => {
    for (const [k, m] of tb.members.entries()) await tx.teamBonusMember.update({ where: { id: m.id }, data: { points: split[k].points, share: split[k].share } })
    await tx.teamBonus.update({ where: { id: tb.id }, data: { status: 'DA_DUYET', amount, approvedById: user.id, approvedAt: new Date() } })
    await audit(tx, { userId: user.id, action: 'DUYET', entity: 'TeamBonus', entityId: tb.id, detail: String(amount) })
  })
  revalidate(contractId)
  return { ok: 'Đã duyệt thưởng đội' }
}

/** Ghi nhận đã chi thưởng đội; Giám đốc mở lại phiếu đã duyệt chưa chi (ghi lý do) */
export async function markTeamBonusPaid(contractId: string): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageProfitShare(user)) return { error: 'Bạn không có quyền' }
  const tb = await prisma.teamBonus.findUnique({ where: { contractId } })
  if (tb?.status !== 'DA_DUYET') return { error: 'Phiếu chưa duyệt' }
  await prisma.$transaction(async (tx) => {
    await tx.teamBonus.update({ where: { id: tb.id }, data: { status: 'DA_CHI', paidAt: new Date() } })
    await audit(tx, { userId: user.id, action: 'DA_CHI', entity: 'TeamBonus', entityId: tb.id })
  })
  revalidate(contractId)
  return { ok: 'Đã ghi nhận chi' }
}

export async function reopenTeamBonus(contractId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.proposeFund(user)) return { error: 'Giám đốc mở lại phiếu thưởng đội' }
  const reason = str(fd, 'reason')
  if (!reason) return { error: 'Nhập lý do' }
  const tb = await prisma.teamBonus.findUnique({ where: { contractId } })
  if (tb?.status !== 'DA_DUYET') return { error: 'Chỉ mở lại phiếu đã duyệt, chưa chi' }
  await prisma.$transaction(async (tx) => {
    await tx.teamBonus.update({ where: { id: tb.id }, data: { status: 'NHAP', amount: 0, approvedById: null, approvedAt: null } })
    await audit(tx, { userId: user.id, action: 'MO_LAI', entity: 'TeamBonus', entityId: tb.id, detail: reason })
  })
  revalidate(contractId)
  return { ok: 'Đã mở lại' }
}
