import type { BrokerKind, Role } from '@prisma/client'
import { roundVnd } from './money'
import { grossMarginPercent } from './pricing'

/**
 * Quy chế chi phí môi giới và phát triển khách hàng QC-KD-01 (QĐ 11/2026/QĐ-LMT)
 * và Quy chế phân bổ lợi nhuận 05.1 (biên lợi nhuận đóng góp).
 */

export type BrokerSegment = {
  floorMargin: number | null
  contributionFloor: number | null
  largeOrderMinValue: number | null
  brokerRate: number | null
  brokerRenewalRate: number | null
}

export type BrokerSettings = {
  overheadRate: number
  brokerMinRate: number
}

/** Bán buôn: chỉ đơn từ 50 triệu đồng mới áp dụng mức chi môi giới và biên LNĐG sàn */
function isLargeEnough(segment: Pick<BrokerSegment, 'largeOrderMinValue'>, value: number): boolean {
  return segment.largeOrderMinValue === null || value >= segment.largeOrderMinValue
}

/** Biên LNĐG sàn áp dụng cho giá trị này (Quy chế 05.1 Điều 5.2); null = mảng không có biên LNĐG sàn */
export function contributionFloorFor(segment: Pick<BrokerSegment, 'contributionFloor' | 'largeOrderMinValue'>, value: number): number | null {
  if (segment.contributionFloor === null) return null
  return isLargeEnough(segment, value) ? segment.contributionFloor : null
}

/** QC-KD-01 Điều 4: mức chi đầy đủ theo mảng (%); 0 = không áp dụng (bán lẻ, bán buôn dưới 50 triệu) */
export function brokerStandardRate(segment: BrokerSegment, value: number, isRenewal: boolean): number {
  if (segment.brokerRate === null || value <= 0 || !isLargeEnough(segment, value)) return 0
  if (isRenewal && segment.brokerRenewalRate !== null) return segment.brokerRenewalRate
  return segment.brokerRate
}

/** Khoản chi dự kiến theo giá trị dự kiến của cơ hội (mức đầy đủ, chưa xét tái ký) */
export function expectedBrokerFee(segment: BrokerSegment, expectedValue: number): number {
  return roundVnd((expectedValue * brokerStandardRate(segment, expectedValue, false)) / 100)
}

export type BrokerQuote = {
  standardRate: number
  /** Mức chi áp dụng sau khi giảm (nếu có) */
  rate: number
  fee: number
  reduced: boolean
  /** Biên LN gộp sau chi phí môi giới (%) */
  marginAfterBroker: number
  /** Biên LNĐG (%) = LN gộp sau môi giới - chi phí chung, trên doanh thu; null khi mảng không có biên LNĐG sàn */
  contributionMargin: number | null
  contributionFloor: number | null
}

/**
 * QC-KD-01 Điều 5.3: khoản chi tính vào dự toán, báo giá; biên sàn tính sau khi trừ khoản chi.
 * Mức đầy đủ làm hợp đồng dưới sàn thì giảm tương ứng, không thấp hơn 2% (hoặc mức Điều 4 nếu thấp hơn 2%).
 */
export function brokerQuote(
  input: { subtotal: number; costTotal: number; isRenewal: boolean; hasBroker: boolean },
  segment: BrokerSegment,
  settings: BrokerSettings,
): BrokerQuote {
  const { subtotal, costTotal } = input
  const contributionFloor = contributionFloorFor(segment, subtotal)
  const standardRate = input.hasBroker ? brokerStandardRate(segment, subtotal, input.isRenewal) : 0
  let rate = standardRate
  if (standardRate > 0) {
    const gross = ((subtotal - costTotal) / subtotal) * 100
    const caps = [standardRate]
    if (segment.floorMargin !== null) caps.push(gross - segment.floorMargin)
    if (contributionFloor !== null) caps.push(gross - settings.overheadRate - contributionFloor)
    const cap = Math.floor(Math.min(...caps) * 100) / 100
    rate = Math.max(Math.min(standardRate, settings.brokerMinRate), Math.min(standardRate, cap))
  }
  const fee = roundVnd((subtotal * rate) / 100)
  const overhead = roundVnd((subtotal * settings.overheadRate) / 100)
  return {
    standardRate,
    rate,
    fee,
    reduced: rate < standardRate,
    marginAfterBroker: grossMarginPercent(subtotal, costTotal + fee),
    contributionMargin: contributionFloor === null ? null : grossMarginPercent(subtotal, costTotal + fee + overhead),
    contributionFloor,
  }
}

/** Mức chi cho hợp đồng lập từ báo giá: giữ mức của báo giá; bán buôn giảm dưới 50 triệu thì không áp dụng */
export function contractBrokerRate(quoteRate: number, segment: Pick<BrokerSegment, 'largeOrderMinValue'>, value: number): number {
  return quoteRate > 0 && isLargeEnough(segment, value) ? quoteRate : 0
}

export type PayoutSettings = { brokerFirstPct: number; brokerDepositCap: number }

/**
 * QC-KD-01 Điều 6: số được hưởng lũy kế theo tiền thực thu.
 * Đợt 1: 40% khoản chi, không vượt 20% tiền đặt cọc đã nhận. Phần còn lại theo tỷ lệ tiền thu các đợt tiếp theo.
 * Chưa nhận đặt cọc / tạm ứng thì chưa phát sinh quyền hưởng (Điều 5.2).
 */
export function brokerEntitlement(
  input: { fee: number; contractTotal: number; deposit: number; collected: number },
  settings: PayoutSettings,
): { first: number; entitled: number } {
  const { fee, contractTotal, deposit, collected } = input
  if (fee <= 0 || deposit <= 0) return { first: 0, entitled: 0 }
  const first = Math.min(fee, roundVnd(Math.min((fee * settings.brokerFirstPct) / 100, (deposit * settings.brokerDepositCap) / 100)))
  const base = contractTotal - deposit
  const ratio = base <= 0 ? 1 : Math.min(1, Math.max(0, collected - deposit) / base)
  return { first, entitled: Math.min(fee, first + roundVnd((fee - first) * ratio)) }
}

export type BrokerParty = { kind: BrokerKind; userId: string | null; userRole: Role | null; userIsChairman: boolean }
type Actor = { id: string; role: Role; isChairman: boolean }

const BOARD: Role[] = ['GIAM_DOC', 'PGD_KINH_DOANH', 'PGD_KY_THUAT']

/**
 * QC-KD-01 Điều 8.1: Giám đốc duyệt khoản chi cho bên ngoài và người lao động;
 * khoản của thành viên Ban Giám đốc do Chủ tịch HĐTV duyệt; khoản của Chủ tịch HĐTV do Giám đốc duyệt.
 */
export function payoutApproverLevel(broker: BrokerParty): 'GIAM_DOC' | 'CHU_TICH' {
  if (broker.kind === 'NOI_BO' && broker.userIsChairman) return 'GIAM_DOC'
  if (broker.kind === 'NOI_BO' && broker.userRole && BOARD.includes(broker.userRole)) return 'CHU_TICH'
  return 'GIAM_DOC'
}

/** Người hưởng không tự duyệt khoản của mình */
export function canApprovePayout(user: Actor, broker: BrokerParty): boolean {
  if (broker.userId === user.id) return false
  return payoutApproverLevel(broker) === 'CHU_TICH' ? user.isChairman : user.role === 'GIAM_DOC'
}

/**
 * BM-KD-13: Giám đốc xác nhận phiếu đăng ký. Người mang về không tự xác nhận;
 * phiếu của Giám đốc do Chủ tịch HĐTV xác nhận (áp dụng nguyên tắc Điều 8.1).
 */
export function canConfirmRegistration(user: Actor, broker: BrokerParty): boolean {
  if (broker.userId === user.id) return false
  if (user.role === 'GIAM_DOC') return true
  return user.isChairman && broker.userRole === 'GIAM_DOC'
}

/** Khoản chi dùng để xét thẩm quyền chấp thuận: lớn hơn giữa khoản chi dự kiến và khoản chi theo các hợp đồng đã lập */
export function brokerFeeForApproval(segment: BrokerSegment, expectedValue: number, contractFees: number[]): number {
  return Math.max(expectedBrokerFee(segment, expectedValue), ...contractFees, 0)
}

/** QC-KD-01 Điều 8.1: hợp đồng môi giới với bên ngoài có khoản chi dự kiến từ 50 triệu đồng cần CT HĐTV chấp thuận trước khi ký */
export function needsChairApproval(kind: BrokerKind, expectedFee: number, settings: { brokerChairLimit: number }): boolean {
  return kind === 'BEN_NGOAI' && expectedFee >= settings.brokerChairLimit
}

/** Quỹ hiệu quả quý (QC-KD-01 Điều 8.2, 05.1 Điều 7.2): người phụ trách vai trò Kinh doanh hưởng khoản chi thì không tính điểm vai trò Kinh doanh */
export function salesPointsExcluded(salesRoleId: string | null, broker: Pick<BrokerParty, 'kind' | 'userId'> | null): boolean {
  return !!broker && broker.kind === 'NOI_BO' && !!salesRoleId && broker.userId === salesRoleId
}

/** Quý theo ngày (ngày thuần UTC) */
export function quarterOf(date: Date): { year: number; quarter: number } {
  return { year: date.getUTCFullYear(), quarter: Math.floor(date.getUTCMonth() / 3) + 1 }
}

export function quarterRange(year: number, quarter: number): { from: Date; to: Date } {
  return { from: new Date(Date.UTC(year, (quarter - 1) * 3, 1)), to: new Date(Date.UTC(year, quarter * 3, 1)) }
}
