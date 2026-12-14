import { addDays } from './dates'
import { roundVnd } from './money'

/**
 * Chấm công, nghỉ phép, làm thêm giờ.
 * Căn cứ: Bộ luật Lao động 45/2019/QH14 (BLLĐ) Điều 98, 105 - 107, 111 - 115; Nghị định 145/2020/NĐ-CP Điều 57, 59, 65, 66;
 * Nội quy lao động (02.3) Điều 3, 4, 6; Quy chế tiền lương (02.4) Điều 6, 7; biểu mẫu 02.7 (BM-NS-08, BM-NS-09, BM-NS-15).
 */

const DAY_MS = 24 * 60 * 60 * 1000

/** Ký hiệu chấm công theo Mẫu BM-NS-15, bổ sung L (lễ, tết) và R (việc riêng có lương) theo Nội quy Điều 6 */
export const ATTENDANCE_CODES = ['X', 'N', 'P', 'L', 'R', 'K', 'O', 'M'] as const
export type AttendanceCode = (typeof ATTENDANCE_CODES)[number]

export const ATTENDANCE_LABEL: Record<AttendanceCode, string> = {
  X: 'Đủ công',
  N: 'Nửa công (nửa ngày còn lại nghỉ không lương)',
  P: 'Nghỉ phép năm',
  L: 'Nghỉ lễ, tết',
  R: 'Nghỉ việc riêng có lương (kết hôn, tang)',
  K: 'Nghỉ không lương, vắng',
  O: 'Ốm đau (hưởng chế độ BHXH)',
  M: 'Nghỉ do mưa bão, lệnh dừng thi công',
}

/** Ngày nghỉ hằng tuần là Chủ nhật (Nội quy Điều 6.1) */
export function isSunday(d: Date): boolean {
  return d.getUTCDay() === 0
}

export function dateKey(d: Date): string {
  return d.toISOString().slice(0, 10)
}

/** Các ngày của tháng (ngày thuần) */
export function monthDays(year: number, month: number): Date[] {
  const days: Date[] = []
  for (let d = new Date(Date.UTC(year, month - 1, 1)); d.getUTCMonth() === month - 1; d = addDays(d, 1)) days.push(d)
  return days
}

/** 'YYYY-MM' -> { year, month }; sai định dạng thì null */
export function parseMonth(value: string | null | undefined): { year: number; month: number } | null {
  const m = /^(\d{4})-(\d{2})$/.exec(value ?? '')
  if (!m) return null
  const year = Number(m[1])
  const month = Number(m[2])
  if (month < 1 || month > 12 || year < 2000 || year > 2100) return null
  return { year, month }
}

export function monthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`
}

/** Còn làm việc tại Công ty vào ngày d */
export function employedOn(d: Date, startDate: Date, leftDate: Date | null): boolean {
  return d >= startDate && (!leftDate || d <= leftDate)
}

/**
 * Ngày làm việc theo lịch: Thứ Hai - Thứ Bảy, trừ ngày lễ, tết (Nội quy Điều 3, 6).
 * Thứ Bảy của khối văn phòng (làm buổi sáng) vẫn là 01 ngày làm việc theo lịch.
 */
export function isScheduledDay(d: Date, holidays: Set<string>): boolean {
  return !isSunday(d) && !holidays.has(dateKey(d))
}

/** Ký hiệu mặc định khi điền công theo lịch: ngày lễ -> L; Chủ nhật -> không chấm; còn lại -> X */
export function defaultCode(d: Date, holidays: Set<string>): AttendanceCode | null {
  if (holidays.has(dateKey(d))) return 'L'
  if (isSunday(d)) return null
  return 'X'
}

export type AttendanceEntry = { date: Date; code: AttendanceCode; farSite: boolean }

export type MonthSummary = {
  /** Số ngày làm việc theo lịch trong thời gian còn làm việc */
  scheduled: number
  /** Công làm việc thực tế: X = 1, N = 0,5 */
  worked: number
  /** Nghỉ hưởng nguyên lương: phép năm (P), lễ tết (L), việc riêng có lương (R) */
  paidLeave: number
  annualLeave: number
  holiday: number
  personal: number
  /** Nghỉ không lương, vắng: K = 1, nửa ngày còn lại của N = 0,5 */
  unpaid: number
  sick: number
  /** Ngừng việc do mưa bão, lệnh dừng thi công (Điều 99 BLLĐ: tiền lương ngừng việc do hai bên thỏa thuận) */
  stopped: number
  /** Ngày công công trình ngoài phạm vi 10 km (hỗ trợ xăng xe 20.000 đồng/ngày, 02.4 Điều 6) */
  farSite: number
  /** Ngày lịch chưa chấm */
  missing: number
}

/** Tổng hợp công tháng của một người */
export function summarizeMonth(
  entries: AttendanceEntry[],
  year: number,
  month: number,
  holidays: Set<string>,
  startDate: Date,
  leftDate: Date | null,
): MonthSummary {
  const byDay = new Map(entries.map((e) => [dateKey(e.date), e]))
  const s: MonthSummary = { scheduled: 0, worked: 0, paidLeave: 0, annualLeave: 0, holiday: 0, personal: 0, unpaid: 0, sick: 0, stopped: 0, farSite: 0, missing: 0 }
  for (const d of monthDays(year, month)) {
    if (!employedOn(d, startDate, leftDate)) continue
    const scheduled = isScheduledDay(d, holidays)
    if (scheduled) s.scheduled++
    const e = byDay.get(dateKey(d))
    if (!e) {
      if (scheduled) s.missing++
      continue
    }
    switch (e.code) {
      case 'X': s.worked += 1; break
      case 'N': s.worked += 0.5; s.unpaid += 0.5; break
      case 'P': s.annualLeave += 1; break
      case 'L': s.holiday += 1; break
      case 'R': s.personal += 1; break
      case 'K': s.unpaid += 1; break
      case 'O': s.sick += 1; break
      case 'M': s.stopped += 1; break
    }
    if (e.farSite && (e.code === 'X' || e.code === 'N')) s.farSite += 1
  }
  s.paidLeave = s.annualLeave + s.holiday + s.personal
  return s
}

/** Kiểm tra ký hiệu nhập tay: ngày lễ chỉ chấm L, X, N (làm việc ngày lễ là làm thêm giờ, ghi phiếu làm thêm) */
export function checkEntry(d: Date, code: AttendanceCode, holidays: Set<string>): string | null {
  if (holidays.has(dateKey(d)) && code !== 'L') return 'Ngày lễ, tết chấm L; làm việc ngày lễ ghi phiếu làm thêm giờ (300%)'
  if (!holidays.has(dateKey(d)) && code === 'L') return 'Ngày này không có trong danh sách ngày nghỉ lễ, tết của năm'
  if (isSunday(d) && code !== 'L') return 'Chủ nhật là ngày nghỉ hằng tuần; làm việc Chủ nhật ghi phiếu làm thêm giờ (200%) hoặc bố trí nghỉ bù'
  return null
}

// ---------------------------------------------------------------- Nghỉ phép, nghỉ việc riêng

export const LEAVE_KINDS = ['PHEP_NAM', 'VIEC_RIENG', 'KHONG_LUONG', 'OM_DAU'] as const
export type LeaveKind = (typeof LEAVE_KINDS)[number]

export const LEAVE_KIND_LABEL: Record<LeaveKind, string> = {
  PHEP_NAM: 'Phép năm',
  VIEC_RIENG: 'Việc riêng có lương',
  KHONG_LUONG: 'Không lương',
  OM_DAU: 'Ốm đau (kèm giấy tờ y tế)',
}

/** Ký hiệu chấm công tương ứng */
export const LEAVE_CODE: Record<LeaveKind, AttendanceCode> = { PHEP_NAM: 'P', VIEC_RIENG: 'R', KHONG_LUONG: 'K', OM_DAU: 'O' }

/** Nghỉ việc riêng có hưởng lương (Điều 115 khoản 1 BLLĐ; Nội quy Điều 6.4) */
export const PERSONAL_REASONS = ['KET_HON', 'CON_KET_HON', 'TANG'] as const
export type PersonalReason = (typeof PERSONAL_REASONS)[number]
export const PERSONAL_REASON_LABEL: Record<PersonalReason, string> = {
  KET_HON: 'Bản thân kết hôn: 03 ngày',
  CON_KET_HON: 'Con đẻ, con nuôi kết hôn: 01 ngày',
  TANG: 'Cha, mẹ (đẻ, nuôi, của vợ hoặc chồng), vợ hoặc chồng, con chết: 03 ngày',
}
export const PERSONAL_REASON_DAYS: Record<PersonalReason, number> = { KET_HON: 3, CON_KET_HON: 1, TANG: 3 }

/** Nghỉ hằng năm 12 ngày làm việc khi làm đủ 12 tháng, điều kiện bình thường (Điều 113 khoản 1 điểm a BLLĐ; Nội quy Điều 6.3) */
export const ANNUAL_LEAVE_DAYS = 12
/** Cứ đủ 05 năm làm việc được tăng thêm 01 ngày (Điều 114 BLLĐ) */
export const SENIORITY_YEARS_PER_EXTRA_DAY = 5

function completedYears(from: Date, to: Date): number {
  let years = to.getUTCFullYear() - from.getUTCFullYear()
  if (to.getUTCMonth() < from.getUTCMonth() || (to.getUTCMonth() === from.getUTCMonth() && to.getUTCDate() < from.getUTCDate())) years--
  return Math.max(0, years)
}

/**
 * Số ngày phép năm được hưởng trong năm.
 * - Làm đủ cả năm: 12 + 01 ngày cho mỗi đủ 05 năm làm việc (tính đến 31/12 của năm hoặc ngày nghỉ việc).
 * - Làm chưa đủ 12 tháng: (12 + ngày tăng thêm) / 12 x số tháng làm việc; tháng có từ 50% ngày làm việc theo lịch trở lên
 *   được tính 01 tháng; làm tròn đến hàng đơn vị, phần thập phân từ 0,5 làm tròn lên (Nghị định 145/2020 Điều 66).
 */
export function annualLeaveEntitlement(year: number, startDate: Date, leftDate: Date | null, holidays: Set<string>): number {
  const yearEnd = new Date(Date.UTC(year, 11, 31))
  if (startDate > yearEnd) return 0
  if (leftDate && leftDate < new Date(Date.UTC(year, 0, 1))) return 0
  const seniorityAt = leftDate && leftDate < yearEnd ? leftDate : yearEnd
  const full = ANNUAL_LEAVE_DAYS + Math.floor(completedYears(startDate, seniorityAt) / SENIORITY_YEARS_PER_EXTRA_DAY)
  let months = 0
  for (let m = 1; m <= 12; m++) {
    const days = monthDays(year, m).filter((d) => isScheduledDay(d, holidays))
    const employed = days.filter((d) => employedOn(d, startDate, leftDate)).length
    if (days.length && employed / days.length >= 0.5) months++
  }
  if (months >= 12) return full
  return Math.floor((full * months) / 12 + 0.5)
}

/** Ngày làm việc theo lịch trong khoảng nghỉ (bỏ Chủ nhật, ngày lễ). Đơn nghỉ tính theo ngày; nghỉ nửa ngày chấm N trên bảng công. */
export function leaveDates(from: Date, to: Date, holidays: Set<string>): Date[] {
  const days: Date[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) if (isScheduledDay(d, holidays)) days.push(d)
  return days
}

/**
 * Hạn đăng ký nghỉ phép năm: trước ít nhất 03 ngày làm việc; nghỉ từ 03 ngày trở lên: trước 07 ngày (Nội quy Điều 6.3).
 * Trả về cảnh báo (không chặn: Công ty có thể đồng ý khi có lý do).
 */
export function leaveNoticeWarning(kind: LeaveKind, from: Date, days: number, today: Date, holidays: Set<string>): string | null {
  if (kind !== 'PHEP_NAM') return null
  if (days >= 3) {
    const gap = Math.round((from.getTime() - today.getTime()) / DAY_MS)
    return gap < 7 ? 'Nghỉ phép từ 03 ngày trở lên phải đăng ký trước 07 ngày (Nội quy Điều 6.3)' : null
  }
  let working = 0
  for (let d = addDays(today, 1); d < from; d = addDays(d, 1)) if (isScheduledDay(d, holidays)) working++
  return working < 3 ? 'Nghỉ phép phải đăng ký trước ít nhất 03 ngày làm việc (Nội quy Điều 6.3)' : null
}

/** Kiểm tra đơn nghỉ; trả về lỗi chặn */
export function checkLeave(input: {
  kind: LeaveKind
  reason: PersonalReason | null
  from: Date
  to: Date
  days: number
  annualRemaining: number
}): string | null {
  if (input.to < input.from) return 'Ngày kết thúc trước ngày bắt đầu'
  if (input.from.getUTCFullYear() !== input.to.getUTCFullYear()) return 'Đơn nghỉ qua hai năm: tách thành hai đơn'
  if (input.days <= 0) return 'Khoảng nghỉ không có ngày làm việc theo lịch (Chủ nhật, ngày lễ không tính)'
  if (input.kind === 'VIEC_RIENG') {
    if (!input.reason) return 'Chọn lý do nghỉ việc riêng có lương'
    const max = PERSONAL_REASON_DAYS[input.reason]
    if (input.days > max) return `Nghỉ việc riêng có lương tối đa ${max} ngày cho lý do này (Điều 115 BLLĐ); phần còn lại ghi đơn phép năm hoặc không lương`
  }
  if (input.kind === 'PHEP_NAM' && input.days > input.annualRemaining) {
    return `Số ngày phép năm còn lại là ${input.annualRemaining}; phần vượt ghi đơn nghỉ không lương`
  }
  return null
}

// ---------------------------------------------------------------- Làm thêm giờ

export const OVERTIME_KINDS = ['NGAY_THUONG', 'NGHI_TUAN', 'LE_TET'] as const
export type OvertimeKind = (typeof OVERTIME_KINDS)[number]
export const OVERTIME_KIND_LABEL: Record<OvertimeKind, string> = {
  NGAY_THUONG: 'Ngày thường',
  NGHI_TUAN: 'Ngày nghỉ hằng tuần',
  LE_TET: 'Ngày lễ, tết, ngày nghỉ có hưởng lương',
}

/** Loại ngày làm thêm: ngày lễ, tết hoặc ngày đang nghỉ phép, việc riêng có lương -> LE_TET; Chủ nhật -> NGHI_TUAN */
export function overtimeKind(d: Date, holidays: Set<string>, codeThatDay: AttendanceCode | null): OvertimeKind {
  if (holidays.has(dateKey(d)) || codeThatDay === 'P' || codeThatDay === 'R') return 'LE_TET'
  if (isSunday(d)) return 'NGHI_TUAN'
  return 'NGAY_THUONG'
}

/** Giờ làm thêm tối đa trong ngày: ngày thường 50% của 08 giờ; ngày nghỉ hằng tuần, lễ, tết 12 giờ (Nghị định 145/2020 Điều 59 khoản 1) */
export const OVERTIME_DAY_MAX: Record<OvertimeKind, number> = { NGAY_THUONG: 4, NGHI_TUAN: 12, LE_TET: 12 }
/** Không quá 40 giờ/tháng, 200 giờ/năm (Điều 107 khoản 2 BLLĐ; Nội quy Điều 4.2) */
export const OVERTIME_MONTH_MAX = 40
export const OVERTIME_YEAR_MAX = 200

export function checkOvertime(input: { kind: OvertimeKind; hours: number; dayHours: number; monthHours: number; yearHours: number; agreed: boolean }): string | null {
  if (!input.agreed) return 'Làm thêm giờ chỉ thực hiện khi người lao động đồng ý (Điều 107 khoản 2 điểm a BLLĐ; Nội quy Điều 4.1)'
  if (!(input.hours > 0)) return 'Nhập số giờ làm thêm'
  if (input.hours * 2 !== Math.round(input.hours * 2)) return 'Số giờ làm thêm tính theo bội số 0,5 giờ'
  const dayMax = OVERTIME_DAY_MAX[input.kind]
  if (input.dayHours + input.hours > dayMax) return `Vượt ${dayMax} giờ làm thêm trong 01 ngày (${OVERTIME_KIND_LABEL[input.kind].toLowerCase()}; Nghị định 145/2020 Điều 59)`
  if (input.monthHours + input.hours > OVERTIME_MONTH_MAX) return `Vượt ${OVERTIME_MONTH_MAX} giờ làm thêm trong tháng (Điều 107 BLLĐ)`
  if (input.yearHours + input.hours > OVERTIME_YEAR_MAX) return `Vượt ${OVERTIME_YEAR_MAX} giờ làm thêm trong năm (Điều 107 BLLĐ; Nội quy Điều 4.2)`
  return null
}

const DAY_RATE: Record<OvertimeKind, number> = { NGAY_THUONG: 150, NGHI_TUAN: 200, LE_TET: 300 }

/**
 * Tỷ lệ tiền lương làm thêm (% tiền lương giờ):
 * - Ban ngày: 150% / 200% / 300% (Điều 98 khoản 1 BLLĐ; 02.4 Điều 7.8).
 * - Ban đêm (22h - 6h): tỷ lệ ban ngày + 30% + 20% x tiền lương giờ ban ngày của ngày đó; ngày thường có làm thêm ban ngày
 *   thì tiền lương giờ ban ngày là 150%, không có là 100% (Điều 98 khoản 3 BLLĐ; Nghị định 145/2020 Điều 57).
 *   Kết quả: 200% / 210% / 270% / 390%.
 */
export function overtimeRatePct(kind: OvertimeKind, night: boolean, hadDayOvertime: boolean): number {
  const day = DAY_RATE[kind]
  if (!night) return day
  const dayBase = kind === 'NGAY_THUONG' ? (hadDayOvertime ? 150 : 100) : day
  return day + 30 + dayBase * 0.2
}

/** Tiền lương làm thêm = Lương HĐLĐ / Công chuẩn / 8 giờ x số giờ x tỷ lệ (02.4 Điều 7.8: tiền lương làm căn cứ là Lương HĐLĐ) */
export function overtimePay(contractSalary: number, standardDays: number, hours: number, ratePct: number): number {
  if (standardDays <= 0) return 0
  return roundVnd(((contractSalary / standardDays / 8) * hours * ratePct) / 100)
}

/** Trạng thái đơn nghỉ, phiếu làm thêm */
export const REQUEST_STATUS_LABEL = { CHO_DUYET: 'Chờ duyệt', DA_DUYET: 'Đã duyệt', TU_CHOI: 'Không duyệt', HUY: 'Đã hủy' } as const
export type RequestStatus = keyof typeof REQUEST_STATUS_LABEL
