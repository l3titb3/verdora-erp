import { roundVnd } from './money'

/**
 * Dự toán - quyết toán công trình. Cách tính theo Quy chế phân bổ lợi nhuận 05.1 (Điều 3, Điều 5) và sheet "Cong trinh"
 * của mô hình 05.3 (cột E - W); hạn mức chi theo QT-KT-01 mục 4 và Quy chế tài chính 01.3 Điều 8, Điều 11.3.
 */

/**
 * Ngưỡng của quy trình công trình, lấy từ Thiết lập > Thông tin công ty (CompanySetting), không viết cứng trong mã.
 * Mức ban đầu (giá trị mặc định của CSDL) theo văn bản dẫn chiếu:
 * - offBudgetApprovalLimit 2.000.000 đ: Chỉ huy công trình không mua ngoài dự toán quá mức này/lần khi chưa có phê duyệt của Giám đốc (QT-KT-01 mục 4)
 * - offBudgetChairReport 10.000.000 đ: chi ngoài dự toán từ mức này/lần có tờ trình, báo cáo CT HĐTV (01.3 Điều 8)
 * - overrunReportPct 5%: tổng chi vượt dự toán từ mức này báo cáo Giám đốc bằng văn bản (QT-KT-01 mục 4; 05.1 Điều 7.3)
 * - warrantyReservePct 3%: dự phòng bảo hành cây trên doanh thu có cam kết bảo hành (01.3 Điều 11.3)
 * - settlementDays 10: lập Bảng quyết toán trong số ngày này sau nghiệm thu (05.1 Điều 4.3; QT-KT-01 bước 8)
 * - minSurvivalRate 95%, warrantyCheckDays 15: tỷ lệ cây sống tối thiểu, kiểm tra bảo hành định kỳ (QT-KT-01 bước 9)
 */
export type ProjectLimits = {
  offBudgetApprovalLimit: number
  offBudgetChairReport: number
  overrunReportPct: number
  warrantyReservePct: number
  settlementDays: number
  minSurvivalRate: number
  warrantyCheckDays: number
}

export const COST_CATEGORIES = ['VAT_TU', 'NHAN_CONG', 'MAY_VC', 'KHAC'] as const
export type CostCategory = (typeof COST_CATEGORIES)[number]
export const COST_CATEGORY_LABEL: Record<CostCategory, string> = {
  VAT_TU: 'Cây, chậu, vật tư',
  NHAN_CONG: 'Nhân công trực tiếp',
  MAY_VC: 'Thuê máy, vận chuyển',
  KHAC: 'Chi phí trực tiếp khác',
}

/** Nhóm dòng báo giá (BM-KD-14) tương ứng khoản mục chi phí trực tiếp khi lập dự toán từ giá vốn báo giá */
export const QUOTE_GROUP_TO_CATEGORY: Record<string, CostCategory> = { A: 'VAT_TU', B: 'NHAN_CONG', C: 'MAY_VC', D: 'KHAC' }

export type CostSet = Record<CostCategory, number>

export const emptyCosts = (): CostSet => ({ VAT_TU: 0, NHAN_CONG: 0, MAY_VC: 0, KHAC: 0 })

export function sumCosts(c: CostSet): number {
  return c.VAT_TU + c.NHAN_CONG + c.MAY_VC + c.KHAC
}

export type ProfitInput = {
  /** Doanh thu thuần, chưa VAT (cột E) */
  revenue: number
  /** Chi phí trực tiếp theo khoản mục (cột F, G, H, J) */
  costs: CostSet
  /** Có trích dự phòng bảo hành (cột I) */
  warrantyReserve: boolean
  /** Tỷ lệ dự phòng bảo hành (% doanh thu), Thiết lập; 01.3 Điều 11.3: 3% */
  warrantyReservePct: number
  /** Chi phí môi giới, phát triển khách hàng của hợp đồng (cột M) */
  brokerFee: number
  /** Chi phí chung tạm tính (% doanh thu), năm 2027: 14% */
  overheadRate: number
  /** Biên LNĐG sàn của mảng (%), null = không quy định */
  contributionFloor: number | null
  /** Tiền đã thu, chưa VAT (cột U) */
  collected: number
}

export type ProfitResult = {
  reserve: number
  directCost: number
  gross: number
  overhead: number
  contribution: number
  /** Biên LNĐG (%) */
  margin: number
  meetsFloor: boolean
  /** Tỷ lệ đã thu (0 - 1) */
  collectedRatio: number
  /** LNĐG đã thu, tính điểm đóng góp (cột W): chỉ khi đạt sàn */
  contributionCollected: number
}

/** Lợi nhuận đóng góp của công trình theo 05.1 Điều 3, 5 (cột I, N - W sheet "Cong trinh" 05.3) */
export function projectProfit(i: ProfitInput): ProfitResult {
  const reserve = i.warrantyReserve ? roundVnd((i.revenue * i.warrantyReservePct) / 100) : 0
  const directCost = sumCosts(i.costs) + reserve + i.brokerFee
  const gross = i.revenue - directCost
  const overhead = roundVnd((i.revenue * i.overheadRate) / 100)
  const contribution = gross - overhead
  const margin = i.revenue > 0 ? (contribution / i.revenue) * 100 : 0
  // So sánh bằng số tiền để tránh sai số làm tròn: LNĐG x 100 >= biên sàn x doanh thu
  const meetsFloor = i.revenue > 0 && contribution > 0 && contribution * 100 >= (i.contributionFloor ?? 0) * i.revenue
  const collectedRatio = i.revenue > 0 ? Math.min(1, i.collected / i.revenue) : 0
  return { reserve, directCost, gross, overhead, contribution, margin, meetsFloor, collectedRatio, contributionCollected: meetsFloor ? roundVnd(contribution * collectedRatio) : 0 }
}

/**
 * Tỷ lệ chi phí chung, dự phòng bảo hành áp dụng cho một công trình: đã chốt quyết toán thì dùng tỷ lệ ghi lúc chốt,
 * chưa chốt thì dùng tỷ lệ hiện hành tại Thiết lập.
 */
export function projectRates(
  budget: { settledAt: Date | null; settledOverheadRate: number | null; settledWarrantyPct: number | null } | null,
  company: { overheadRate: number; warrantyReservePct: number },
): { overheadRate: number; warrantyReservePct: number } {
  if (budget?.settledAt) {
    return { overheadRate: budget.settledOverheadRate ?? company.overheadRate, warrantyReservePct: budget.settledWarrantyPct ?? company.warrantyReservePct }
  }
  return { overheadRate: company.overheadRate, warrantyReservePct: company.warrantyReservePct }
}

/** Tiền đã thu chưa VAT: quy đổi số tiền thu (gồm VAT) theo tỷ lệ giá trị chưa VAT / tổng giá trị hợp đồng */
export function collectedExVat(paidInclVat: number, contract: { value: number; total: number }): number {
  return contract.total > 0 ? roundVnd((paidInclVat * contract.value) / contract.total) : 0
}

/** Khoản mua ngoài dự toán quá ngưỡng/lần (QT-KT-01 mục 4: 2.000.000 đồng) phải chờ Giám đốc duyệt */
export function costNeedsApproval(c: { inBudget: boolean; amount: number }, lim: Pick<ProjectLimits, 'offBudgetApprovalLimit'>): boolean {
  return !c.inBudget && c.amount > lim.offBudgetApprovalLimit
}

/** Chi ngoài dự toán từ ngưỡng/lần (01.3 Điều 8: 10 triệu đồng): báo cáo CT HĐTV, có tờ trình */
export function costNeedsChairReport(c: { inBudget: boolean; amount: number }, lim: Pick<ProjectLimits, 'offBudgetChairReport'>): boolean {
  return !c.inBudget && c.amount >= lim.offBudgetChairReport
}

/** Phần trăm vượt dự toán của tổng chi trực tiếp (không gồm dự phòng bảo hành, chi phí môi giới); null khi dự toán bằng 0 */
export function overrunPercent(budget: number, actual: number): number | null {
  if (budget <= 0) return null
  return ((actual - budget) / budget) * 100
}

export function mustReportOverrun(budget: number, actual: number, lim: Pick<ProjectLimits, 'overrunReportPct'>): boolean {
  const p = overrunPercent(budget, actual)
  return p !== null && p >= lim.overrunReportPct
}
