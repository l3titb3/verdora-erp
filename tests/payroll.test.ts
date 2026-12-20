import { describe, expect, it } from 'vitest'
import {
  companyKpi,
  computePayroll,
  insurance,
  payDays,
  payrollTax,
  personalCoef,
  progressiveTax,
  salaryZone,
  wageFund,
  type LineInput,
  type PayrollPolicy,
} from '@/lib/rules/payroll'

/** Tham số mặc định theo 02.4 và sheet "Tham so" của 02.8 */
const P: PayrollPolicy = {
  minWage: 5_080_000,
  standardDays: 26,
  fundRatePct: 20.5,
  fundSpendPct: 75,
  kpiZone2Pct: 75,
  kpiZone3Pct: 100,
  kpiCapPct: 120,
  kpiRevenueWeightPct: 50,
  kpiProfitWeightPct: 50,
  kBoard: 1.1,
  kOther: 1,
  personalFullScore: 80,
  personalMidScore: 70,
  personalMidCoef: 0.7,
  disciplineMaxCoef: 0.7,
  probationBonusPct: 85,
  mealPerDay: 30_000,
  mealTaxFreeMonth: 730_000,
  farSiteFuelPerDay: 20_000,
  empBhxhPct: 8,
  empBhytPct: 1.5,
  empBhtnPct: 1,
  coBhxhPct: 17.5,
  coBhytPct: 3,
  coBhtnPct: 1,
  kpcdPct: 2,
  insuranceMinAbsentDays: 14,
  selfDeduction: 15_500_000,
  dependentDeduction: 6_200_000,
  taxBrackets: [10_000_000, 30_000_000, 60_000_000, 100_000_000],
  taxRates: [5, 10, 20, 30, 35],
  shortTermTaxPct: 10,
  shortTermTaxThreshold: 5_000_000,
  payDaysMethod: 'TRU_NGAY_NGHI',
}

/** Giám đốc: B1 bậc 1 10.160.000, Lương chức danh 18.288.000 (02.4 Điều 3a, 3b) */
const GD: LineInput = {
  employeeId: 'gd',
  kind: 'CD',
  board: true,
  probation: false,
  contractSalary: 10_160_000,
  stepSalary: 10_160_000,
  firstStepSalary: 10_160_000,
  titleSalary: 18_288_000,
  allowance: 0,
  payDays: 26,
  workedDays: 0,
  farSiteDays: 0,
  stoppedDays: 0,
  unpaidDays: 0,
  kpiScore: 95,
  disciplined: false,
  overtime: [],
  phoneAllowance: 0,
  fuelAllowance: 0,
  farSiteEligible: false,
  otherBonus: 0,
  otherDeduction: 0,
  dependents: 0,
  insuranceEligible: true,
  longTermTax: true,
  taxCommitment: false,
}
const RICH = 10_000_000_000 // doanh thu đủ lớn để Hệ số giới hạn quỹ = 1

describe('KPI Công ty, vùng lương, quỹ lương (02.4 Điều 3c, 7.1, 7.2; 02.8 "KPI cong ty")', () => {
  it('ví dụ 02.8: thu tiền 240/300 triệu, lợi nhuận gộp 72/90 triệu, lợi nhuận trước thuế âm -> 80%, vùng 2', () => {
    const k = companyKpi({ planRevenue: 300_000_000, actualRevenue: 240_000_000, planProfit: 90_000_000, actualProfit: 72_000_000, profitBeforeTax: -3_000_000 }, P)
    expect(k.applied).toBeCloseTo(80)
    expect(salaryZone(k.applied, P)).toBe(2)
  })

  it('mỗi chỉ tiêu tối đa 120%; lợi nhuận trước thuế âm thì KPI tối đa 100%', () => {
    const k = companyKpi({ planRevenue: 100, actualRevenue: 200, planProfit: 100, actualProfit: 110, profitBeforeTax: 1 }, P)
    expect(k.revenue).toBe(120)
    expect(k.applied).toBeCloseTo(115)
    expect(companyKpi({ planRevenue: 100, actualRevenue: 200, planProfit: 100, actualProfit: 110, profitBeforeTax: -1 }, P).applied).toBe(100)
  })

  it('ranh giới vùng: dưới 75% vùng 1; 75% - 100% vùng 2; trên 100% vùng 3', () => {
    expect(salaryZone(74.99, P)).toBe(1)
    expect(salaryZone(75, P)).toBe(2)
    expect(salaryZone(100, P)).toBe(2)
    expect(salaryZone(100.01, P)).toBe(3)
  })

  it('quỹ lương: 250 triệu doanh thu thuần -> trích 51.250.000, được chi 38.437.500', () => {
    expect(wageFund(250_000_000, P)).toEqual({ accrued: 51_250_000, available: 38_437_500 })
  })

  it('hệ số cá nhân: từ 80 điểm 1,0; 70 - dưới 80 điểm 0,7; dưới 70 điểm 0; kỷ luật tối đa 0,7', () => {
    expect(personalCoef(80, false, P)).toBe(1)
    expect(personalCoef(79.9, false, P)).toBe(0.7)
    expect(personalCoef(69, false, P)).toBe(0)
    expect(personalCoef(95, true, P)).toBe(0.7)
    expect(personalCoef(null, false, P)).toBe(0)
  })
})

describe('Ngày công tính lương (02.4 Điều 7.2; chờ Giám đốc chọn cách tính)', () => {
  it('đủ lịch: 26 với mọi cách', () => {
    for (const m of ['TRU_NGAY_NGHI', 'THEO_CHU', 'TY_LE'] as const) expect(payDays(24, 24, m, 26)).toBe(26)
  })
  it('tháng 24 ngày theo lịch, nghỉ không lương 01 ngày', () => {
    expect(payDays(23, 24, 'TRU_NGAY_NGHI', 26)).toBe(25)
    expect(payDays(23, 24, 'THEO_CHU', 26)).toBe(23)
    expect(payDays(23, 24, 'TY_LE', 26)).toBe(24.92)
  })
  it('vào làm giữa tháng: 10 ngày có lương / 24 ngày theo lịch', () => {
    expect(payDays(10, 24, 'TRU_NGAY_NGHI', 26)).toBe(12)
    expect(payDays(10, 24, 'THEO_CHU', 26)).toBe(10)
    expect(payDays(10, 24, 'TY_LE', 26)).toBe(10.83)
  })
})

describe('Lương tháng của Giám đốc theo ví dụ 02.4 Điều 7.7', () => {
  const pay = (kpi: number) => computePayroll([GD], { kpi, netRevenue: RICH }, P).lines[0]
  it('KPI Công ty 70%: 10.160.000', () => {
    expect(pay(70).basePay + pay(70).bonus).toBe(10_160_000)
  })
  it('KPI Công ty 90%: 10.160.000 + (18.288.000 - 10.160.000) x 90% = 17.475.200', () => {
    expect(pay(90).basePay + pay(90).bonus).toBe(17_475_200)
  })
  it('KPI Công ty 110%: 18.288.000 x 1,1 = 20.116.800, cộng thưởng vượt chuẩn', () => {
    const l = pay(110)
    expect(l.basePay + l.bonus).toBe(20_116_800)
    expect(l.excessBonus).toBeGreaterThan(0)
  })
})

describe('Hệ số giới hạn quỹ, thưởng vượt chuẩn (02.4 Điều 3c khoản 3, Điều 7.5, 7.6)', () => {
  const NV: LineInput = { ...GD, employeeId: 'nv', board: false, contractSalary: 5_419_000, stepSalary: 5_419_000, firstStepSalary: 5_419_000, titleSalary: 7_544_000 }

  it('quỹ không đủ: thưởng năng suất mọi người giảm cùng tỷ lệ, Lương HĐLĐ trả đủ', () => {
    // Vùng 2, KPI 90%: thưởng trước giới hạn GĐ 7.315.200, NV 1.912.500; quỹ được chi 20.000.000
    const netRevenue = Math.round(20_000_000 / 0.205 / 0.75)
    const r = computePayroll([GD, NV], { kpi: 90, netRevenue }, P)
    expect(r.totals.baseTotal).toBe(15_579_000)
    expect(r.totals.bonusBeforeTotal).toBe(7_315_200 + 1_912_500)
    const coef = (r.totals.fundAvailable - 15_579_000) / (7_315_200 + 1_912_500)
    expect(r.totals.fundCoef).toBeCloseTo(coef, 10)
    expect(r.lines[0].basePay).toBe(10_160_000)
    expect(r.lines[0].bonus).toBe(Math.round(7_315_200 * coef))
    expect(r.totals.excessFund).toBe(0)
  })

  it('quỹ âm sau Lương HĐLĐ: không có thưởng năng suất', () => {
    const r = computePayroll([GD, NV], { kpi: 90, netRevenue: 1_000_000 }, P)
    expect(r.totals.fundCoef).toBe(0)
    expect(r.lines.every((l) => l.bonus === 0)).toBe(true)
  })

  it('vùng 3, quỹ dư: chia thưởng vượt chuẩn theo Lương chức danh cá nhân x K x hệ số cá nhân x công', () => {
    const r = computePayroll([GD, NV], { kpi: 110, netRevenue: 400_000_000 }, P)
    const w1 = Math.round(18_288_000 * 1.1)
    const w2 = 7_544_000
    expect(r.totals.weightTotal).toBe(w1 + w2)
    const paid = r.totals.baseTotal + r.lines.reduce((s, l) => s + l.bonus, 0)
    expect(r.totals.excessFund).toBe(r.totals.fundAvailable - paid)
    expect(r.lines[1].excessBonus).toBe(Math.round((r.totals.excessFund * w2) / (w1 + w2)))
  })

  it('lao động công trình: chỉ lương theo ngày công, không thưởng năng suất', () => {
    const ct: LineInput = { ...NV, employeeId: 'ct', kind: 'CT', payDays: 22 }
    const l = computePayroll([ct], { kpi: 110, netRevenue: RICH }, P).lines[0]
    expect(l.basePay).toBe(Math.round((5_419_000 * 22) / 26))
    expect(l.bonus + l.excessBonus).toBe(0)
  })

  it('thử việc: lương 85%, thưởng năng suất 85% (02.4 Điều 4.2)', () => {
    const tv: LineInput = { ...NV, probation: true, contractSalary: Math.round(5_419_000 * 0.85) }
    const l = computePayroll([tv], { kpi: 90, netRevenue: RICH }, P).lines[0]
    expect(l.basePay).toBe(4_606_150)
    expect(l.bonus).toBe(Math.round((7_544_000 - 5_419_000) * 0.9 * 0.85))
  })
})

describe('Bảo hiểm, thuế TNCN (02.4 Điều 7.10, 7.11; 02.8)', () => {
  it('Người lao động 10,5%, Công ty 21,5% + KPCĐ 2% trên Lương HĐLĐ', () => {
    const i = insurance(10_160_000, true, 0, P)
    expect(i.emp).toEqual({ bhxh: 812_800, bhyt: 152_400, bhtn: 101_600 })
    expect(i.co).toEqual({ bhxh: 1_778_000, bhyt: 304_800, bhtn: 101_600, kpcd: 203_200 })
  })
  it('không đóng: thử việc, hợp đồng dưới 01 tháng; nghỉ không lương từ 14 ngày làm việc', () => {
    expect(insurance(10_160_000, false, 0, P).empTotal).toBe(0)
    expect(insurance(10_160_000, true, 14, P).empTotal).toBe(0)
    expect(insurance(10_160_000, true, 13, P).empTotal).toBe(1_066_800)
  })
  it('biểu lũy tiến 5 bậc', () => {
    expect(progressiveTax(10_000_000, P)).toBe(500_000)
    expect(progressiveTax(15_000_000, P)).toBe(1_000_000)
    expect(progressiveTax(120_000_000, P)).toBe(500_000 + 2_000_000 + 6_000_000 + 12_000_000 + 7_000_000)
  })
  it('giảm trừ bảo hiểm, bản thân 15,5 triệu, người phụ thuộc 6,2 triệu', () => {
    expect(payrollTax({ taxable: 30_000_000, empInsurance: 1_066_800, dependents: 1, longTerm: true, commitment: false }, P)).toEqual({
      assessable: 7_233_200,
      tax: 361_660,
    })
  })
  it('hợp đồng dưới 03 tháng: 10% khi từ 5.000.000 đồng; có cam kết thì không khấu trừ', () => {
    expect(payrollTax({ taxable: 6_000_000, empInsurance: 0, dependents: 0, longTerm: false, commitment: false }, P).tax).toBe(600_000)
    expect(payrollTax({ taxable: 4_999_999, empInsurance: 0, dependents: 0, longTerm: false, commitment: false }, P).tax).toBe(0)
    expect(payrollTax({ taxable: 6_000_000, empInsurance: 0, dependents: 0, longTerm: false, commitment: true }, P).tax).toBe(0)
  })
})

describe('Làm thêm, hỗ trợ, ngừng việc (02.4 Điều 6, 7.8; Điều 99 BLLĐ)', () => {
  const ct: LineInput = {
    ...GD,
    employeeId: 'cn',
    kind: 'CT',
    board: false,
    contractSalary: 5_080_000,
    stepSalary: 5_080_000,
    firstStepSalary: 5_080_000,
    titleSalary: 6_172_000,
    payDays: 26,
    workedDays: 26,
    farSiteDays: 10,
    farSiteEligible: true,
    stoppedDays: 0,
    overtime: [{ hours: 4, ratePct: 150 }, { hours: 2, ratePct: 200 }],
  }
  it('tiền làm thêm trên Lương HĐLĐ / 26 / 8; phần vượt lương giờ bình thường không chịu thuế', () => {
    const l = computePayroll([ct], { kpi: 0, netRevenue: 0 }, P).lines[0]
    const hourly = 5_080_000 / 26 / 8
    expect(l.overtimePay).toBe(Math.round(hourly * 4 * 1.5 + hourly * 2 * 2))
    expect(l.overtimeExempt).toBe(l.overtimePay - Math.round(hourly * 6))
  })
  it('ăn giữa ca 30.000 đồng/ngày; phần vượt 730.000 đồng chịu thuế; xăng xe công trình 20.000 đồng/ngày', () => {
    const l = computePayroll([ct], { kpi: 0, netRevenue: 0 }, P).lines[0]
    expect(l.meal).toBe(780_000)
    expect(l.farSiteFuel).toBe(200_000)
    expect(l.taxable).toBe(l.gross - 730_000 - 200_000 - l.overtimeExempt)
    expect(computePayroll([{ ...ct, farSiteEligible: false }], { kpi: 0, netRevenue: 0 }, P).lines[0].farSiteFuel).toBe(0)
  })
  it('ngày ngừng việc do mưa bão: tạm trả theo lương tối thiểu vùng / 26', () => {
    const l = computePayroll([{ ...ct, payDays: 24, stoppedDays: 2 }], { kpi: 0, netRevenue: 0 }, P).lines[0]
    expect(l.stopPay).toBe(Math.round((5_080_000 / 26) * 2))
  })
  it('điện thoại, xăng xe khoán theo tháng tính theo ngày công, không vượt mức tháng', () => {
    const nv: LineInput = { ...GD, phoneAllowance: 300_000, fuelAllowance: 600_000, payDays: 13 }
    const l = computePayroll([nv], { kpi: 0, netRevenue: 0 }, P).lines[0]
    expect(l.phone).toBe(150_000)
    expect(l.fuel).toBe(300_000)
  })
  it('thực lĩnh = tổng thu nhập - bảo hiểm - thuế - khấu trừ khác; chi phí = tổng thu nhập + bảo hiểm Công ty', () => {
    const l = computePayroll([{ ...GD, otherDeduction: 1_000_000 }], { kpi: 90, netRevenue: RICH }, P).lines[0]
    expect(l.net).toBe(l.gross - l.empInsurance - l.tax - 1_000_000)
    expect(l.totalCost).toBe(l.gross + l.coBhxh + l.coBhyt + l.coBhtn + l.kpcd)
  })
})
