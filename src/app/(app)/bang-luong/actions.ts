'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/db'
import { requireUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { audit } from '@/lib/audit'
import { bool, num, parseNumber, str, type ActionState } from '@/lib/action'
import { roundVnd } from '@/lib/rules/money'
import { parseMonth } from '@/lib/rules/attendance'
import { companyKpi, computePayroll, PAY_DAYS_METHODS, PAYROLL_POLICY_FIELDS, type PayDaysMethod } from '@/lib/rules/payroll'
import { timesheetClosed } from '@/lib/queries/attendance'
import { buildPayrollInputs, getPayrollPolicy, payrollStaleReasons, type ManualInputs } from '@/lib/queries/payroll'

/** Điểm KPI cá nhân tối đa: mỗi chỉ tiêu tối đa 120% (02.5 Điều 3) */
const MAX_KPI_SCORE = 120
/** Vị trí Giám đốc: điểm KPI do HĐTV đánh giá (02.5 Điều 6.1) */
const DIRECTOR_POSITION = 'GD'

function revalidate() {
  revalidatePath('/bang-luong', 'layout')
  revalidatePath('/viec-can-lam')
}

function latest(dates: Date[]): Date | null {
  return dates.length ? new Date(Math.max(...dates.map((d) => d.getTime()))) : null
}

function monthOf(key: string) {
  const p = parseMonth(key)
  if (!p) throw new Error('Tháng không hợp lệ')
  return p
}

function label(key: string) {
  const [y, m] = key.split('-')
  return `${m}/${y}`
}

// ---------------------------------------------------------------- KPI Công ty

/** Kế toán lập KPI Công ty tháng (02.4 Điều 7.1). Đã được Chủ tịch HĐTV xác nhận thì không sửa. */
export async function saveCompanyKpi(key: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageHr(user)) return { error: 'Chỉ Phòng Hành chính - Kế toán, Giám đốc lập KPI Công ty' }
  monthOf(key)
  const current = await prisma.companyKpiMonth.findUnique({ where: { id: key } })
  if (current?.confirmedAt) return { error: 'KPI Công ty đã được Chủ tịch HĐTV xác nhận; Chủ tịch bỏ xác nhận trước khi sửa' }
  const fields = ['planRevenue', 'actualRevenue', 'planProfit', 'actualProfit', 'profitBeforeTax', 'netRevenue'] as const
  const values: Record<(typeof fields)[number], number> = { planRevenue: 0, actualRevenue: 0, planProfit: 0, actualProfit: 0, profitBeforeTax: 0, netRevenue: 0 }
  for (const f of fields) {
    const v = num(fd, f)
    if (v === null) return { error: 'Nhập đủ các chỉ tiêu (đồng)' }
    if (f !== 'profitBeforeTax' && f !== 'actualProfit' && v < 0) return { error: 'Kế hoạch, doanh thu không được âm' }
    values[f] = roundVnd(v)
  }
  if (values.planRevenue <= 0 || values.planProfit <= 0) return { error: 'Kế hoạch doanh thu, lợi nhuận gộp tháng phải lớn hơn 0 (theo kế hoạch năm HĐTV phê duyệt)' }
  const note = str(fd, 'note')
  await prisma.$transaction(async (tx) => {
    await tx.companyKpiMonth.upsert({
      where: { id: key },
      create: { id: key, ...values, note, createdById: user.id },
      update: { ...values, note },
    })
    await audit(tx, { userId: user.id, action: current ? 'SUA' : 'TAO', entity: 'CompanyKpiMonth', entityId: key, detail: JSON.stringify(values) })
  })
  revalidate()
  return { ok: 'Đã lưu KPI Công ty; chờ Chủ tịch HĐTV xác nhận' }
}

/** Chủ tịch HĐTV xác nhận KPI Công ty; Giám đốc không tự xác nhận (02.4 Điều 7.1) */
export async function confirmCompanyKpi(key: string, _prev: ActionState, _fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!user.isChairman) return { error: 'Chỉ Chủ tịch HĐTV xác nhận KPI Công ty' }
  const k = await prisma.companyKpiMonth.findUnique({ where: { id: key } })
  if (!k) return { error: 'Chưa có số liệu KPI Công ty' }
  if (k.confirmedAt) return { error: 'Đã xác nhận' }
  await prisma.$transaction(async (tx) => {
    await tx.companyKpiMonth.update({ where: { id: key }, data: { confirmedById: user.id, confirmedAt: new Date() } })
    await audit(tx, { userId: user.id, action: 'DUYET', entity: 'CompanyKpiMonth', entityId: key })
  })
  revalidate()
  return { ok: 'Đã xác nhận' }
}

export async function unconfirmCompanyKpi(key: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!user.isChairman) return { error: 'Chỉ Chủ tịch HĐTV bỏ xác nhận KPI Công ty' }
  const reason = str(fd, 'reason')
  if (!reason) return { error: 'Nhập lý do' }
  const payroll = await prisma.payroll.findUnique({ where: { id: key } })
  if (payroll?.status === 'DA_DUYET') return { error: 'Bảng lương tháng đã duyệt; Giám đốc mở lại bảng lương trước' }
  await prisma.$transaction(async (tx) => {
    await tx.companyKpiMonth.update({ where: { id: key }, data: { confirmedById: null, confirmedAt: null } })
    await audit(tx, { userId: user.id, action: 'MO_LAI', entity: 'CompanyKpiMonth', entityId: key, detail: reason })
  })
  revalidate()
  return { ok: 'Đã bỏ xác nhận' }
}

// ---------------------------------------------------------------- Bảng lương

/** Tính (lại) bảng lương tháng từ công đã chốt, KPI Công ty đã xác nhận, hợp đồng lao động; giữ các khoản nhập tay */
async function recalc(key: string, userId: string, manual?: Map<string, ManualInputs>): Promise<{ error?: string; skipped: string[] }> {
  const { year, month } = monthOf(key)
  const [closed, kpi, policy, existing] = await Promise.all([
    timesheetClosed(year, month),
    prisma.companyKpiMonth.findUnique({ where: { id: key } }),
    getPayrollPolicy(),
    prisma.payroll.findUnique({ where: { id: key }, include: { lines: true } }),
  ])
  if (!closed) return { error: `Công tháng ${label(key)} chưa chốt`, skipped: [] }
  if (!kpi?.confirmedAt) return { error: 'KPI Công ty tháng chưa được Chủ tịch HĐTV xác nhận', skipped: [] }
  if (existing?.status === 'DA_DUYET') return { error: 'Bảng lương đã duyệt; Giám đốc mở lại trước khi tính lại', skipped: [] }
  const keep =
    manual ??
    new Map(
      (existing?.lines ?? []).map((l) => [
        l.employeeId,
        { kpiScore: l.kpiScore, disciplined: l.disciplined, otherBonus: l.otherBonus, otherBonusNote: l.otherBonusNote, otherDeduction: l.otherDeduction, otherDeductionNote: l.otherDeductionNote },
      ]),
    )
  // Phiếu KPI đã duyệt: điểm KPI cá nhân và giới hạn hệ số (kỷ luật, sự cố an toàn) lấy từ phiếu (02.5; 02.9 "Tong hop thang")
  for (const k of await prisma.kpiSheet.findMany({ where: { month: key, status: 'DA_DUYET' } })) {
    const m = keep.get(k.employeeId) ?? { kpiScore: null, disciplined: false, otherBonus: 0, otherBonusNote: null, otherDeduction: 0, otherDeductionNote: null }
    keep.set(k.employeeId, { ...m, kpiScore: k.score, disciplined: k.disciplined || k.safetyIncident })
  }
  const { lines, meta, skipped } = await buildPayrollInputs(year, month, policy, keep)
  if (!lines.length) return { error: 'Không có nhân viên có hợp đồng lao động hiệu lực trong tháng', skipped }
  const k = companyKpi(kpi, policy)
  const { lines: results, totals } = computePayroll(lines, { kpi: k.applied, netRevenue: kpi.netRevenue }, policy)
  const head = {
    kpi: totals.kpi,
    zone: totals.zone,
    fundAccrued: totals.fundAccrued,
    fundAvailable: totals.fundAvailable,
    fundCoef: totals.fundCoef,
    excessFund: totals.excessFund,
    fundRemaining: totals.fundRemaining,
    payDaysMethod: policy.payDaysMethod,
  }
  await prisma.$transaction(async (tx) => {
    await tx.payrollLine.deleteMany({ where: { payrollId: key } })
    await tx.payroll.upsert({ where: { id: key }, create: { id: key, ...head, createdById: userId }, update: { ...head, updatedAt: new Date() } })
    await tx.payrollLine.createMany({
      data: results.map((r) => {
        const m = meta.get(r.employeeId)!
        const n = keep.get(r.employeeId)
        const { overtime, employeeId, ...rest } = r
        return {
          ...rest,
          payrollId: key,
          employeeId,
          positionName: m.positionName,
          gradeCode: m.gradeCode,
          step: m.step,
          overtimeDetail: overtime,
          otherBonusNote: n?.otherBonusNote ?? null,
          otherDeductionNote: n?.otherDeductionNote ?? null,
        }
      }),
    })
    await audit(tx, { userId, action: existing ? 'TINH_LAI' : 'TAO', entity: 'Payroll', entityId: key, detail: `KPI ${totals.kpi.toFixed(2)}%, vùng ${totals.zone}, ${results.length} dòng` })
  })
  return { skipped }
}

export async function calculatePayroll(key: string, _prev: ActionState, _fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageHr(user)) return { error: 'Chỉ Phòng Hành chính - Kế toán, Giám đốc lập bảng lương' }
  const r = await recalc(key, user.id)
  if (r.error) return { error: r.error }
  revalidate()
  return { ok: r.skipped.length ? `Đã tính. Không đưa vào bảng lương: ${r.skipped.join('; ')}` : 'Đã tính bảng lương' }
}

/**
 * Lưu phần nhập tay từng dòng: điểm KPI cá nhân (02.5), bị kỷ luật trong tháng, thưởng khác (QC-KD-01), khấu trừ khác; rồi tính lại.
 * Điểm KPI của Giám đốc do Chủ tịch HĐTV nhập (02.5 Điều 6.1).
 */
export async function saveLineInputs(key: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  const hr = can.manageHr(user)
  if (!hr && !user.isChairman) return { error: 'Bạn không có quyền' }
  const payroll = await prisma.payroll.findUnique({ where: { id: key }, include: { lines: { include: { employee: { select: { fullName: true, positionId: true } } } } } })
  if (!payroll) return { error: 'Chưa lập bảng lương tháng' }
  if (payroll.status === 'DA_DUYET') return { error: 'Bảng lương đã duyệt; Giám đốc mở lại trước khi sửa' }
  const fromSheet = new Set((await prisma.kpiSheet.findMany({ where: { month: key, status: 'DA_DUYET' }, select: { employeeId: true } })).map((x) => x.employeeId))
  const manual = new Map<string, ManualInputs>()
  for (const l of payroll.lines) {
    const director = l.employee.positionId === DIRECTOR_POSITION
    const cur: ManualInputs = { kpiScore: l.kpiScore, disciplined: l.disciplined, otherBonus: l.otherBonus, otherBonusNote: l.otherBonusNote, otherDeduction: l.otherDeduction, otherDeductionNote: l.otherDeductionNote }
    // Điểm KPI: Giám đốc do Chủ tịch HĐTV nhập; người khác do Phòng HCKT, Giám đốc nhập
    const scoreEditable = !fromSheet.has(l.employeeId) && (director ? user.isChairman : hr)
    if (scoreEditable && fd.has(`score-${l.id}`)) {
      const raw = str(fd, `score-${l.id}`)
      const score = raw === null ? null : num(fd, `score-${l.id}`)
      if (raw !== null && (score === null || score < 0 || score > MAX_KPI_SCORE)) return { error: `${l.employee.fullName}: điểm KPI từ 0 đến ${MAX_KPI_SCORE}` }
      cur.kpiScore = score === null ? null : Math.round(score * 100) / 100
    }
    if (hr && fd.has(`present-${l.id}`)) {
      if (!fromSheet.has(l.employeeId)) cur.disciplined = bool(fd, `disc-${l.id}`)
      const bonus = num(fd, `bonus-${l.id}`) ?? 0
      const ded = num(fd, `ded-${l.id}`) ?? 0
      if (bonus < 0 || ded < 0) return { error: `${l.employee.fullName}: số tiền không được âm` }
      cur.otherBonus = roundVnd(bonus)
      cur.otherDeduction = roundVnd(ded)
      cur.otherBonusNote = str(fd, `bonusNote-${l.id}`)
      cur.otherDeductionNote = str(fd, `dedNote-${l.id}`)
      if (cur.otherBonus > 0 && !cur.otherBonusNote) return { error: `${l.employee.fullName}: ghi nội dung khoản thưởng khác` }
      if (cur.otherDeduction > 0 && !cur.otherDeductionNote) return { error: `${l.employee.fullName}: ghi nội dung khoản khấu trừ` }
      const afterDeduction = l.gross - l.otherBonus + cur.otherBonus - l.empInsurance - l.tax
      if (cur.otherDeduction > Math.max(0, afterDeduction)) return { error: `${l.employee.fullName}: khoản khấu trừ lớn hơn tiền lương còn lại` }
    }
    manual.set(l.employeeId, cur)
  }
  const r = await recalc(key, user.id, manual)
  if (r.error) return { error: r.error }
  revalidate()
  return { ok: 'Đã lưu và tính lại' }
}

/** Giám đốc duyệt bảng lương (02.4 Điều 11.3: duyệt ngày 04, chi lương ngày 05) */
export async function approvePayroll(key: string, _prev: ActionState, _fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.approvePayroll(user)) return { error: 'Chỉ Giám đốc duyệt bảng lương' }
  const { year, month } = monthOf(key)
  const [payroll, kpi, closed, policy] = await Promise.all([
    prisma.payroll.findUnique({ where: { id: key }, include: { lines: { include: { employee: { select: { fullName: true } } } } } }),
    prisma.companyKpiMonth.findUnique({ where: { id: key } }),
    timesheetClosed(year, month),
    getPayrollPolicy(),
  ])
  if (!payroll) return { error: 'Chưa lập bảng lương tháng' }
  if (payroll.status === 'DA_DUYET') return { error: 'Đã duyệt' }
  const sheets = await prisma.kpiSheet.findMany({ where: { month: key }, select: { status: true, updatedAt: true, employee: { select: { fullName: true } } } })
  const stale = payrollStaleReasons(payroll, { kpiConfirmedAt: kpi?.confirmedAt, timesheetClosedAt: closed?.closedAt, policyUpdatedAt: policy.updatedAt, kpiSheetsUpdatedAt: latest(sheets.map((x) => x.updatedAt)) })
  if (stale.length) return { error: `${stale.join('; ')}. Tính lại bảng lương trước khi duyệt` }
  const open = sheets.filter((x) => x.status !== 'DA_DUYET').map((x) => x.employee.fullName)
  if (open.length) return { error: `Phiếu KPI cá nhân chưa duyệt: ${open.join(', ')}` }
  if (payroll.zone >= 2) {
    const missing = payroll.lines.filter((l) => l.kind === 'CD' && l.kpiScore === null).map((l) => l.employee.fullName)
    if (missing.length) return { error: `Chưa có điểm KPI cá nhân: ${missing.join(', ')}` }
  }
  await prisma.$transaction(async (tx) => {
    await tx.payroll.update({ where: { id: key }, data: { status: 'DA_DUYET', approvedById: user.id, approvedAt: new Date(), updatedAt: payroll.updatedAt } })
    await audit(tx, { userId: user.id, action: 'DUYET', entity: 'Payroll', entityId: key })
  })
  revalidate()
  return { ok: 'Đã duyệt bảng lương' }
}

export async function reopenPayroll(key: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.approvePayroll(user)) return { error: 'Chỉ Giám đốc mở lại bảng lương' }
  const reason = str(fd, 'reason')
  if (!reason) return { error: 'Nhập lý do mở lại' }
  const payroll = await prisma.payroll.findUnique({ where: { id: key } })
  if (payroll?.status !== 'DA_DUYET') return { error: 'Bảng lương chưa duyệt' }
  await prisma.$transaction(async (tx) => {
    await tx.payroll.update({ where: { id: key }, data: { status: 'NHAP', approvedById: null, approvedAt: null, updatedAt: payroll.updatedAt } })
    await audit(tx, { userId: user.id, action: 'MO_LAI', entity: 'Payroll', entityId: key, detail: reason })
  })
  revalidate()
  return { ok: 'Đã mở lại' }
}

// ---------------------------------------------------------------- Tham số

const POLICY_FIELDS = PAYROLL_POLICY_FIELDS
type PolicyField = keyof typeof POLICY_FIELDS

/** Giám đốc cập nhật tham số tính lương khi quy chế, pháp luật thay đổi. Bảng lương nháp cần tính lại sau khi đổi. */
export async function savePayrollPolicy(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageSettings(user)) return { error: 'Chỉ Giám đốc sửa tham số tính lương' }
  const data: Partial<Record<PolicyField, number>> = {}
  for (const [key, rule] of Object.entries(POLICY_FIELDS) as Array<[PolicyField, (typeof POLICY_FIELDS)[PolicyField]]>) {
    const v = num(fd, key)
    if (v === null) return { error: `Nhập ${rule.label.toLowerCase()}` }
    if (v < rule.min || ('max' in rule && v > rule.max)) return { error: `${rule.label}: giá trị ngoài phạm vi cho phép` }
    if ('int' in rule && !Number.isInteger(v)) return { error: `${rule.label}: nhập số nguyên` }
    data[key] = 'money' in rule ? roundVnd(v) : v
  }
  if ((data.kpiRevenueWeightPct ?? 0) + (data.kpiProfitWeightPct ?? 0) !== 100) return { error: 'Tổng trọng số doanh thu và lợi nhuận gộp phải bằng 100%' }
  if ((data.kpiZone2Pct ?? 0) > (data.kpiZone3Pct ?? 0)) return { error: 'Ngưỡng vùng 2 không lớn hơn ngưỡng vùng 3' }
  if ((data.personalMidScore ?? 0) > (data.personalFullScore ?? 0)) return { error: 'Điểm hưởng hệ số trung gian không lớn hơn điểm hưởng hệ số 1,0' }
  const brackets = (str(fd, 'taxBrackets') ?? '').split(';').map((s) => s.trim()).filter(Boolean).map((s) => parseNumber(s))
  const rates = (str(fd, 'taxRates') ?? '').split(';').map((s) => s.trim()).filter(Boolean).map((s) => parseNumber(s))
  if (brackets.some((b) => b === null || b <= 0) || rates.some((r) => r === null || r < 0 || r > 100)) return { error: 'Biểu thuế: nhập số, cách nhau bằng dấu chấm phẩy' }
  if (rates.length !== brackets.length + 1) return { error: 'Biểu thuế: số thuế suất phải nhiều hơn số ngưỡng 01 bậc' }
  const b = brackets as number[]
  if (b.some((v, i) => i > 0 && v <= b[i - 1])) return { error: 'Biểu thuế: ngưỡng các bậc phải tăng dần' }
  const method = str(fd, 'payDaysMethod')
  if (!method || !(PAY_DAYS_METHODS as readonly string[]).includes(method)) return { error: 'Chọn cách tính ngày công' }
  const before = await getPayrollPolicy()
  await prisma.$transaction(async (tx) => {
    await tx.payrollPolicy.update({ where: { id: 1 }, data: { ...data, taxBrackets: b.map(roundVnd), taxRates: rates as number[], payDaysMethod: method as PayDaysMethod } })
    const changed = Object.entries(data)
      .filter(([k, v]) => before[k as PolicyField] !== v)
      .map(([k, v]) => `${k}: ${before[k as PolicyField]} -> ${v}`)
    if (before.payDaysMethod !== method) changed.push(`payDaysMethod: ${before.payDaysMethod} -> ${method}`)
    if (before.taxBrackets.join(';') !== b.join(';') || before.taxRates.join(';') !== rates.join(';')) changed.push('biểu thuế TNCN')
    await audit(tx, { userId: user.id, action: 'SUA', entity: 'PayrollPolicy', entityId: '1', detail: changed.join('; ') || 'không đổi' })
  })
  revalidate()
  return { ok: 'Đã lưu tham số; bảng lương nháp cần tính lại' }
}

/** Hỗ trợ điện thoại, xăng xe theo vị trí (02.4 Điều 6) */
export async function savePositionAllowances(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageSettings(user)) return { error: 'Chỉ Giám đốc sửa khoản hỗ trợ theo vị trí' }
  const positions = await prisma.jobPosition.findMany()
  const updates: Array<{ id: string; phoneAllowance: number; fuelAllowance: number; farSiteEligible: boolean }> = []
  for (const p of positions) {
    if (!fd.has(`phone-${p.id}`)) continue
    const phone = num(fd, `phone-${p.id}`) ?? 0
    const fuel = num(fd, `fuel-${p.id}`) ?? 0
    if (phone < 0 || fuel < 0) return { error: `${p.name}: số tiền không được âm` }
    updates.push({ id: p.id, phoneAllowance: roundVnd(phone), fuelAllowance: roundVnd(fuel), farSiteEligible: bool(fd, `far-${p.id}`) })
  }
  const changed = updates.filter((u) => {
    const p = positions.find((x) => x.id === u.id)!
    return p.phoneAllowance !== u.phoneAllowance || p.fuelAllowance !== u.fuelAllowance || p.farSiteEligible !== u.farSiteEligible
  })
  await prisma.$transaction(async (tx) => {
    for (const u of changed) await tx.jobPosition.update({ where: { id: u.id }, data: { phoneAllowance: u.phoneAllowance, fuelAllowance: u.fuelAllowance, farSiteEligible: u.farSiteEligible } })
    // Đánh dấu tham số thay đổi để bảng lương nháp phải tính lại
    if (changed.length) await tx.payrollPolicy.update({ where: { id: 1 }, data: { updatedAt: new Date() } })
    await audit(tx, { userId: user.id, action: 'SUA', entity: 'JobPosition', entityId: 'phu-cap', detail: changed.map((u) => `${u.id}: ĐT ${u.phoneAllowance}, xăng ${u.fuelAllowance}, CT ${u.farSiteEligible ? 'có' : 'không'}`).join('; ') || 'không đổi' })
  })
  revalidate()
  return { ok: 'Đã lưu' }
}
