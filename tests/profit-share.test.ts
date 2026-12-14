import { describe, expect, it } from 'vitest'
import {
  contractPoints,
  parseQuarter,
  quarterFund,
  quarterMonths,
  quarterOfDate,
  shareByWeight,
  splitPayment,
  staffWeight,
  sumPoints,
  teamBonus,
  teamSplit,
  type ProfitSharePolicy,
} from '@/lib/rules/profit-share'

// Tham số ban đầu theo 05.1 và sheet "Tham so" của mô hình 05.3
const P: ProfitSharePolicy = {
  roleSalesPct: 40,
  roleTechPct: 40,
  roleOpsPct: 20,
  pointPenaltyPct: 50,
  teamBonusProfitPct: 5,
  teamBonusLaborPct: 10,
  teamBonusPayDays: 10,
  quarterFundPct: 15,
  boardTierPct: 60,
  fundPayNowPct: 70,
  fundPayDays: 15,
  staffMinKpi: 70,
}
const ok = { firstPass: true, onTime: true, noSafetyIncident: true, noComplaint: true }
const GD = 'gd'
const holders = { KD: GD, KT: GD, DH: GD }

describe('Điểm đóng góp (05.1 Điều 7; ví dụ sheet "Cong trinh", "Chia quy BGD" của 05.3, quý 4)', () => {
  // CT-2026-001: LNĐG đã thu 45.000.000, Giám đốc vừa là người mang về (đã hưởng chi phí phát triển KH) vừa phụ trách KD
  // CT-2026-002: 19.280.000; CT-2026-003: 7.666.667 (đã thu 2/3); CT-2026-004 không đạt sàn (W = 0), vai trò KT bị giảm điểm
  const rows = [
    ...contractPoints({ contributionCollected: 45000000, holders, salesExcluded: true, penaltyRole: null }, P),
    ...contractPoints({ contributionCollected: 19280000, holders, salesExcluded: false, penaltyRole: null }, P),
    ...contractPoints({ contributionCollected: 7666667, holders, salesExcluded: false, penaltyRole: null }, P),
    ...contractPoints({ contributionCollected: 0, holders, salesExcluded: false, penaltyRole: 'KT' }, P),
  ]
  it('cộng theo người, làm tròn từng vai trò: KD 10.778.667; KT 28.778.667; ĐH 14.389.333; tổng 53.946.667', () => {
    expect(sumPoints(rows)).toEqual([{ userId: GD, KD: 10778667, KT: 28778667, DH: 14389333, total: 53946667 }])
  })
  it('vai trò chịu trách nhiệm vượt dự toán, khiếu nại có căn cứ giảm 50% (Điều 7.3)', () => {
    const r = contractPoints({ contributionCollected: 10000000, holders: { KD: 'a', KT: 'b', DH: 'c' }, salesExcluded: false, penaltyRole: 'KT' }, P)
    expect(r).toEqual([
      { role: 'KD', userId: 'a', points: 4000000 },
      { role: 'KT', userId: 'b', points: 2000000 },
      { role: 'DH', userId: 'c', points: 2000000 },
    ])
  })
  it('người KD đã hưởng chi phí phát triển KH: không tính điểm KD; KT, ĐH giữ nguyên (Điều 7.2)', () => {
    const r = contractPoints({ contributionCollected: 10000000, holders: { KD: 'a', KT: 'b', DH: 'c' }, salesExcluded: true, penaltyRole: null }, P)
    expect(r.map((x) => x.role)).toEqual(['KT', 'DH'])
  })
  it('vai trò chưa giao người thì không ghi điểm', () => {
    expect(contractPoints({ contributionCollected: 10000000, holders: { KD: 'a', KT: null, DH: null }, salesExcluded: false, penaltyRole: null }, P)).toHaveLength(1)
  })
})

describe('Thưởng đội thi công, chăm sóc (Lớp A, 05.1 Điều 6; cột AD 05.3)', () => {
  it('CT-2026-001: MIN(45.000.000 x 5%, 50.000.000 x 10%) = 2.250.000', () => {
    expect(teamBonus({ meetsFloor: true, conditions: ok, lumpSum: false, contribution: 45000000, teamLabor: 50000000, collectedRatio: 1 }, P)).toBe(2250000)
  })
  it('CT-2026-002: MIN(19.280.000 x 5%, 3.600.000 x 10%) = 360.000', () => {
    expect(teamBonus({ meetsFloor: true, conditions: ok, lumpSum: false, contribution: 19280000, teamLabor: 3600000, collectedRatio: 1 }, P)).toBe(360000)
  })
  it('CT-2026-003: đã thu 2/3 tiền: MIN(575.000, 1.800.000) x 2/3 = 383.333', () => {
    expect(teamBonus({ meetsFloor: true, conditions: ok, lumpSum: false, contribution: 11500000, teamLabor: 18000000, collectedRatio: 30000000 / 45000000 }, P)).toBe(383333)
  })
  it('không đạt sàn, thiếu điều kiện hoặc tổ giao khoán: không thưởng', () => {
    const base = { meetsFloor: true, conditions: ok, lumpSum: false, contribution: 45000000, teamLabor: 50000000, collectedRatio: 1 }
    expect(teamBonus({ ...base, meetsFloor: false }, P)).toBe(0)
    expect(teamBonus({ ...base, conditions: { ...ok, onTime: false } }, P)).toBe(0)
    expect(teamBonus({ ...base, lumpSum: true }, P)).toBe(0)
  })
  it('chia trong đội theo ngày công x hệ số tay nghề x hệ số đánh giá (Điều 6.3)', () => {
    const r = teamSplit(2250000, [
      { days: 10, skill: 'TO_TRUONG', rating: 1 },
      { days: 10, skill: 'THO_CHINH', rating: 1.2 },
      { days: 20, skill: 'THO_PHU', rating: 0 },
    ])
    // Điểm 13; 13,2; 0 -> 2.250.000 x 13 / 26,2 = 1.116.412; x 13,2 / 26,2 = 1.133.588
    expect(r.map((m) => m.share)).toEqual([1116412, 1133588, 0])
  })
})

describe('Quỹ hiệu quả quý (05.1 Điều 9 - 9c; sheet "Quy" 05.3)', () => {
  const q4 = { profitBeforeBonus: 79226667, priorProfit: 0, priorFunds: 0, cashFlowPositive: true, cashReserveOk: true, overdueRatio: 10, overdueLimit: 15, hasStaff: false }
  it('quý 4 ví dụ: 79.226.667 x 15% = 11.884.000; chi ngay 8.318.800; giữ lại 3.565.200; chưa có nhân sự cố định: 100% tầng BGĐ', () => {
    const r = quarterFund(q4, P)
    expect(r.eligible).toBe(true)
    expect(r).toMatchObject({ fund: 11884000, boardTier: 11884000, staffTier: 0, payNow: 8318800, held: 3565200, ytdProfit: 79226667 })
  })
  it('có nhân sự cố định: tầng BGĐ 60%, tầng nhân viên 40%', () => {
    const r = quarterFund({ ...q4, hasStaff: true }, P)
    expect(r.boardTier).toBe(7130400)
    expect(r.staffTier).toBe(4753600)
  })
  it('thiếu một điều kiện thì không trích', () => {
    expect(quarterFund({ ...q4, cashFlowPositive: false }, P).fund).toBe(0)
    expect(quarterFund({ ...q4, overdueRatio: 15.1 }, P).fund).toBe(0)
    expect(quarterFund({ ...q4, overdueRatio: 15 }, P).eligible).toBe(true)
  })
  it('lũy kế năm = tổng lợi nhuận trước thưởng các quý - quỹ đã trích (cột E): lỗ quý trước phải bù trước', () => {
    const r = quarterFund({ ...q4, profitBeforeBonus: 20000000, priorProfit: -30000000 }, P)
    expect(r.ytdProfit).toBe(-10000000)
    expect(r.eligible).toBe(false)
  })
  it('chia tầng BGĐ theo tỷ trọng điểm; chi ngay 70%, giữ lại 30%', () => {
    expect(shareByWeight(11884000, [53946667, 0])).toEqual([11884000, 0])
    expect(shareByWeight(1000000, [2, 1])).toEqual([666667, 333333])
    expect(splitPayment(666667, P)).toEqual({ payNow: 466667, held: 200000 })
  })
  it('tầng nhân viên: lương chức danh x KPI bình quân / 100 x số tháng; KPI dưới 70 không được chia (Điều 9b.2)', () => {
    expect(staffWeight({ titleSalary: 8000000, kpiScores: [90, 100, 110], months: 3 }, P)).toEqual({ avgKpi: 100, eligible: true, weight: 24000000 })
    expect(staffWeight({ titleSalary: 8000000, kpiScores: [60, 70, 75], months: 3 }, P).eligible).toBe(false)
    expect(staffWeight({ titleSalary: 8000000, kpiScores: [], months: 3 }, P).eligible).toBe(false)
  })
  it('quý', () => {
    expect(parseQuarter('2027-Q2')).toEqual({ year: 2027, quarter: 2 })
    expect(parseQuarter('2027-Q5')).toBeNull()
    expect(quarterOfDate(new Date(Date.UTC(2026, 9, 15)))).toEqual({ year: 2026, quarter: 4 })
    expect(quarterMonths(2027, 2)).toEqual(['2027-04', '2027-05', '2027-06'])
  })
})
