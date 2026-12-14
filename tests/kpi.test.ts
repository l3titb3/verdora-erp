import { describe, expect, it } from 'vitest'
import { assignedLate, boardScore, checkActual, checkItems, completionRate, kpiGrade, poorMonths, poorStreak, round1, scoreSheet, type KpiItemInput, type KpiKind } from '@/lib/rules/kpi'

const CAP = 120
const item = (kind: KpiKind, weightPct: number, plan: number | null, actual: number | null, name = 'x'): KpiItemInput => ({ name, kind, weightPct, plan, actual })

describe('Tỷ lệ hoàn thành (02.5 Điều 3; công thức cột G phiếu 02.9)', () => {
  it('Cao: thực hiện / kế hoạch, tối đa 120%; kế hoạch 0 thì 0%', () => {
    expect(completionRate('CAO', 4, 5, CAP)).toBe(120)
    expect(completionRate('CAO', 4, 3, CAP)).toBe(75)
    expect(completionRate('CAO', 0, 3, CAP)).toBe(0)
  })
  it('Thấp: kế hoạch / thực hiện; thực hiện 0 thì 120%', () => {
    expect(completionRate('THAP', 1, 0, CAP)).toBe(120)
    expect(completionRate('THAP', 0.1, 0.12, CAP)).toBeCloseTo(83.333, 2)
  })
  it('Đạt / Không đạt; định tính 5 = 110%, 4 = 100%, 3 = 85%, 2 = 60%, 1 = 0%', () => {
    expect(completionRate('DAT', 1, 1, CAP)).toBe(100)
    expect(completionRate('DAT', 1, 0, CAP)).toBe(0)
    expect([1, 2, 3, 4, 5].map((s) => completionRate('DINH_TINH', null, s, CAP))).toEqual([0, 60, 85, 100, 110])
  })
  it('chưa nhập thực hiện thì 0%', () => {
    expect(completionRate('CAO', 10, null, CAP)).toBe(0)
  })
})

describe('Điểm phiếu KPI: đối chiếu ví dụ tệp 02.9 (giá trị tính lại bằng LibreOffice)', () => {
  it('KPI_01 Giám đốc: 104,4 điểm, xếp loại A', () => {
    const s = scoreSheet(
      [
        item('CAO', 25, 600_000_000, 640_000_000),
        item('CAO', 25, 60_000_000, 55_000_000),
        item('CAO', 15, 40_000_000, 42_000_000),
        item('THAP', 10, 0.1, 0.08),
        item('CAO', 10, 4, 5),
        item('DAT', 10, 1, 1),
        item('DAT', 5, 1, 1),
      ],
      CAP,
    )
    expect(s.rows.map((r) => r.points)).toEqual([26.7, 22.9, 15.8, 12, 12, 10, 5])
    expect(s.total).toBe(104.4)
    expect(kpiGrade(s.total).grade).toBe('A')
  })
  it('KPI_10 Lái xe: 0,97 x 35% = 33,95 làm tròn 34,0 như Excel; tổng 103,6', () => {
    const s = scoreSheet([item('CAO', 35, 1, 0.97), item('THAP', 25, 1, 0), item('THAP', 20, 1, 1.02), item('DAT', 20, 1, 1)], CAP)
    expect(s.rows.map((r) => r.points)).toEqual([34, 30, 19.6, 20])
    expect(s.total).toBe(103.6)
  })
  it('KPI_08 Kỹ thuật viên có chỉ tiêu định tính: 97,0 điểm, xếp loại B', () => {
    const s = scoreSheet([item('CAO', 30, 26, 26), item('DINH_TINH', 30, 4, 4), item('DAT', 20, 1, 1), item('DINH_TINH', 20, 4, 3)], CAP)
    expect(s.total).toBe(97)
    expect(kpiGrade(s.total).grade).toBe('B')
  })
  it('KPI_07 Tổ trưởng chăm sóc: 111,1 điểm, xếp loại A+', () => {
    const s = scoreSheet([item('CAO', 30, 0.98, 0.99), item('THAP', 25, 5, 4), item('THAP', 20, 2, 1), item('THAP', 15, 1, 0.95), item('DINH_TINH', 10, 4, 5)], CAP)
    expect(s.total).toBe(111.1)
    expect(kpiGrade(s.total).grade).toBe('A+')
  })
  it('Phó Giám đốc = 70% điểm khối + 30% điểm Giám đốc: KPI_02 101,4 và KPI_01 104,4 cho 102,3; KPI_05 103,2 cho 103,6', () => {
    expect(boardScore(101.4, 104.4)).toBe(102.3)
    expect(boardScore(103.2, 104.4)).toBe(103.6)
  })
})

describe('Xếp loại (02.5 Điều 4)', () => {
  it('ngưỡng 110, 100, 90, 80, 70', () => {
    expect([110, 109.9, 100, 90, 80, 79.9, 70, 69.9, 0].map((s) => kpiGrade(s).grade)).toEqual(['A+', 'A', 'A', 'B', 'C', 'D', 'D', 'E', 'E'])
  })
  it('làm tròn 0,1 nửa lên', () => {
    expect(round1(33.95)).toBe(34)
    expect(round1(0.97 * 0.35 * 100)).toBe(34)
    expect(round1(15.75)).toBe(15.8)
  })
})

describe('Kiểm tra bộ chỉ tiêu (02.5 Điều 2)', () => {
  it('tổng trọng số phải 100%; Cao, Thấp phải có kế hoạch', () => {
    const r = checkItems([
      { name: 'A', kind: 'CAO', weightPct: 50, plan: 10 },
      { name: 'B', kind: 'THAP', weightPct: 40, plan: null },
    ])
    expect(r.errors).toEqual(['Tổng trọng số 90%, phải bằng 100%', 'B: nhập kế hoạch'])
  })
  it('bộ chỉ tiêu Giám đốc (02.5 Điều 6): 07 chỉ tiêu, 01 chỉ tiêu 5% chỉ cảnh báo', () => {
    const r = checkItems([25, 25, 15, 10, 10, 10, 5].map((w, i) => ({ name: `C${i + 1}`, kind: 'CAO' as const, weightPct: w, plan: 1 })))
    expect(r.errors).toEqual([])
    expect(r.warnings).toEqual(['Có 7 chỉ tiêu; quy chế quy định mỗi vị trí từ 04 đến 06 chỉ tiêu', 'Chỉ tiêu có trọng số dưới 10%: C7'])
  })
  it('định tính quá 30% cảnh báo (KPI_08 có 50% định tính)', () => {
    const r = checkItems([
      { name: 'A', kind: 'CAO', weightPct: 30, plan: 26 },
      { name: 'B', kind: 'DINH_TINH', weightPct: 30, plan: 4 },
      { name: 'C', kind: 'DAT', weightPct: 20, plan: 1 },
      { name: 'D', kind: 'DINH_TINH', weightPct: 20, plan: 4 },
    ])
    expect(r.errors).toEqual([])
    expect(r.warnings).toEqual(['Chỉ tiêu định tính chiếm 50% trọng số; quy chế quy định tối đa 30%'])
  })
  it('số thực hiện: Đạt nhập 0 hoặc 1; định tính 1 đến 5', () => {
    expect(checkActual('DAT', 2)).toBe('nhập 1 (đạt) hoặc 0 (không đạt)')
    expect(checkActual('DINH_TINH', 6)).toBe('nhập điểm 1 đến 5')
    expect(checkActual('CAO', 5)).toBeNull()
  })
})

describe('Thời hạn, theo dõi', () => {
  it('giao chỉ tiêu sau ngày 05 của tháng là giao muộn (02.5 Điều 2.4)', () => {
    expect(assignedLate({ year: 2027, month: 3 }, new Date(Date.UTC(2027, 2, 5, 23)))).toBe(true)
    expect(assignedLate({ year: 2027, month: 3 }, new Date(Date.UTC(2027, 2, 4, 23)))).toBe(false)
  })
  it('xếp loại E từ 03 tháng trong 06 tháng liên tiếp', () => {
    const g = [
      { month: '2026-09', grade: 'E' },
      { month: '2027-01', grade: 'E' },
      { month: '2027-02', grade: 'C' },
      { month: '2027-03', grade: 'E' },
      { month: '2027-04', grade: 'E' },
    ]
    expect(poorMonths(g, '2027-04')).toBe(3)
    expect(poorMonths(g, '2027-02')).toBe(2)
    expect(poorMonths(g, '2027-05')).toBe(3)
    // 02 tháng liên tiếp xếp loại E (02.5 Điều 4)
    expect(poorStreak(g, '2027-04')).toBe(2)
    expect(poorStreak(g, '2027-03')).toBe(1)
    expect(poorStreak(g, '2027-05')).toBe(0)
    expect(poorStreak(g, '2027-01')).toBe(1)
  })
})
