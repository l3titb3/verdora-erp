import { roundVnd } from './money'

/**
 * Phân bổ lợi nhuận theo Quy chế 05.1 (Nghị quyết 01/2026/NQ-HĐTV) và mô hình 05.3 "Mô hình phân bổ lợi nhuận":
 * thưởng đội thi công theo công trình (Lớp A, Điều 6), điểm đóng góp của Ban Giám đốc (Điều 7),
 * Quỹ hiệu quả quý (Lớp B, Điều 9 - 9c). Công thức khớp sheet "Cong trinh", "Quy", "Chia quy BGD" của 05.3.
 */

/**
 * Tham số lấy từ bảng ProfitSharePolicy (Giám đốc sửa tại Quỹ hiệu quả quý > Tham số), không viết cứng.
 * Mức ban đầu theo 05.1 và sheet "Tham so" của 05.3.
 */
export type ProfitSharePolicy = {
  /** Tỷ lệ vai trò Kinh doanh, Kỹ thuật, Điều hành (%): 40 - 40 - 20 (Điều 7.1) */
  roleSalesPct: number
  roleTechPct: number
  roleOpsPct: number
  /** Giảm điểm vai trò chịu trách nhiệm khi vượt dự toán, khiếu nại có căn cứ (%): 50 (Điều 7.3) */
  pointPenaltyPct: number
  /** Thưởng đội: % LNĐG công trình, % tiền công của đội, áp dụng mức thấp hơn: 5 và 10 (Điều 6.1) */
  teamBonusProfitPct: number
  teamBonusLaborPct: number
  /** Chi thưởng đội trong số ngày kể từ khi nghiệm thu và thu được tiền: 10 (Điều 6.4) */
  teamBonusPayDays: number
  /** Quỹ hiệu quả quý = Lợi nhuận trước thưởng của quý x tỷ lệ: 15% (Điều 9a.2) */
  quarterFundPct: number
  /** Tầng Ban Giám đốc khi có nhân sự cố định: 60% (Điều 9b.2) */
  boardTierPct: number
  /** Chi ngay 70%, giữ lại phần còn lại đến quyết toán năm (Điều 9c) */
  fundPayNowPct: number
  /** Chi trong số ngày kể từ ngày HĐTV phê duyệt: 15 (Điều 9c.1) */
  fundPayDays: number
  /** Người có KPI quý dưới mức này không được chia tầng nhân viên: 70 (Điều 9b.2) */
  staffMinKpi: number
}

export const POINT_ROLES = ['KD', 'KT', 'DH'] as const
export type PointRole = (typeof POINT_ROLES)[number]
export const POINT_ROLE_LABEL: Record<PointRole, string> = { KD: 'Kinh doanh', KT: 'Kỹ thuật', DH: 'Điều hành' }

export function roleRate(role: PointRole, p: ProfitSharePolicy): number {
  return role === 'KD' ? p.roleSalesPct : role === 'KT' ? p.roleTechPct : p.roleOpsPct
}

export type ContractPointsInput = {
  /** LNĐG đã thu tính điểm (cột W 05.3): 0 khi không đạt biên sàn */
  contributionCollected: number
  holders: Record<PointRole, string | null>
  /** Người phụ trách Kinh doanh đã hưởng chi phí phát triển khách hàng của hợp đồng (Điều 7.2) */
  salesExcluded: boolean
  /** Vai trò chịu trách nhiệm khi vượt dự toán từ 5% hoặc có khiếu nại chất lượng có căn cứ (Điều 7.3) */
  penaltyRole: PointRole | null
}

/** Điểm từng vai trò của một hợp đồng (chưa làm tròn; làm tròn khi cộng theo người như SUMPRODUCT của 05.3) */
export function contractPoints(c: ContractPointsInput, p: ProfitSharePolicy): Array<{ role: PointRole; userId: string; points: number }> {
  const out: Array<{ role: PointRole; userId: string; points: number }> = []
  if (c.contributionCollected <= 0) return out
  for (const role of POINT_ROLES) {
    const userId = c.holders[role]
    if (!userId) continue
    if (role === 'KD' && c.salesExcluded) continue
    const penalty = c.penaltyRole === role ? p.pointPenaltyPct / 100 : 0
    out.push({ role, userId, points: (c.contributionCollected * roleRate(role, p) * (1 - penalty)) / 100 })
  }
  return out
}

export type MemberPoints = { userId: string; KD: number; KT: number; DH: number; total: number }

/** Cộng điểm theo người, làm tròn từng vai trò (sheet "Chia quy BGD" cột B - E) */
export function sumPoints(rows: Array<{ role: PointRole; userId: string; points: number }>): MemberPoints[] {
  const raw = new Map<string, Record<PointRole, number>>()
  for (const r of rows) {
    const m = raw.get(r.userId) ?? { KD: 0, KT: 0, DH: 0 }
    m[r.role] += r.points
    raw.set(r.userId, m)
  }
  return [...raw].map(([userId, m]) => {
    const KD = roundVnd(m.KD)
    const KT = roundVnd(m.KT)
    const DH = roundVnd(m.DH)
    return { userId, KD, KT, DH, total: KD + KT + DH }
  })
}

/** Chia một khoản theo trọng số: phần mỗi người = ROUND(khoản x trọng số / tổng trọng số) (cột G "Chia quy BGD") */
export function shareByWeight(total: number, weights: number[]): number[] {
  const sum = weights.reduce((s, w) => s + w, 0)
  return weights.map((w) => (sum > 0 ? roundVnd((total * w) / sum) : 0))
}

/** Chi ngay, giữ lại của một phần được chia (Điều 9c; cột H, I "Chia quy BGD") */
export function splitPayment(amount: number, p: ProfitSharePolicy): { payNow: number; held: number } {
  const payNow = roundVnd((amount * p.fundPayNowPct) / 100)
  return { payNow, held: amount - payNow }
}

/** Điều kiện thưởng đội thi công, chăm sóc (Điều 6.2) */
export const TEAM_CONDITIONS = [
  { key: 'firstPass', label: 'Nghiệm thu đạt ngay lần đầu' },
  { key: 'onTime', label: 'Đúng tiến độ hợp đồng (trừ lý do khách quan có xác nhận)' },
  { key: 'noSafetyIncident', label: 'Không có sự cố mất an toàn lao động' },
  { key: 'noComplaint', label: 'Không có khiếu nại chất lượng có căn cứ' },
] as const
export type TeamConditionKey = (typeof TEAM_CONDITIONS)[number]['key']

/**
 * Thưởng đội thi công, chăm sóc (Lớp A, Điều 6.1; cột AD 05.3):
 * MIN(LNĐG x 5%, tiền công của đội x 10%) x tỷ lệ đã thu, khi đạt biên sàn và đủ 04 điều kiện.
 * Tổ đội giao khoán: thưởng ghi trong hợp đồng giao khoán, không chi theo lợi nhuận (Điều 6.4).
 */
export function teamBonus(
  i: { meetsFloor: boolean; conditions: Record<TeamConditionKey, boolean>; lumpSum: boolean; contribution: number; teamLabor: number; collectedRatio: number },
  p: ProfitSharePolicy,
): number {
  if (i.lumpSum || !i.meetsFloor || i.contribution <= 0) return 0
  if (!TEAM_CONDITIONS.every((c) => i.conditions[c.key])) return 0
  const base = Math.min((i.contribution * p.teamBonusProfitPct) / 100, (i.teamLabor * p.teamBonusLaborPct) / 100)
  return roundVnd(base * i.collectedRatio)
}

/** Hệ số tay nghề (Điều 6.3) */
export const SKILL_LEVELS = ['TO_TRUONG', 'THO_CHINH', 'THO_PHU'] as const
export type SkillLevel = (typeof SKILL_LEVELS)[number]
export const SKILL_COEF: Record<SkillLevel, number> = { TO_TRUONG: 1.3, THO_CHINH: 1.1, THO_PHU: 1.0 }
export const SKILL_LABEL: Record<SkillLevel, string> = { TO_TRUONG: 'Tổ trưởng (1,3)', THO_CHINH: 'Thợ chính (1,1)', THO_PHU: 'Thợ phụ (1,0)' }
/** Hệ số đánh giá do người phụ trách Kỹ thuật chấm: 0 - 1,2 (Điều 6.3) */
export const RATING_MIN = 0
export const RATING_MAX = 1.2

/** Chia thưởng trong đội theo điểm = Ngày công thực tế x Hệ số tay nghề x Hệ số đánh giá (Điều 6.3) */
export function teamSplit(amount: number, members: Array<{ days: number; skill: SkillLevel; rating: number }>) {
  const points = members.map((m) => m.days * SKILL_COEF[m.skill] * m.rating)
  const shares = shareByWeight(amount, points)
  return members.map((m, k) => ({ ...m, points: points[k], share: shares[k] }))
}

export type QuarterFundInput = {
  /** Lợi nhuận trước thưởng của quý = LN gộp - chi phí chung thực tế - thưởng đội thi công (Điều 9a.1) */
  profitBeforeBonus: number
  /** Lợi nhuận trước thưởng các quý trước trong năm và quỹ đã trích các quý đó (để tính lũy kế, cột E sheet "Quy") */
  priorProfit: number
  priorFunds: number
  cashFlowPositive: boolean
  cashReserveOk: boolean
  /** Tỷ lệ nợ quá hạn trên 30 ngày (%) và ngưỡng (Thiết lập: 15%) */
  overdueRatio: number
  overdueLimit: number
  hasStaff: boolean
}

/** Quỹ hiệu quả quý (Điều 9, 9a, 9b, 9c; sheet "Quy" 05.3) */
export function quarterFund(i: QuarterFundInput, p: ProfitSharePolicy) {
  const ytdProfit = i.priorProfit + i.profitBeforeBonus - i.priorFunds
  const checks = [
    { label: 'Lợi nhuận trước thưởng của quý dương', ok: i.profitBeforeBonus > 0 },
    { label: 'Lợi nhuận trước thuế lũy kế từ đầu năm (sau bù lỗ các quý trước) dương', ok: ytdProfit > 0 },
    { label: 'Dòng tiền thuần từ hoạt động kinh doanh của quý dương', ok: i.cashFlowPositive },
    { label: 'Số dư tiền sau khi chi quỹ đủ chi trả 02 tháng chi phí cố định', ok: i.cashReserveOk },
    { label: `Tỷ lệ nợ phải thu quá hạn trên 30 ngày không vượt ${i.overdueLimit}%`, ok: i.overdueRatio <= i.overdueLimit },
  ]
  const eligible = checks.every((c) => c.ok)
  const fund = eligible ? roundVnd((i.profitBeforeBonus * p.quarterFundPct) / 100) : 0
  const boardTier = i.hasStaff ? roundVnd((fund * p.boardTierPct) / 100) : fund
  return { ytdProfit, checks, eligible, fund, boardTier, staffTier: fund - boardTier, ...splitPayment(fund, p) }
}

/**
 * Trọng số tầng nhân viên (Điều 9b.2): Lương chức danh x (điểm KPI cá nhân bình quân quý / 100) x số tháng làm việc trong quý.
 * KPI quý dưới mức tối thiểu (70) không được chia.
 */
export function staffWeight(s: { titleSalary: number; kpiScores: number[]; months: number }, p: ProfitSharePolicy): { avgKpi: number | null; eligible: boolean; weight: number } {
  const avgKpi = s.kpiScores.length ? s.kpiScores.reduce((a, b) => a + b, 0) / s.kpiScores.length : null
  const eligible = avgKpi !== null && avgKpi >= p.staffMinKpi && s.months > 0
  return { avgKpi, eligible, weight: eligible ? (s.titleSalary * avgKpi! * s.months) / 100 : 0 }
}

/** Quý: "2027-Q1" */
export function quarterKey(year: number, quarter: number): string {
  return `${year}-Q${quarter}`
}

export function parseQuarter(key: string | undefined | null): { year: number; quarter: number } | null {
  const m = /^(\d{4})-Q([1-4])$/.exec(key ?? '')
  return m ? { year: Number(m[1]), quarter: Number(m[2]) } : null
}

export function quarterOfDate(d: Date): { year: number; quarter: number } {
  return { year: d.getUTCFullYear(), quarter: Math.floor(d.getUTCMonth() / 3) + 1 }
}

/** Khoảng ngày của quý [gte, lt) theo 00:00 UTC */
export function quarterRange(year: number, quarter: number): { gte: Date; lt: Date } {
  return { gte: new Date(Date.UTC(year, (quarter - 1) * 3, 1)), lt: new Date(Date.UTC(year, quarter * 3, 1)) }
}

/** Các tháng YYYY-MM của quý */
export function quarterMonths(year: number, quarter: number): string[] {
  return [1, 2, 3].map((k) => `${year}-${String((quarter - 1) * 3 + k).padStart(2, '0')}`)
}

/** Danh mục tham số để sửa tại màn hình Tham số (nhãn, giới hạn, căn cứ) */
export const PROFIT_SHARE_FIELDS: Record<keyof ProfitSharePolicy, { label: string; source: string; min: number; max: number; int?: boolean }> = {
  roleSalesPct: { label: 'Tỷ lệ vai trò Kinh doanh (%)', source: '05.1 Điều 7.1', min: 0, max: 100 },
  roleTechPct: { label: 'Tỷ lệ vai trò Kỹ thuật (%)', source: '05.1 Điều 7.1', min: 0, max: 100 },
  roleOpsPct: { label: 'Tỷ lệ vai trò Điều hành (%)', source: '05.1 Điều 7.1', min: 0, max: 100 },
  pointPenaltyPct: { label: 'Giảm điểm vai trò chịu trách nhiệm (%)', source: '05.1 Điều 7.3', min: 0, max: 100 },
  teamBonusProfitPct: { label: 'Thưởng đội: % LNĐG công trình', source: '05.1 Điều 6.1', min: 0, max: 100 },
  teamBonusLaborPct: { label: 'Thưởng đội: % tiền công của đội', source: '05.1 Điều 6.1', min: 0, max: 100 },
  teamBonusPayDays: { label: 'Chi thưởng đội trong (ngày)', source: '05.1 Điều 6.4', min: 1, max: 90, int: true },
  quarterFundPct: { label: 'Quỹ hiệu quả quý: % lợi nhuận trước thưởng', source: '05.1 Điều 9a.2', min: 0, max: 100 },
  boardTierPct: { label: 'Tầng Ban Giám đốc khi có nhân sự cố định (%)', source: '05.1 Điều 9b.2', min: 0, max: 100 },
  fundPayNowPct: { label: 'Chi ngay (%), còn lại giữ đến quyết toán năm', source: '05.1 Điều 9c', min: 0, max: 100 },
  fundPayDays: { label: 'Chi quỹ trong (ngày kể từ HĐTV phê duyệt)', source: '05.1 Điều 9c.1', min: 1, max: 90, int: true },
  staffMinKpi: { label: 'KPI quý tối thiểu để chia tầng nhân viên (điểm)', source: '05.1 Điều 9b.2', min: 0, max: 120 },
}
