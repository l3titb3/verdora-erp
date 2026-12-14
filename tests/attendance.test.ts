import { describe, expect, it } from 'vitest'
import { parseDateOnly } from '@/lib/rules/dates'
import {
  annualLeaveEntitlement,
  checkEntry,
  checkLeave,
  checkOvertime,
  defaultCode,
  leaveDates,
  leaveNoticeWarning,
  monthDays,
  overtimeKind,
  overtimePay,
  overtimeRatePct,
  parseMonth,
  summarizeMonth,
  type AttendanceEntry,
} from '@/lib/rules/attendance'

const d = (s: string) => parseDateOnly(s)!
// 01/01/2027 là Thứ Sáu; tháng 01/2027 có 26 ngày không phải Chủ nhật
const HOL = new Set(['2027-01-01'])

describe('Tháng, lịch làm việc (Nội quy Điều 3, 6)', () => {
  it('đọc tháng YYYY-MM', () => {
    expect(parseMonth('2027-01')).toEqual({ year: 2027, month: 1 })
    expect(parseMonth('2027-13')).toBeNull()
    expect(parseMonth('abc')).toBeNull()
    expect(monthDays(2027, 2)).toHaveLength(28)
  })

  it('điền công theo lịch: Chủ nhật không chấm, ngày lễ L, ngày khác X', () => {
    expect(defaultCode(d('2027-01-03'), HOL)).toBeNull()
    expect(defaultCode(d('2027-01-01'), HOL)).toBe('L')
    expect(defaultCode(d('2027-01-04'), HOL)).toBe('X')
  })

  it('ngày lễ chỉ chấm L; Chủ nhật làm việc ghi phiếu làm thêm', () => {
    expect(checkEntry(d('2027-01-01'), 'X', HOL)).toMatch(/300%/)
    expect(checkEntry(d('2027-01-03'), 'X', HOL)).toMatch(/200%/)
    expect(checkEntry(d('2027-01-04'), 'L', HOL)).toMatch(/không có trong danh sách/)
    expect(checkEntry(d('2027-01-04'), 'X', HOL)).toBeNull()
  })
})

describe('Tổng hợp công tháng (Mẫu BM-NS-15)', () => {
  const entries: AttendanceEntry[] = [
    { date: d('2027-01-01'), code: 'L', farSite: false },
    { date: d('2027-01-04'), code: 'X', farSite: true },
    { date: d('2027-01-05'), code: 'N', farSite: false },
    { date: d('2027-01-06'), code: 'P', farSite: false },
    { date: d('2027-01-07'), code: 'K', farSite: false },
    { date: d('2027-01-08'), code: 'O', farSite: false },
  ]

  it('đếm từng loại; nửa công: 0,5 làm việc, 0,5 không lương', () => {
    const s = summarizeMonth(entries, 2027, 1, HOL, d('2026-12-01'), null)
    expect(s.scheduled).toBe(25) // 26 ngày trừ 01/01
    expect(s.worked).toBe(1.5)
    expect(s.unpaid).toBe(1.5)
    expect(s.annualLeave).toBe(1)
    expect(s.holiday).toBe(1)
    expect(s.paidLeave).toBe(2)
    expect(s.sick).toBe(1)
    expect(s.farSite).toBe(1)
    expect(s.missing).toBe(20) // 25 ngày theo lịch, đã chấm 5 ngày làm việc theo lịch (04 - 08/01)
  })

  it('vào làm giữa tháng: chỉ tính từ ngày vào làm', () => {
    const s = summarizeMonth([], 2027, 1, HOL, d('2027-01-11'), null)
    expect(s.scheduled).toBe(18) // 11 - 16, 18 - 23, 25 - 30
  })
})

describe('Phép năm (Điều 113, 114 BLLĐ; Nghị định 145/2020 Điều 66)', () => {
  it('đủ năm: 12 ngày; đủ 05 năm làm việc: 13 ngày', () => {
    expect(annualLeaveEntitlement(2027, d('2026-12-01'), null, HOL)).toBe(12)
    expect(annualLeaveEntitlement(2027, d('2022-01-15'), null, HOL)).toBe(13)
  })

  it('chưa đủ năm: theo tỷ lệ số tháng; tháng có từ 50% ngày làm việc theo lịch được tính', () => {
    expect(annualLeaveEntitlement(2027, d('2027-07-01'), null, HOL)).toBe(6)
    // 15/03: 15/27 ngày tháng 3 -> tính tháng 3; 20/03: 10/27 -> không tính
    expect(annualLeaveEntitlement(2027, d('2027-03-15'), null, HOL)).toBe(10)
    expect(annualLeaveEntitlement(2027, d('2027-03-20'), null, HOL)).toBe(9)
  })

  it('làm tròn: phần thập phân từ 0,5 làm tròn lên', () => {
    // 13 x 6 / 12 = 6,5 -> 7; 13 x 7 / 12 = 7,58 -> 8
    expect(annualLeaveEntitlement(2027, d('2022-01-03'), d('2027-06-30'), HOL)).toBe(7)
    expect(annualLeaveEntitlement(2027, d('2022-01-03'), d('2027-07-31'), HOL)).toBe(8)
  })

  it('chưa vào làm trong năm: 0', () => {
    expect(annualLeaveEntitlement(2027, d('2028-01-02'), null, HOL)).toBe(0)
  })
})

describe('Đơn nghỉ (Mẫu BM-NS-08; Nội quy Điều 6)', () => {
  it('chỉ tính ngày làm việc theo lịch', () => {
    // 01/01 lễ, 02/01 Thứ Bảy, 03/01 Chủ nhật, 04/01 Thứ Hai
    expect(leaveDates(d('2027-01-01'), d('2027-01-04'), HOL)).toHaveLength(2)
  })

  const base = { kind: 'PHEP_NAM' as const, reason: null, from: d('2027-01-04'), to: d('2027-01-04'), days: 1, annualRemaining: 12 }
  it('việc riêng có lương tối đa theo lý do (Điều 115 BLLĐ)', () => {
    expect(checkLeave({ ...base, kind: 'VIEC_RIENG', reason: 'CON_KET_HON', to: d('2027-01-05'), days: 2 })).toMatch(/tối đa 1 ngày/)
    expect(checkLeave({ ...base, kind: 'VIEC_RIENG', reason: 'KET_HON', to: d('2027-01-06'), days: 3 })).toBeNull()
    expect(checkLeave({ ...base, kind: 'VIEC_RIENG' })).toMatch(/Chọn lý do/)
  })

  it('phép năm không vượt số ngày còn lại; không qua hai năm; phải có ngày làm việc', () => {
    expect(checkLeave({ ...base, days: 5, annualRemaining: 4 })).toMatch(/còn lại là 4/)
    expect(checkLeave({ ...base, from: d('2026-12-31'), to: d('2027-01-04') })).toMatch(/hai năm/)
    expect(checkLeave({ ...base, days: 0 })).toMatch(/không có ngày làm việc/)
    expect(checkLeave(base)).toBeNull()
  })

  it('đăng ký trước 03 ngày làm việc; nghỉ từ 03 ngày: trước 07 ngày', () => {
    const today = d('2027-01-04')
    expect(leaveNoticeWarning('PHEP_NAM', d('2027-01-07'), 1, today, HOL)).toMatch(/03 ngày làm việc/) // còn 05, 06
    expect(leaveNoticeWarning('PHEP_NAM', d('2027-01-08'), 1, today, HOL)).toBeNull() // còn 05, 06, 07
    expect(leaveNoticeWarning('PHEP_NAM', d('2027-01-10'), 3, today, HOL)).toMatch(/07 ngày/)
    expect(leaveNoticeWarning('PHEP_NAM', d('2027-01-11'), 3, today, HOL)).toBeNull()
    expect(leaveNoticeWarning('OM_DAU', d('2027-01-05'), 1, today, HOL)).toBeNull()
  })
})

describe('Làm thêm giờ (Điều 98, 107 BLLĐ; Nghị định 145/2020 Điều 57, 59; Nội quy Điều 4; 02.4 Điều 7.8)', () => {
  it('loại ngày: lễ, ngày nghỉ có hưởng lương -> 300%; Chủ nhật -> 200%', () => {
    expect(overtimeKind(d('2027-01-01'), HOL, null)).toBe('LE_TET')
    expect(overtimeKind(d('2027-01-04'), HOL, 'P')).toBe('LE_TET')
    expect(overtimeKind(d('2027-01-03'), HOL, null)).toBe('NGHI_TUAN')
    expect(overtimeKind(d('2027-01-04'), HOL, 'X')).toBe('NGAY_THUONG')
  })

  const ot = { kind: 'NGAY_THUONG' as const, hours: 4, dayHours: 0, monthHours: 0, yearHours: 0, agreed: true }
  it('giới hạn ngày, tháng, năm; người lao động phải đồng ý', () => {
    expect(checkOvertime(ot)).toBeNull()
    expect(checkOvertime({ ...ot, agreed: false })).toMatch(/đồng ý/)
    expect(checkOvertime({ ...ot, hours: 4.5 })).toMatch(/4 giờ/)
    expect(checkOvertime({ ...ot, hours: 3, dayHours: 2 })).toMatch(/4 giờ/)
    expect(checkOvertime({ ...ot, kind: 'NGHI_TUAN', hours: 12 })).toBeNull()
    expect(checkOvertime({ ...ot, hours: 3, monthHours: 38 })).toMatch(/40 giờ/)
    expect(checkOvertime({ ...ot, hours: 3, yearHours: 198 })).toMatch(/200 giờ/)
    expect(checkOvertime({ ...ot, hours: 1.25 })).toMatch(/0,5 giờ/)
  })

  it('tỷ lệ ban ngày 150/200/300%; ban đêm 200/210/270/390%', () => {
    expect(overtimeRatePct('NGAY_THUONG', false, false)).toBe(150)
    expect(overtimeRatePct('NGHI_TUAN', false, false)).toBe(200)
    expect(overtimeRatePct('LE_TET', false, false)).toBe(300)
    expect(overtimeRatePct('NGAY_THUONG', true, false)).toBe(200)
    expect(overtimeRatePct('NGAY_THUONG', true, true)).toBe(210)
    expect(overtimeRatePct('NGHI_TUAN', true, false)).toBe(270)
    expect(overtimeRatePct('LE_TET', true, false)).toBe(390)
  })

  it('tiền làm thêm tính trên Lương HĐLĐ / 26 / 8 giờ', () => {
    // 10.160.000 / 26 / 8 = 48.846,15 đ/giờ x 2 giờ x 150% = 146.538,46 -> 146.538
    expect(overtimePay(10_160_000, 26, 2, 150)).toBe(146_538)
    expect(overtimePay(10_160_000, 0, 2, 150)).toBe(0)
  })
})
