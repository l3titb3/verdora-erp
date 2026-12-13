import type { ContractType, CustomerType, Role, SignerLevel } from '@prisma/client'

export type ApprovalSettings = {
  quoteGdThreshold: number
  pgdSignLimit: number
  gdSignLimit: number
  pgdCreditLimit: number
  /** Tổng tài sản theo BCTC gần nhất và tỷ lệ phải có HĐTV thông qua (Điều lệ Điều 12.2.d) */
  totalAssets: number
  hdtvContractPct: number
  /** Đã bổ nhiệm PGĐ Kinh doanh (có tài khoản đang hoạt động). Chưa bổ nhiệm: Giám đốc duyệt, ký (NQ 01/2026/NQ-HĐTV Điều 3a) */
  hasPgdKinhDoanh: boolean
}

export type Approver = { id: string; role: Role; isChairman: boolean }

/**
 * QT-KD-01 bước 4, 5 (03.6, Quyết định 06/2026/QĐ-VDR):
 * - Giám đốc duyệt báo giá.
 * - Khi bổ nhiệm PGĐ Kinh doanh: PGĐ duyệt báo giá đạt mức sàn, dưới 50 triệu đồng (gồm VAT).
 * Mức sàn (QT-KD-01 mục 3.2; Quy chế 05.1 Điều 5): biên LNĐG sau chi phí môi giới và chi phí chung không thấp hơn
 * biên LNĐG sàn của mảng; bán lẻ cây, chậu: biên LN gộp không thấp hơn 30%.
 * Gói thầu vốn nhà nước, đặt hàng dịch vụ công ích: không áp mức sàn chung, Giám đốc duyệt riêng từng gói.
 */
export function quoteApprovalLevel(
  input: { total: number; marginAfterBroker: number; floorMargin: number | null; contributionMargin: number | null; contributionFloor: number | null; stateFunded?: boolean },
  settings: Pick<ApprovalSettings, 'quoteGdThreshold' | 'hasPgdKinhDoanh'>,
): { level: Extract<Role, 'PGD_KINH_DOANH' | 'GIAM_DOC'>; reasons: string[] } {
  const reasons: string[] = []
  if (input.stateFunded) {
    reasons.push('Gói thầu vốn nhà nước, dịch vụ công ích: không áp mức sàn chung, Giám đốc duyệt riêng (QT-KD-01 mục 3.2)')
    return { level: 'GIAM_DOC', reasons }
  }
  if (input.floorMargin === null && input.contributionFloor === null) {
    reasons.push('Mảng kinh doanh chưa có biên lợi nhuận sàn')
  }
  if (input.floorMargin !== null && input.marginAfterBroker < input.floorMargin) {
    reasons.push(`Biên LN gộp sau chi phí môi giới ${input.marginAfterBroker}% dưới mức sàn ${input.floorMargin}%`)
  }
  if (input.contributionFloor !== null && input.contributionMargin !== null && input.contributionMargin < input.contributionFloor) {
    reasons.push(`Biên LNĐG ${input.contributionMargin}% dưới mức sàn ${input.contributionFloor}% (Quy chế 05.1 Điều 5)`)
  }
  if (input.total >= settings.quoteGdThreshold) {
    reasons.push(`Giá trị từ ${(settings.quoteGdThreshold / 1e6).toLocaleString('vi-VN')} triệu đồng`)
  }
  if (!settings.hasPgdKinhDoanh) return { level: 'GIAM_DOC', reasons }
  return { level: reasons.length > 0 ? 'GIAM_DOC' : 'PGD_KINH_DOANH', reasons }
}

export function canApproveQuote(user: Approver, level: Role | null): boolean {
  if (user.role === 'GIAM_DOC') return true
  return level === 'PGD_KINH_DOANH' && user.role === 'PGD_KINH_DOANH'
}

/**
 * Loại hợp đồng PGĐ Kinh doanh (khi được bổ nhiệm) được ký theo giấy ủy quyền của Giám đốc (QT-KD-01 bước 7):
 * mua bán, cho thuê cây, chăm sóc.
 */
const PGD_SIGNABLE: ContractType[] = ['MUA_BAN', 'CHO_THUE', 'CHAM_SOC']

/** Ngưỡng hợp đồng phải được HĐTV thông qua: tỷ lệ % của tổng tài sản theo BCTC gần nhất (Điều lệ Điều 12.2.d) */
export function hdtvContractThreshold(settings: Pick<ApprovalSettings, 'totalAssets' | 'hdtvContractPct'>): number {
  return Math.round((settings.totalAssets * settings.hdtvContractPct) / 100)
}

/**
 * Cấp phê duyệt hợp đồng - giá trị đã gồm thuế:
 * - Giao dịch với thành viên, Giám đốc, người có liên quan của họ: HĐTV chấp thuận (Quy chế tài chính Điều 8; Luật Doanh nghiệp).
 * - Từ 50% tổng tài sản theo BCTC gần nhất: HĐTV thông qua (Điều lệ Điều 12.2.d).
 * - Từ 250 triệu: Giám đốc đề xuất, Chủ tịch HĐTV phê duyệt, Giám đốc ký (QT-KD-01 bước 7).
 * - PGĐ Kinh doanh (khi được bổ nhiệm): mua bán, cho thuê cây, chăm sóc dưới 100 triệu.
 * - Còn lại: Giám đốc phê duyệt, ký.
 */
export function contractSignerLevel(
  type: ContractType,
  total: number,
  settings: Pick<ApprovalSettings, 'pgdSignLimit' | 'gdSignLimit' | 'totalAssets' | 'hdtvContractPct' | 'hasPgdKinhDoanh'>,
  opts: { relatedParty?: boolean } = {},
): SignerLevel {
  if (opts.relatedParty) return 'HDTV'
  if (total >= hdtvContractThreshold(settings)) return 'HDTV'
  if (total >= settings.gdSignLimit) return 'CHU_TICH'
  if (settings.hasPgdKinhDoanh && total < settings.pgdSignLimit && PGD_SIGNABLE.includes(type)) return 'PGD_KINH_DOANH'
  return 'GIAM_DOC'
}

export const SIGNER_BASIS: Record<SignerLevel, string> = {
  PGD_KINH_DOANH: 'PGĐ Kinh doanh phê duyệt, ký theo giấy ủy quyền của Giám đốc (QT-KD-01 bước 7)',
  GIAM_DOC: 'Giám đốc (người đại diện theo pháp luật) phê duyệt, ký (QT-KD-01 bước 7)',
  CHU_TICH: 'Giám đốc đề xuất; Chủ tịch HĐTV phê duyệt; Giám đốc ký (QT-KD-01 bước 7)',
  HDTV: 'Giám đốc đề xuất; HĐTV thông qua bằng nghị quyết (Điều lệ Điều 12.2.d; Quy chế tài chính Điều 8); Giám đốc ký',
}

export type ContractApprovalStep = 'PROPOSE' | 'APPROVE'

/** Bước tiếp theo người dùng có thể làm với hợp đồng đang chờ duyệt */
export function contractApprovalStep(
  user: Approver,
  contract: { signerLevel: SignerLevel; proposedAt: Date | null },
): ContractApprovalStep | null {
  switch (contract.signerLevel) {
    case 'PGD_KINH_DOANH':
      return user.role === 'PGD_KINH_DOANH' || user.role === 'GIAM_DOC' ? 'APPROVE' : null
    case 'GIAM_DOC':
      return user.role === 'GIAM_DOC' ? 'APPROVE' : null
    case 'CHU_TICH':
    case 'HDTV':
      if (!contract.proposedAt) return user.role === 'GIAM_DOC' ? 'PROPOSE' : null
      return user.isChairman ? 'APPROVE' : null
  }
}

/**
 * Điều 6 Quy chế tài chính - chính sách công nợ:
 * Khách lẻ không cho nợ. Khách tổ chức: Giám đốc duyệt; PGĐ Kinh doanh (khi được bổ nhiệm) duyệt đến 30 triệu đồng/khách.
 */
export function creditLimitError(
  user: Approver,
  customerType: CustomerType,
  creditLimit: number,
  settings: Pick<ApprovalSettings, 'pgdCreditLimit'>,
): string | null {
  if (creditLimit < 0) return 'Hạn mức nợ không được âm'
  if (creditLimit === 0) return null
  if (customerType === 'CA_NHAN') return 'Khách lẻ thanh toán 100% khi giao hàng, không cho nợ'
  if (user.role === 'GIAM_DOC') return null
  if (user.role === 'PGD_KINH_DOANH') {
    return creditLimit <= settings.pgdCreditLimit
      ? null
      : `PGĐ Kinh doanh chỉ duyệt hạn mức nợ đến ${(settings.pgdCreditLimit / 1e6).toLocaleString('vi-VN')} triệu đồng; vượt mức do Giám đốc duyệt`
  }
  return 'Chỉ PGĐ Kinh doanh hoặc Giám đốc được duyệt hạn mức nợ'
}

/** Mã công trình: hợp đồng thi công, cho thuê, chăm sóc, vệ sinh môi trường, bán buôn từ 20 triệu đồng (Quy chế 05.1 Điều 4.1) */
export function needsProjectCode(segment: { allocatesProfit: boolean; projectCodeMinValue: number | null }, value: number): boolean {
  if (!segment.allocatesProfit) return false
  return value >= (segment.projectCodeMinValue ?? 0)
}
