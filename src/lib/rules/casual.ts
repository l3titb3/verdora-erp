/**
 * Công nhật, khoán việc với người không thuộc biên chế (02.4 Điều 7, 7a; 02.6 Mẫu HĐ-NS-01A, HĐ-NS-03).
 * - Công nhật: hợp đồng lao động dưới 01 tháng, Công ty chấm công, trả theo ngày công. Không thuộc đối tượng BHXH, BHYT, BHTN
 *   bắt buộc: Công ty trả thêm cùng kỳ lương khoản tiền tương đương mức Công ty đóng (khoản 3 Điều 168 BLLĐ; 02.4 Điều 7a.4).
 *   Từ đủ 01 tháng phải lập hồ sơ nhân viên, hợp đồng lao động và đóng bảo hiểm (Luật BHXH 2024 Điều 2).
 * - Khoán việc: hợp đồng dịch vụ, nghiệm thu khối lượng, Công ty không chấm công, không điều hành (Điều 13 BLLĐ).
 * - Thuế TNCN: không ký hợp đồng lao động hoặc hợp đồng dưới 03 tháng khấu trừ 10% khoản chi từ 5.000.000 đồng/lần,
 *   trừ người có cam kết theo mẫu của cơ quan thuế (Nghị định 253/2026/NĐ-CP Điều 50 khoản 2; 02.4 Điều 7a.5).
 * Tỷ lệ, ngưỡng lấy từ tham số tiền lương (PayrollPolicy).
 */
import { addDays } from './dates'
import { addMonths } from './labor'
import { roundVnd } from './money'

export const CASUAL_KINDS = ['CONG_NHAT', 'KHOAN'] as const
export type CasualKind = (typeof CASUAL_KINDS)[number]
export const CASUAL_KIND_LABEL: Record<CasualKind, string> = {
  CONG_NHAT: 'Công nhật (hợp đồng lao động dưới 01 tháng)',
  KHOAN: 'Khoán việc (hợp đồng dịch vụ)',
}

export const PAY_METHODS = ['CHUYEN_KHOAN', 'TIEN_MAT'] as const
export type PayMethod = (typeof PAY_METHODS)[number]
export const PAY_METHOD_LABEL: Record<PayMethod, string> = { CHUYEN_KHOAN: 'Chuyển khoản', TIEN_MAT: 'Tiền mặt' }

export type CasualPolicy = {
  minHourlyWage: number
  coBhxhPct: number
  coBhytPct: number
  coBhtnPct: number
  shortTermTaxPct: number
  shortTermTaxThreshold: number
  cashPayLimit: number
  /** Kỳ trả công nhật tối đa (ngày), 02.4 Điều 7a.3 */
  casualPayPeriodDays: number
}

export type CasualInput = {
  kind: CasualKind
  days?: number | null
  dayRate?: number | null
  quantity?: number | null
  unitPrice?: number | null
  /** Người nhận đã nộp cam kết theo mẫu của cơ quan thuế cho năm chi trả */
  commitment: boolean
}

/** Tỷ lệ khoản trả thêm thay bảo hiểm = tổng tỷ lệ Công ty đóng BHXH, BHYT, BHTN */
export function insuranceEquivalentPct(p: CasualPolicy): number {
  return p.coBhxhPct + p.coBhytPct + p.coBhtnPct
}

/** Đơn giá ngày công tối thiểu = lương tối thiểu giờ x 8 giờ (02.4 Điều 7.9, 7a.2) */
export function minDayRate(p: CasualPolicy): number {
  return roundVnd(p.minHourlyWage * 8)
}

/** Số tiền của một lần chi trả */
export function casualAmounts(i: CasualInput, p: CasualPolicy) {
  const gross = i.kind === 'CONG_NHAT' ? roundVnd((i.days ?? 0) * (i.dayRate ?? 0)) : roundVnd((i.quantity ?? 0) * (i.unitPrice ?? 0))
  const insurance = i.kind === 'CONG_NHAT' ? roundVnd((gross * insuranceEquivalentPct(p)) / 100) : 0
  // Khoản trả thêm thay bảo hiểm trả cùng tiền lương nên tính vào thu nhập của lần chi trả
  const taxable = gross + insurance
  const withhold = !i.commitment && taxable >= p.shortTermTaxThreshold
  const pit = withhold ? roundVnd((taxable * p.shortTermTaxPct) / 100) : 0
  return { gross, insurance, taxable, pit, net: taxable - pit, companyCost: gross + insurance }
}

/** Ngày cuối cùng của thời hạn dưới 01 tháng tính từ ngày bắt đầu (từ ngày này trở đi là đủ 01 tháng) */
export function oneMonthEnd(from: Date): Date {
  return addDays(addMonths(from, 1), -1)
}

/** Thời gian làm việc liên tục đã đủ 01 tháng */
export function reachesOneMonth(from: Date, to: Date): boolean {
  return to >= oneMonthEnd(from)
}

/**
 * Gộp các kỳ công nhật liền nhau hoặc chồng nhau (cách nhau không quá 01 ngày) của cùng một người để phát hiện
 * việc chia nhỏ hợp đồng dưới 01 tháng. Trả về kỳ liên tục dài nhất chứa kỳ đang xét.
 */
export function continuousSpan(current: { from: Date; to: Date }, others: Array<{ from: Date; to: Date }>): { from: Date; to: Date } {
  let span = { from: current.from, to: current.to }
  const rest = [...others]
  let changed = true
  while (changed) {
    changed = false
    for (let k = rest.length - 1; k >= 0; k--) {
      const o = rest[k]
      if (o.from <= addDays(span.to, 1) && o.to >= addDays(span.from, -1)) {
        span = { from: o.from < span.from ? o.from : span.from, to: o.to > span.to ? o.to : span.to }
        rest.splice(k, 1)
        changed = true
      }
    }
  }
  return span
}

/** Kiểm tra trước khi lưu: lỗi chặn; cảnh báo hiển thị cho người duyệt */
export function checkCasual(
  i: CasualInput & { from: Date; to: Date; others: Array<{ from: Date; to: Date }> },
  p: CasualPolicy,
): { errors: string[]; warnings: string[] } {
  const errors: string[] = []
  const warnings: string[] = []
  if (i.to < i.from) errors.push('Ngày kết thúc trước ngày bắt đầu')
  if (i.kind === 'CONG_NHAT') {
    const calendar = Math.round((i.to.getTime() - i.from.getTime()) / 86400000) + 1
    if (calendar > p.casualPayPeriodDays) errors.push(`Kỳ trả công nhật không quá ${p.casualPayPeriodDays} ngày một lần (02.4 Điều 7a.3); tách thành nhiều kỳ`)
    if (!i.days || i.days <= 0) errors.push('Nhập số ngày công')
    else if (i.days > calendar) errors.push(`Số ngày công lớn hơn số ngày của kỳ (${calendar} ngày)`)
    if (!i.dayRate || i.dayRate <= 0) errors.push('Nhập đơn giá ngày công')
    else if (i.dayRate < minDayRate(p)) errors.push(`Đơn giá ngày công thấp hơn lương tối thiểu giờ x 8 giờ (${minDayRate(p).toLocaleString('vi-VN')} đồng)`)
    if (reachesOneMonth(i.from, i.to)) {
      errors.push('Làm việc từ đủ 01 tháng: lập hồ sơ nhân viên, hợp đồng lao động và đóng BHXH, BHYT, BHTN (mục Nhân sự)')
    } else {
      const span = continuousSpan({ from: i.from, to: i.to }, i.others)
      if (reachesOneMonth(span.from, span.to)) {
        warnings.push('Các kỳ công nhật liền nhau của người này đã đủ 01 tháng: xem xét ký hợp đồng lao động và đóng bảo hiểm thay vì chia nhỏ hợp đồng')
      }
    }
  } else {
    if (!i.quantity || i.quantity <= 0) errors.push('Nhập khối lượng nghiệm thu')
    if (!i.unitPrice || i.unitPrice <= 0) errors.push('Nhập đơn giá khoán')
    warnings.push('Khoán việc: chỉ thanh toán theo khối lượng nghiệm thu; Công ty không chấm công, không điều hành trực tiếp (có chấm công, điều hành là quan hệ lao động, Điều 13 BLLĐ)')
  }
  return { errors, warnings }
}

/** Cảnh báo khi trả bằng tiền mặt (02.4 Điều 7a.3, 11.1: trả bằng chuyển khoản) */
export function cashWarning(method: PayMethod): string | null {
  return method === 'TIEN_MAT' ? 'Quy chế 02.4 (Điều 7a.3, 11.1) quy định trả bằng chuyển khoản; ghi rõ lý do trả tiền mặt' : null
}

/** Chi bằng tiền mặt từ ngưỡng không được tính vào chi phí được trừ thuế TNDN (Nghị định 320/2025/NĐ-CP Điều 9) */
export function cashNotAllowed(method: PayMethod, net: number, p: CasualPolicy): boolean {
  return method === 'TIEN_MAT' && net >= p.cashPayLimit
}
