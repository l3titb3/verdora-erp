import { prisma } from '../db'
import { addDays } from '../rules/dates'
import { addMonths, effectiveTerms } from '../rules/labor'
import { toLaborDoc } from './hr'
import { holidaySet, monthRange, timesheetClosed } from './attendance'
import {
  dateKey,
  isScheduledDay,
  monthDays,
  overtimeRatePct,
  summarizeMonth,
  type AttendanceCode,
  type OvertimeKind,
} from '../rules/attendance'
import type { CasualPolicy } from '../rules/casual'
import { PAY_DAYS_METHODS, payDays, type LineInput, type PayDaysMethod, type PayrollPolicy } from '../rules/payroll'

/** Tham số tiền lương; gồm cả tham số công nhật, khoán (02.4 Điều 7.9, 7a) dùng ở src/lib/queries/casual.ts */
export async function getPayrollPolicy(): Promise<PayrollPolicy & Pick<CasualPolicy, 'minHourlyWage' | 'cashPayLimit' | 'casualPayPeriodDays'> & { updatedAt: Date }> {
  const p = await prisma.payrollPolicy.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} })
  const method = (PAY_DAYS_METHODS as readonly string[]).includes(p.payDaysMethod) ? (p.payDaysMethod as PayDaysMethod) : 'TRU_NGAY_NGHI'
  return { ...p, payDaysMethod: method }
}

/** Phần nhập tay của dòng lương được giữ lại khi tính lại */
export type ManualInputs = { kpiScore: number | null; disciplined: boolean; otherBonus: number; otherBonusNote: string | null; otherDeduction: number; otherDeductionNote: string | null }

/**
 * Lập dữ liệu đầu vào bảng lương tháng từ bảng công đã chốt, hợp đồng lao động, phiếu làm thêm đã duyệt.
 * Hợp đồng áp dụng: hợp đồng có hiệu lực tại ngày cuối tháng (hoặc ngày làm việc cuối cùng nếu nghỉ việc trong tháng).
 */
export async function buildPayrollInputs(year: number, month: number, policy: PayrollPolicy, manual: Map<string, ManualInputs>) {
  const r = monthRange(year, month)
  const monthEnd = addDays(r.lt, -1)
  const [holidays, employees, entries, overtime, grades] = await Promise.all([
    holidaySet([year]),
    prisma.employee.findMany({
      where: { startDate: { lt: r.lt }, OR: [{ leftDate: null }, { leftDate: { gte: r.gte } }] },
      orderBy: { code: 'asc' },
      include: { contracts: true },
    }),
    prisma.attendance.findMany({ where: { date: r } }),
    prisma.overtime.findMany({ where: { date: r, status: 'DA_DUYET' } }),
    prisma.payGrade.findMany(),
  ])
  const positions = new Map((await prisma.jobPosition.findMany()).map((p) => [p.id, p]))
  const gradeMap = new Map(grades.map((g) => [g.code, g]))
  const monthScheduled = monthDays(year, month).filter((d) => isScheduledDay(d, holidays)).length
  const lines: LineInput[] = []
  const meta = new Map<string, { positionName: string; gradeCode: string; step: number }>()
  const skipped: string[] = []
  for (const e of employees) {
    const at = e.leftDate && e.leftDate < monthEnd ? e.leftDate : monthEnd
    const terms = effectiveTerms(e.contracts.map(toLaborDoc), at)
    if (!terms) {
      skipped.push(`${e.fullName}: không có hợp đồng lao động hiệu lực tại ${dateKey(at)}`)
      continue
    }
    const position = positions.get(terms.positionId)
    const grade = gradeMap.get(terms.gradeCode)
    if (!position || !grade) {
      skipped.push(`${e.fullName}: không tìm thấy chức danh hoặc nhóm thang lương`)
      continue
    }
    const mine = entries.filter((a) => a.employeeId === e.id)
    const s = summarizeMonth(mine.map((a) => ({ date: a.date, code: a.code as AttendanceCode, farSite: a.farSite })), year, month, holidays, e.startDate, e.leftDate)
    const paid = s.worked + s.paidLeave
    const kind = terms.kind === 'CONG_TRINH' ? 'CT' : 'CD'
    const probation = terms.kind === 'THU_VIEC'
    const ot = overtime.filter((o) => o.employeeId === e.id)
    const dayOt = new Set(ot.filter((o) => !o.night).map((o) => o.date.getTime()))
    const end = terms.endDate
    const m = manual.get(e.id)
    lines.push({
      employeeId: e.id,
      kind,
      board: position.department === 'BGD',
      probation,
      contractSalary: terms.salary,
      stepSalary: grade.steps[terms.step - 1] ?? terms.salary,
      firstStepSalary: grade.steps[0] ?? terms.salary,
      titleSalary: position.titleSalary,
      allowance: terms.allowance,
      payDays: kind === 'CT' ? paid : payDays(paid, monthScheduled, policy.payDaysMethod, policy.standardDays),
      workedDays: s.worked,
      farSiteDays: s.farSite,
      stoppedDays: s.stopped,
      unpaidDays: s.unpaid + s.sick,
      kpiScore: m?.kpiScore ?? null,
      disciplined: m?.disciplined ?? false,
      overtime: ot.map((o) => ({ hours: o.hours, ratePct: overtimeRatePct(o.kind as OvertimeKind, o.night, dayOt.has(o.date.getTime())) })),
      phoneAllowance: position.phoneAllowance,
      fuelAllowance: position.fuelAllowance,
      farSiteEligible: position.farSiteEligible,
      otherBonus: m?.otherBonus ?? 0,
      otherDeduction: m?.otherDeduction ?? 0,
      dependents: e.dependents,
      // Bảo hiểm bắt buộc: hợp đồng lao động từ đủ 01 tháng, không gồm hợp đồng thử việc
      insuranceEligible: !probation && (!end || end >= addDays(addMonths(terms.startDate, 1), -1)),
      // Hợp đồng từ 03 tháng: thuế lũy tiến; dưới 03 tháng, thử việc: khấu trừ 10%
      longTermTax: !probation && (!end || end >= addDays(addMonths(terms.startDate, 3), -1)),
      taxCommitment: e.taxCommitment,
    })
    meta.set(e.id, { positionName: position.name, gradeCode: terms.gradeCode, step: terms.step })
  }
  return { lines, meta, skipped, monthScheduled }
}

export async function payrollPrerequisites(year: number, month: number) {
  const key = `${year}-${String(month).padStart(2, '0')}`
  const [closed, kpi] = await Promise.all([timesheetClosed(year, month), prisma.companyKpiMonth.findUnique({ where: { id: key } })])
  return { closed: !!closed, kpi, kpiConfirmed: !!kpi?.confirmedAt }
}

/** Bảng lương tháng kèm các dòng (sắp theo mã nhân viên) */
export async function loadPayroll(key: string) {
  return prisma.payroll.findUnique({
    where: { id: key },
    include: {
      createdBy: { select: { name: true } },
      approvedBy: { select: { name: true } },
      lines: { include: { employee: { select: { code: true, fullName: true, positionId: true } } }, orderBy: { employee: { code: 'asc' } } },
    },
  })
}

/**
 * Lý do bảng lương nháp chưa khớp dữ liệu nguồn: KPI Công ty được xác nhận lại, công tháng được chốt lại, tham số thay đổi
 * sau lần tính gần nhất. Bảng lương phải tính lại trước khi duyệt.
 */
export function payrollStaleReasons(
  payroll: { updatedAt: Date },
  source: { kpiConfirmedAt: Date | null | undefined; timesheetClosedAt: Date | null | undefined; policyUpdatedAt: Date; kpiSheetsUpdatedAt?: Date | null },
): string[] {
  const at = payroll.updatedAt.getTime()
  const reasons: string[] = []
  if (!source.kpiConfirmedAt) reasons.push('KPI Công ty chưa được Chủ tịch HĐTV xác nhận')
  else if (source.kpiConfirmedAt.getTime() > at) reasons.push('KPI Công ty được xác nhận sau lần tính gần nhất')
  if (!source.timesheetClosedAt) reasons.push('Công tháng chưa chốt')
  else if (source.timesheetClosedAt.getTime() > at) reasons.push('Công tháng được chốt lại sau lần tính gần nhất')
  if (source.policyUpdatedAt.getTime() > at) reasons.push('Tham số tính lương thay đổi sau lần tính gần nhất')
  if (source.kpiSheetsUpdatedAt && source.kpiSheetsUpdatedAt.getTime() > at) reasons.push('Phiếu KPI cá nhân thay đổi sau lần tính gần nhất')
  return reasons
}
