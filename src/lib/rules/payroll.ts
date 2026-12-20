import { roundVnd } from './money'

/**
 * Bảng lương tháng.
 * Căn cứ: Quy chế tiền lương, tiền thưởng, phúc lợi (02.4) Điều 3, 3c, 4.2, 6, 7, 7a, 11; mô hình Excel 02.8 (sheet "Tham so",
 * "KPI cong ty", "Bang luong thang"); Bộ luật Lao động 2019 Điều 98, 99; Luật BHXH 41/2024; Luật Thuế TNCN và văn bản hướng dẫn.
 * Mọi tham số lấy từ PayrollPolicy (tương ứng sheet "Tham so" của 02.8), không viết cứng.
 */

export type PayrollPolicy = {
  minWage: number
  standardDays: number
  fundRatePct: number
  fundSpendPct: number
  kpiZone2Pct: number
  kpiZone3Pct: number
  kpiCapPct: number
  kpiRevenueWeightPct: number
  kpiProfitWeightPct: number
  kBoard: number
  kOther: number
  personalFullScore: number
  personalMidScore: number
  personalMidCoef: number
  disciplineMaxCoef: number
  probationBonusPct: number
  mealPerDay: number
  mealTaxFreeMonth: number
  farSiteFuelPerDay: number
  empBhxhPct: number
  empBhytPct: number
  empBhtnPct: number
  coBhxhPct: number
  coBhytPct: number
  coBhtnPct: number
  kpcdPct: number
  insuranceMinAbsentDays: number
  selfDeduction: number
  dependentDeduction: number
  taxBrackets: number[]
  taxRates: number[]
  shortTermTaxPct: number
  shortTermTaxThreshold: number
  payDaysMethod: PayDaysMethod
}

// ---------------------------------------------------------------- KPI Công ty, vùng lương, quỹ lương

export type CompanyKpiInput = { planRevenue: number; actualRevenue: number; planProfit: number; actualProfit: number; profitBeforeTax: number }

/**
 * KPI Công ty tháng = trọng số x (Doanh thu thuần đã thu tiền / kế hoạch) + trọng số x (Lợi nhuận gộp / kế hoạch);
 * mỗi chỉ tiêu tối đa 120%; lợi nhuận trước thuế âm thì tối đa 100% (02.4 Điều 7.1; 02.8 "KPI cong ty"). Kết quả là %.
 */
export function companyKpi(k: CompanyKpiInput, p: PayrollPolicy) {
  const ratio = (actual: number, plan: number) => (plan > 0 ? Math.min(p.kpiCapPct, (actual / plan) * 100) : 0)
  const revenue = ratio(k.actualRevenue, k.planRevenue)
  const profit = ratio(k.actualProfit, k.planProfit)
  const raw = (revenue * p.kpiRevenueWeightPct + profit * p.kpiProfitWeightPct) / 100
  const applied = k.profitBeforeTax < 0 ? Math.min(100, raw) : raw
  return { revenue, profit, raw, applied }
}

/** Vùng lương: 1 dưới 75% (chỉ Lương HĐLĐ); 2 từ 75% đến 100%; 3 trên 100% (02.4 Điều 7.2) */
export function salaryZone(kpiPct: number, p: PayrollPolicy): 1 | 2 | 3 {
  if (kpiPct < p.kpiZone2Pct) return 1
  if (kpiPct <= p.kpiZone3Pct) return 2
  return 3
}

/** Quỹ lương được chi = Doanh thu thuần x 20,5% x 75% (02.4 Điều 3c khoản 1) */
export function wageFund(netRevenue: number, p: PayrollPolicy) {
  const accrued = roundVnd((netRevenue * p.fundRatePct) / 100)
  return { accrued, available: roundVnd((accrued * p.fundSpendPct) / 100) }
}

/** Hệ số điều chỉnh cá nhân theo điểm KPI cá nhân tháng; bị kỷ luật trong tháng tối đa 0,7 (02.4 Điều 7.4) */
export function personalCoef(score: number | null, disciplined: boolean, p: PayrollPolicy): number {
  const s = score ?? 0
  const c = s >= p.personalFullScore ? 1 : s >= p.personalMidScore ? p.personalMidCoef : 0
  return disciplined ? Math.min(c, p.disciplineMaxCoef) : c
}

// ---------------------------------------------------------------- Ngày công tính lương

/**
 * Cách tính ngày công tính lương của nhân sự cố định khi có ngày không hưởng lương. Giám đốc chọn TRU_NGAY_NGHI ngày 14/12/2026;
 * hai cách còn lại giữ để đối chiếu, chỉ dùng khi quy chế 02.4 được sửa đổi:
 * - TRU_NGAY_NGHI: 26 trừ số ngày theo lịch không hưởng lương (kể cả ngày chưa vào làm, đã nghỉ việc).
 * - THEO_CHU: đủ lịch tính 26; thiếu thì lấy số ngày có hưởng lương (đúng chữ 02.4 Điều 7.2).
 * - TY_LE: 26 x ngày có hưởng lương / ngày làm việc theo lịch của tháng.
 */
export const PAY_DAYS_METHODS = ['TRU_NGAY_NGHI', 'THEO_CHU', 'TY_LE'] as const
export type PayDaysMethod = (typeof PAY_DAYS_METHODS)[number]
export const PAY_DAYS_METHOD_LABEL: Record<PayDaysMethod, string> = {
  TRU_NGAY_NGHI: '26 trừ số ngày nghỉ không lương',
  THEO_CHU: 'Đủ lịch tính 26, thiếu lấy số ngày thực tế (đúng chữ 02.4 Điều 7.2)',
  TY_LE: '26 x ngày có lương / ngày làm việc theo lịch của tháng',
}

/**
 * paidDays: ngày làm việc (X, N) + nghỉ hưởng nguyên lương (P, L, R); monthScheduled: ngày làm việc theo lịch của cả tháng
 * (không trừ thời gian chưa vào làm). Ngày công tính lương không vượt công chuẩn.
 */
export function payDays(paidDays: number, monthScheduled: number, method: PayDaysMethod, standard: number): number {
  if (monthScheduled <= 0) return 0
  const absent = Math.max(0, monthScheduled - paidDays)
  let days: number
  if (method === 'TRU_NGAY_NGHI') days = standard - absent
  else if (method === 'THEO_CHU') days = absent === 0 ? standard : paidDays
  else days = (standard * paidDays) / monthScheduled
  return Math.max(0, Math.min(standard, Math.round(days * 100) / 100))
}

// ---------------------------------------------------------------- Bảo hiểm, thuế

/**
 * Bảo hiểm bắt buộc: người có hợp đồng lao động từ đủ 01 tháng (không gồm hợp đồng thử việc); tháng không làm việc và không hưởng
 * tiền lương từ 14 ngày làm việc trở lên thì không đóng (Luật BHXH 41/2024; 02.4 Điều 7a khoản 4, Điều 10).
 * Tiền lương đóng = Lương HĐLĐ + phụ cấp lương (02.4 Điều 3a; 02.8 cột "Lương đóng BH").
 */
export function insurance(base: number, eligible: boolean, unpaidDays: number, p: PayrollPolicy) {
  const insured = eligible && unpaidDays < p.insuranceMinAbsentDays
  const pct = (rate: number) => (insured ? roundVnd((base * rate) / 100) : 0)
  const emp = { bhxh: pct(p.empBhxhPct), bhyt: pct(p.empBhytPct), bhtn: pct(p.empBhtnPct) }
  const co = { bhxh: pct(p.coBhxhPct), bhyt: pct(p.coBhytPct), bhtn: pct(p.coBhtnPct), kpcd: pct(p.kpcdPct) }
  return { insured, base: insured ? base : 0, emp, empTotal: emp.bhxh + emp.bhyt + emp.bhtn, co, coTotal: co.bhxh + co.bhyt + co.bhtn + co.kpcd }
}

/** Thuế TNCN theo biểu lũy tiến từng phần trên thu nhập tính thuế tháng */
export function progressiveTax(assessable: number, p: PayrollPolicy): number {
  if (assessable <= 0) return 0
  let tax = 0
  let lower = 0
  for (let i = 0; i < p.taxRates.length; i++) {
    const upper = i < p.taxBrackets.length ? p.taxBrackets[i] : Infinity
    if (assessable > lower) tax += ((Math.min(assessable, upper) - lower) * p.taxRates[i]) / 100
    lower = upper
  }
  return roundVnd(tax)
}

/**
 * Thuế TNCN của kỳ lương.
 * - Hợp đồng lao động từ 03 tháng: lũy tiến sau giảm trừ bảo hiểm, bản thân, người phụ thuộc.
 * - Hợp đồng dưới 03 tháng (gồm thử việc): khấu trừ 10% khi khoản chi từ 5.000.000 đồng; có cam kết theo mẫu của cơ quan thuế thì
 *   không khấu trừ (02.4 Điều 7a khoản 5; Nghị định 253/2026/NĐ-CP).
 */
export function payrollTax(input: { taxable: number; empInsurance: number; dependents: number; longTerm: boolean; commitment: boolean }, p: PayrollPolicy) {
  if (!input.longTerm) {
    if (input.commitment || input.taxable < p.shortTermTaxThreshold) return { assessable: 0, tax: 0 }
    return { assessable: input.taxable, tax: roundVnd((input.taxable * p.shortTermTaxPct) / 100) }
  }
  const assessable = Math.max(0, input.taxable - input.empInsurance - p.selfDeduction - input.dependents * p.dependentDeduction)
  return { assessable, tax: progressiveTax(assessable, p) }
}

// ---------------------------------------------------------------- Dòng lương

export type PayrollKind = 'CD' | 'CT'
export const PAYROLL_KIND_LABEL: Record<PayrollKind, string> = { CD: 'Nhân sự cố định', CT: 'Lao động công trình (lương theo ngày công)' }

export type OvertimeItem = { hours: number; ratePct: number }

export type LineInput = {
  employeeId: string
  kind: PayrollKind
  board: boolean
  probation: boolean
  /** Lương theo hợp đồng đang hưởng (thử việc: 85%) */
  contractSalary: number
  /** Mức của bậc theo thang lương (100%) */
  stepSalary: number
  /** Mức bậc 1 của nhóm */
  firstStepSalary: number
  /** Lương chức danh của vị trí */
  titleSalary: number
  /** Phụ cấp lương theo hợp đồng (02.4 Điều 5) */
  allowance: number
  /** Ngày công tính lương; nhân sự cố định theo payDays(), lao động công trình = ngày có hưởng lương */
  payDays: number
  /** Ngày làm việc thực tế (tiền ăn giữa ca) */
  workedDays: number
  farSiteDays: number
  /** Ngày ngừng việc do thiên tai, mưa bão (Điều 99 khoản 3 BLLĐ) */
  stoppedDays: number
  /** Ngày không làm việc, không hưởng lương (để xét đóng bảo hiểm) */
  unpaidDays: number
  kpiScore: number | null
  disciplined: boolean
  overtime: OvertimeItem[]
  phoneAllowance: number
  fuelAllowance: number
  farSiteEligible: boolean
  otherBonus: number
  otherDeduction: number
  dependents: number
  insuranceEligible: boolean
  longTermTax: boolean
  taxCommitment: boolean
}

export type LineResult = LineInput & {
  personalTitleSalary: number
  k: number
  personalCoef: number
  basePay: number
  bonusBefore: number
  bonus: number
  weight: number
  excessBonus: number
  stopPay: number
  overtimeHours: number
  overtimePay: number
  overtimeExempt: number
  meal: number
  phone: number
  fuel: number
  farSiteFuel: number
  gross: number
  insuranceBase: number
  empBhxh: number
  empBhyt: number
  empBhtn: number
  empInsurance: number
  taxable: number
  assessable: number
  tax: number
  net: number
  coBhxh: number
  coBhyt: number
  coBhtn: number
  kpcd: number
  totalCost: number
}

export type PayrollTotals = {
  kpi: number
  zone: 1 | 2 | 3
  fundAccrued: number
  fundAvailable: number
  baseTotal: number
  bonusBeforeTotal: number
  fundCoef: number
  excessFund: number
  weightTotal: number
  fundRemaining: number
}

/**
 * Tính bảng lương tháng (02.4 Điều 7; 02.8 "Bang luong thang"):
 * - Lương theo công = (Lương HĐLĐ + phụ cấp lương) x Ngày công / 26.
 * - Thưởng năng suất (chỉ nhân sự cố định): vùng 2: (Lương chức danh cá nhân - Lương HĐLĐ - phụ cấp) x KPI Công ty x hệ số cá nhân;
 *   vùng 3: (Lương chức danh cá nhân x K - Lương HĐLĐ - phụ cấp) x hệ số cá nhân; nhân Ngày công / 26; thử việc tính 85%.
 *   Lương HĐLĐ ở đây là mức của bậc (100%).
 * - Hệ số giới hạn quỹ = MIN(1; (Quỹ được chi - tổng lương theo công của nhân sự cố định) / tổng thưởng năng suất), không âm.
 * - Thưởng vượt chuẩn (vùng 3 và hệ số giới hạn quỹ = 1): Quỹ được chi - tổng lương theo công và thưởng năng suất, chia theo
 *   Lương chức danh cá nhân x K x hệ số cá nhân x Ngày công / 26.
 */
export function computePayroll(lines: LineInput[], company: { kpi: number; netRevenue: number }, p: PayrollPolicy): { lines: LineResult[]; totals: PayrollTotals } {
  const zone = salaryZone(company.kpi, p)
  const fund = wageFund(company.netRevenue, p)
  const ratio = (l: LineInput) => l.payDays / p.standardDays
  // Khoản hỗ trợ khoán theo tháng tính theo ngày công, không vượt mức tháng
  const allowanceRatio = (l: LineInput) => Math.min(1, ratio(l))
  const probationFactor = (l: LineInput) => (l.probation ? p.probationBonusPct / 100 : 1)

  const pre = lines.map((l) => {
    const personalTitleSalary = l.titleSalary + (l.stepSalary - l.firstStepSalary)
    const k = l.board ? p.kBoard : p.kOther
    const coef = l.kind === 'CD' ? personalCoef(l.kpiScore, l.disciplined, p) : 0
    const basePay = roundVnd((l.contractSalary + l.allowance) * ratio(l))
    let bonusBefore = 0
    if (l.kind === 'CD' && zone === 2) bonusBefore = Math.max(0, personalTitleSalary - l.stepSalary - l.allowance) * (company.kpi / 100)
    if (l.kind === 'CD' && zone === 3) bonusBefore = Math.max(0, personalTitleSalary * k - l.stepSalary - l.allowance)
    bonusBefore = roundVnd(bonusBefore * coef * ratio(l) * probationFactor(l))
    // Trọng số chia thưởng vượt chuẩn theo 02.8 cột W (không giảm cho thử việc)
    const weight = l.kind === 'CD' && zone === 3 ? roundVnd(personalTitleSalary * k * coef * ratio(l)) : 0
    return { l, personalTitleSalary, k, coef, basePay, bonusBefore, weight }
  })

  const baseTotal = pre.filter((x) => x.l.kind === 'CD').reduce((s, x) => s + x.basePay, 0)
  const bonusBeforeTotal = pre.reduce((s, x) => s + x.bonusBefore, 0)
  const fundCoef = bonusBeforeTotal === 0 ? 1 : Math.max(0, Math.min(1, (fund.available - baseTotal) / bonusBeforeTotal))
  const withBonus = pre.map((x) => ({ ...x, bonus: roundVnd(x.bonusBefore * fundCoef) }))
  const bonusTotal = withBonus.reduce((s, x) => s + x.bonus, 0)
  const excessFund = zone === 3 && fundCoef === 1 ? Math.max(0, fund.available - baseTotal - bonusTotal) : 0
  const weightTotal = withBonus.reduce((s, x) => s + x.weight, 0)

  const results: LineResult[] = withBonus.map((x) => {
    const l = x.l
    const excessBonus = weightTotal > 0 ? roundVnd((excessFund * x.weight) / weightTotal) : 0
    // Ngừng việc do thiên tai, mưa bão: tạm trả bằng mức lương tối thiểu theo ngày (Điều 99 khoản 3 BLLĐ)
    const stopPay = roundVnd((p.minWage / p.standardDays) * l.stoppedDays)
    const hourly = (l.contractSalary + l.allowance) / p.standardDays / 8
    const overtimeHours = l.overtime.reduce((s, o) => s + o.hours, 0)
    const overtimePay = roundVnd(l.overtime.reduce((s, o) => s + (hourly * o.hours * o.ratePct) / 100, 0))
    // Phần trả cao hơn tiền lương giờ bình thường không tính thu nhập chịu thuế
    const overtimeExempt = Math.max(0, overtimePay - roundVnd(hourly * overtimeHours))
    const meal = roundVnd(p.mealPerDay * l.workedDays)
    const phone = roundVnd(l.phoneAllowance * allowanceRatio(l))
    const fuel = roundVnd(l.fuelAllowance * allowanceRatio(l))
    const farSiteFuel = l.farSiteEligible ? roundVnd(p.farSiteFuelPerDay * l.farSiteDays) : 0
    const gross = x.basePay + x.bonus + excessBonus + stopPay + overtimePay + meal + phone + fuel + farSiteFuel + l.otherBonus
    const ins = insurance(l.contractSalary + l.allowance, l.insuranceEligible, l.unpaidDays, p)
    // Tiền ăn giữa ca bằng tiền: phần vượt mức hướng dẫn tính thu nhập chịu thuế (02.4 Điều 6)
    const taxable = Math.max(0, gross - Math.min(meal, p.mealTaxFreeMonth) - phone - fuel - farSiteFuel - overtimeExempt)
    const t = payrollTax({ taxable, empInsurance: ins.empTotal, dependents: l.dependents, longTerm: l.longTermTax, commitment: l.taxCommitment }, p)
    const net = gross - ins.empTotal - t.tax - l.otherDeduction
    return {
      ...l,
      personalTitleSalary: x.personalTitleSalary,
      k: x.k,
      personalCoef: x.coef,
      basePay: x.basePay,
      bonusBefore: x.bonusBefore,
      bonus: x.bonus,
      weight: x.weight,
      excessBonus,
      stopPay,
      overtimeHours,
      overtimePay,
      overtimeExempt,
      meal,
      phone,
      fuel,
      farSiteFuel,
      gross,
      insuranceBase: ins.base,
      empBhxh: ins.emp.bhxh,
      empBhyt: ins.emp.bhyt,
      empBhtn: ins.emp.bhtn,
      empInsurance: ins.empTotal,
      taxable,
      assessable: t.assessable,
      tax: t.tax,
      net,
      coBhxh: ins.co.bhxh,
      coBhyt: ins.co.bhyt,
      coBhtn: ins.co.bhtn,
      kpcd: ins.co.kpcd,
      totalCost: gross + ins.coTotal,
    }
  })
  const excessPaid = results.reduce((s, r) => s + r.excessBonus, 0)
  return {
    lines: results,
    totals: {
      kpi: company.kpi,
      zone,
      fundAccrued: fund.accrued,
      fundAvailable: fund.available,
      baseTotal,
      bonusBeforeTotal,
      fundCoef,
      excessFund,
      weightTotal,
      fundRemaining: Math.max(0, fund.available - baseTotal - bonusTotal - excessPaid),
    },
  }
}

/** Khấu trừ khác (bồi thường thiệt hại) không quá 30% tiền lương thực trả sau bảo hiểm, thuế (02.4 Điều 7.10; Điều 102 BLLĐ) */
export function maxCompensationDeduction(gross: number, empInsurance: number, tax: number): number {
  return roundVnd(Math.max(0, gross - empInsurance - tax) * 0.3)
}

/** Nhóm tham số trên màn hình Tham số tính lương */
export const PAYROLL_POLICY_GROUPS = {
  luong: 'Lương tối thiểu, ngày công',
  quy: 'Quỹ lương (02.4 Điều 3c)',
  kpi: 'KPI Công ty, vùng lương, hệ số (02.4 Điều 7; 02.5 Điều 4, 5)',
  phucap: 'Tiền ăn giữa ca, hỗ trợ (02.4 Điều 6)',
  bh: 'Bảo hiểm bắt buộc, KPCĐ (%, 02.4 Điều 10)',
  thue: 'Thuế TNCN (đồng/tháng, %)',
  congnhat: 'Công nhật, khoán (02.4 Điều 7.9, 7a)',
} as const

/** Tham số tính lương Giám đốc được sửa: nhóm, nhãn, phạm vi hợp lệ; money: làm tròn đồng */
export const PAYROLL_POLICY_FIELDS = {
  minWage: { group: 'luong', min: 1, label: 'Lương tối thiểu vùng', money: true },
  standardDays: { group: 'luong', min: 1, max: 31, label: 'Ngày công chuẩn', int: true },
  fundRatePct: { group: 'quy', min: 0, max: 100, label: 'Tỷ lệ trích quỹ lương' },
  fundSpendPct: { group: 'quy', min: 0, max: 100, label: 'Tỷ lệ quỹ lương được chi' },
  kpiZone2Pct: { group: 'kpi', min: 0, max: 200, label: 'Ngưỡng vùng 2' },
  kpiZone3Pct: { group: 'kpi', min: 0, max: 200, label: 'Ngưỡng vùng 3' },
  kpiCapPct: { group: 'kpi', min: 0, max: 200, label: 'Tỷ lệ tối đa mỗi chỉ tiêu' },
  kpiRevenueWeightPct: { group: 'kpi', min: 0, max: 100, label: 'Trọng số doanh thu' },
  kpiProfitWeightPct: { group: 'kpi', min: 0, max: 100, label: 'Trọng số lợi nhuận gộp' },
  kBoard: { group: 'kpi', min: 0, max: 5, label: 'Hệ số K Ban Giám đốc' },
  kOther: { group: 'kpi', min: 0, max: 5, label: 'Hệ số K khác' },
  personalFullScore: { group: 'kpi', min: 0, max: 120, label: 'Điểm hưởng hệ số 1,0' },
  personalMidScore: { group: 'kpi', min: 0, max: 120, label: 'Điểm hưởng hệ số trung gian' },
  personalMidCoef: { group: 'kpi', min: 0, max: 1, label: 'Hệ số trung gian' },
  disciplineMaxCoef: { group: 'kpi', min: 0, max: 1, label: 'Hệ số tối đa khi bị kỷ luật' },
  probationBonusPct: { group: 'kpi', min: 85, max: 100, label: 'Thưởng năng suất khi thử việc' },
  mealPerDay: { group: 'phucap', min: 0, label: 'Tiền ăn giữa ca mỗi ngày', money: true },
  mealTaxFreeMonth: { group: 'phucap', min: 0, label: 'Tiền ăn giữa ca không chịu thuế mỗi tháng', money: true },
  farSiteFuelPerDay: { group: 'phucap', min: 0, label: 'Xăng xe công trình ngoài 10 km mỗi ngày', money: true },
  empBhxhPct: { group: 'bh', min: 0, max: 100, label: 'BHXH người lao động' },
  empBhytPct: { group: 'bh', min: 0, max: 100, label: 'BHYT người lao động' },
  empBhtnPct: { group: 'bh', min: 0, max: 100, label: 'BHTN người lao động' },
  coBhxhPct: { group: 'bh', min: 0, max: 100, label: 'BHXH Công ty' },
  coBhytPct: { group: 'bh', min: 0, max: 100, label: 'BHYT Công ty' },
  coBhtnPct: { group: 'bh', min: 0, max: 100, label: 'BHTN Công ty' },
  kpcdPct: { group: 'bh', min: 0, max: 100, label: 'Kinh phí công đoàn' },
  insuranceMinAbsentDays: { group: 'bh', min: 1, max: 31, label: 'Số ngày nghỉ không lương thì không đóng bảo hiểm', int: true },
  selfDeduction: { group: 'thue', min: 0, label: 'Giảm trừ bản thân', money: true },
  dependentDeduction: { group: 'thue', min: 0, label: 'Giảm trừ người phụ thuộc', money: true },
  shortTermTaxPct: { group: 'thue', min: 0, max: 100, label: 'Tỷ lệ khấu trừ hợp đồng dưới 03 tháng' },
  shortTermTaxThreshold: { group: 'thue', min: 0, label: 'Ngưỡng khấu trừ hợp đồng dưới 03 tháng', money: true },
  minHourlyWage: { group: 'congnhat', min: 1, label: 'Lương tối thiểu giờ vùng', money: true },
  casualPayPeriodDays: { group: 'congnhat', min: 1, max: 31, label: 'Kỳ trả công nhật tối đa (ngày)', int: true },
  cashPayLimit: { group: 'congnhat', min: 0, label: 'Khoản chi từ mức này phải chuyển khoản (NĐ 320/2025 Điều 9)', money: true },
} as const
