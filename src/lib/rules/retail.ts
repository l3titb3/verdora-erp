import type { RetailClaimKind, RetailClaimResult, RetailWarrantyGroup } from '@prisma/client'
import { addDays, addWorkingDays, dateOnlyToInstant } from './dates'

/**
 * Bán lẻ, không đổi trả, bảo hành cây cho khách lẻ: Chính sách QC-KD-02 (hồ sơ 03.13, QĐ 12/2026/QĐ-VDR).
 * Thời hạn bảo hành (90/30 ngày) và ngưỡng đơn tổ chức (50 triệu) lấy từ Thiết lập > Thông tin công ty.
 */

/** Điều 5.2: khách báo lỗi giao hàng trong 48 giờ kể từ khi nhận hàng */
export const DELIVERY_CLAIM_HOURS = 48
/** Điều 5.2: hoàn tiền bằng chuyển khoản trong 07 ngày làm việc khi không có sản phẩm thay thế */
export const REFUND_WORKING_DAYS = 7
/** Điều 6.2: thay cây bảo hành trong 05 ngày làm việc kể từ ngày nhận thông báo */
export const REPLACE_WORKING_DAYS = 5
/** Điều 7.1: phản hồi khách trong 24 giờ làm việc */
export const RESPONSE_WORKING_HOURS = 24
/** Điều 7.2: kết luận kiểm tra bảo hành trong 03 ngày làm việc kể từ ngày nhận đủ thông tin */
export const CONCLUDE_WORKING_DAYS = 3
/** Điều 6.2: suy kiệt trên 50% tán lá được thay */
export const DECLINE_CANOPY_PERCENT = 50

export const WARRANTY_GROUP_LABEL: Record<RetailWarrantyGroup, string> = {
  CAY_LON: 'Cây bóng mát, cây cảnh lớn',
  CAY_NHO: 'Cây bụi, cây trang trí, cây để bàn, cây nội thất, thảm cỏ',
  HOA_THEO_MUA: 'Hoa, cây Tết, cây ra hoa theo mùa',
  CHAU_VAT_TU: 'Chậu, vật tư',
}

export const WARRANTY_GROUP_NOTE: Record<RetailWarrantyGroup, string> = {
  CAY_LON: 'Áp dụng khi Công ty trồng hoặc khách hàng trồng đúng hướng dẫn',
  CAY_NHO: '',
  HOA_THEO_MUA: 'Không bảo hành sống lâu dài; chỉ xử lý lỗi của Công ty khi giao',
  CHAU_VAT_TU: 'Theo bảo hành của nhà sản xuất',
}

export type RetailWarrantySettings = { retailWarrantyLargeDays: number; retailWarrantySmallDays: number }

/** Số ngày bảo hành theo nhóm (Điều 6.1); 0 = không bảo hành của Công ty */
export function warrantyDaysFor(group: RetailWarrantyGroup, s: RetailWarrantySettings): number {
  if (group === 'CAY_LON') return s.retailWarrantyLargeDays
  if (group === 'CAY_NHO') return s.retailWarrantySmallDays
  return 0
}

/** Gợi ý nhóm bảo hành theo nhóm hàng của danh mục 04.3; người bán xác nhận lại theo cây thực tế */
export function suggestWarrantyGroup(productGroup: string | null | undefined): RetailWarrantyGroup | null {
  switch (productGroup) {
    case 'CX':
      return 'CAY_LON'
    case 'CC':
    case 'CB':
      return 'CAY_NHO'
    case 'CH':
    case 'VT':
      return 'CHAU_VAT_TU'
    default:
      return null
  }
}

/** Bảo hành đến hết ngày (tính từ ngày giao hàng); null khi không bảo hành */
export function warrantyUntil(deliveryDate: Date, days: number): Date | null {
  return days > 0 ? addDays(deliveryDate, days) : null
}

/**
 * Điều 1.2: tổ chức mua cây Tết, khai trương, quà tặng từ ngưỡng (chưa VAT) phải ký hợp đồng mua bán 03.1.
 * Khách cá nhân, hộ gia đình không giới hạn.
 */
export function mustSignContract(o: { organization: boolean; subtotal: number }, retailOrderMax: number): boolean {
  return o.organization && o.subtotal >= retailOrderMax
}

/**
 * Hạn báo lỗi giao hàng 48 giờ (Điều 5.2). Phần mềm chỉ ghi ngày giao nên tính từ cuối ngày giao hàng (giờ Việt Nam).
 */
export function deliveryClaimDeadline(deliveryDate: Date): Date {
  return new Date(dateOnlyToInstant(addDays(deliveryDate, 1)).getTime() + DELIVERY_CLAIM_HOURS * 3_600_000)
}

/**
 * Yêu cầu nằm ngoài Chính sách (Điều 8.2, Giám đốc duyệt):
 * - lỗi giao hàng báo sau 48 giờ;
 * - bảo hành cho nhóm không có bảo hành của Công ty, hoặc báo sau ngày hết bảo hành.
 */
export function claimOutsidePolicy(
  kind: RetailClaimKind,
  reportedAt: Date,
  reportedDate: Date,
  deliveryDate: Date,
  line: { warrantyDays: number } | null,
): boolean {
  if (kind === 'LOI_GIAO') return reportedAt > deliveryClaimDeadline(deliveryDate)
  if (!line) return true
  const until = warrantyUntil(deliveryDate, line.warrantyDays)
  return !until || reportedDate > until
}

/** Điều 8: nhân viên quyết định giao bù, thay cây đúng Chính sách; hoàn tiền và trường hợp ngoài Chính sách do Giám đốc duyệt */
export function claimNeedsDirector(result: RetailClaimResult, outsidePolicy: boolean): boolean {
  if (result === 'KHONG_BAO_HANH') return false
  return result === 'HOAN_TIEN' || outsidePolicy
}

/**
 * Các hạn xử lý tính từ ngày nhận thông báo (ngày làm việc, nghỉ Chủ nhật). Điều 5.2 không ghi mốc tính 07 ngày
 * hoàn tiền; phần mềm tính từ ngày khách báo (cách tính chặt hơn, có lợi cho khách hàng).
 */
export function claimDeadlines(reportedDate: Date): { conclude: Date; replace: Date; refund: Date } {
  return {
    conclude: addWorkingDays(reportedDate, CONCLUDE_WORKING_DAYS),
    replace: addWorkingDays(reportedDate, REPLACE_WORKING_DAYS),
    refund: addWorkingDays(reportedDate, REFUND_WORKING_DAYS),
  }
}

/** Số Phiếu bảo hành cây (Phụ lục 01 QC-KD-02): ...../20...../PBH/VDR */
export function formatRetailNumber(seq: number, year: number): string {
  return `${String(seq).padStart(3, '0')}/${year}/PBH/VDR`
}
