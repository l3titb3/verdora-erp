import type { TenderMethod, TenderStatus } from '@prisma/client'
import { addDays } from './dates'

/** Quy trình tham dự thầu QT-KD-02 (hồ sơ 03.6) */

export const TENDER_METHOD_LABEL: Record<TenderMethod, string> = {
  DAU_THAU_RONG_RAI: 'Đấu thầu rộng rãi',
  CHAO_HANG_CANH_TRANH: 'Chào hàng cạnh tranh',
  CHI_DINH_THAU: 'Chỉ định thầu',
  DAT_HANG_CONG_ICH: 'Đặt hàng dịch vụ công ích',
  THAU_TU_NHAN: 'Gói thầu tư nhân có hồ sơ mời thầu',
  KHAC: 'Hình thức khác',
}

export const TENDER_STATUS_LABEL: Record<TenderStatus, string> = {
  THEO_DOI: 'Đang theo dõi, đánh giá',
  THAM_DU: 'Quyết định tham dự',
  KHONG_THAM_DU: 'Không tham dự',
  DA_NOP: 'Đã nộp hồ sơ dự thầu',
  TRUNG_THAU: 'Trúng thầu',
  KHONG_TRUNG: 'Không trúng thầu',
  HUY: 'Gói thầu bị hủy',
}

/** Mục 4: Phiếu đánh giá gói thầu (Go/No go), nguyên văn 08 tiêu chí */
export const TENDER_CRITERIA = [
  'Ngành nghề đăng ký, điều kiện chuyên ngành phù hợp',
  'Có hợp đồng tương tự theo yêu cầu (hoặc gói không yêu cầu)',
  'Yêu cầu doanh thu, năng lực tài chính đáp ứng được',
  'Nhân sự chủ chốt, thiết bị huy động được (kể cả thuê ngoài, thầu phụ)',
  'Bảo lãnh dự thầu, bảo lãnh thực hiện hợp đồng trong hạn mức ngân hàng',
  'Dòng tiền đủ ứng trước chi phí đến đợt thanh toán đầu tiên',
  'Biên LNĐG dự kiến ≥ mức sàn của mảng tại Điều 5 Quy chế 05.1 (gói thầu vốn nhà nước, dịch vụ công ích: theo khoản 2 mục 3)',
  'Rủi ro (địa bàn, thời tiết, tiến độ, thanh toán của chủ đầu tư) chấp nhận được',
] as const

export type Criterion = { ok: boolean | null; note: string }

/** Bước 2: đánh giá sơ bộ trong 02 ngày từ khi phát hành hồ sơ mời thầu (ngày lịch) */
export const ASSESS_DAYS = 2
/** Bước 5: hoàn thành hồ sơ dự thầu trước hạn đóng thầu tối thiểu 01 ngày */
export const PREPARE_DAYS_BEFORE_CLOSING = 1

export function parseCriteria(raw: unknown): Criterion[] {
  const arr = Array.isArray(raw) ? raw : []
  return TENDER_CRITERIA.map((_, i) => {
    const c = arr[i] as Partial<Criterion> | undefined
    return { ok: typeof c?.ok === 'boolean' ? c.ok : null, note: typeof c?.note === 'string' ? c.note : '' }
  })
}

export type Assessment = { complete: boolean; passed: number; failed: number[] }

/** Tổng hợp phiếu đánh giá: đủ 08 tiêu chí chưa, số tiêu chí đạt, các tiêu chí không đạt (số thứ tự) */
export function assess(criteria: Criterion[]): Assessment {
  const failed = criteria.map((c, i) => (c.ok === false ? i + 1 : 0)).filter(Boolean)
  return { complete: criteria.every((c) => c.ok !== null), passed: criteria.filter((c) => c.ok === true).length, failed }
}

/** Hạn đánh giá sơ bộ (bước 2) */
export function assessDeadline(issuedDate: Date | null): Date | null {
  return issuedDate ? addDays(issuedDate, ASSESS_DAYS) : null
}

/** Hạn hoàn thành hồ sơ dự thầu (bước 5): ngày trước ngày đóng thầu (giờ Việt Nam) */
export function prepareDeadline(closingDate: Date | null): Date | null {
  return closingDate ? addDays(closingDate, -PREPARE_DAYS_BEFORE_CLOSING) : null
}

/** Số giờ còn lại đến lúc đóng thầu (âm khi đã qua) */
export function hoursToClosing(closingAt: Date | null, now: Date): number | null {
  return closingAt ? (closingAt.getTime() - now.getTime()) / 3_600_000 : null
}

export type TenderAlertInput = {
  status: TenderStatus
  issuedDate: Date | null
  closingAt: Date | null
  closingDate: Date | null
  assessedAt: Date | null
  decidedAt: Date | null
}

/** Việc cần xử lý của gói thầu tại ngày today */
export function tenderAlerts(t: TenderAlertInput, today: Date, now: Date): string[] {
  const alerts: string[] = []
  const assessDue = assessDeadline(t.issuedDate)
  if (t.status === 'THEO_DOI' && !t.decidedAt && assessDue && today > assessDue) alerts.push('Quá hạn đánh giá sơ bộ (02 ngày từ khi phát hành HSMT)')
  const open = t.status === 'THEO_DOI' || t.status === 'THAM_DU'
  if (open && t.closingAt && t.closingAt <= now) alerts.push('Đã qua giờ đóng thầu, chưa ghi nộp hồ sơ')
  else if (t.status === 'THAM_DU') {
    const prep = prepareDeadline(t.closingDate)
    if (prep && today >= prep) alerts.push('Đến hạn hoàn thành hồ sơ dự thầu (trước đóng thầu 01 ngày)')
  }
  if (t.status === 'THEO_DOI' && !t.closingAt) alerts.push('Chưa ghi thời điểm đóng thầu')
  return alerts
}

/** Thời điểm từ ô datetime-local, hiểu theo giờ Việt Nam */
export function parseVnDateTime(v: string | null | undefined): Date | null {
  if (!v || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return null
  const d = new Date(`${v}:00+07:00`)
  return Number.isNaN(d.getTime()) ? null : d
}

/** Giá trị cho ô datetime-local theo giờ Việt Nam */
export function toVnDateTimeInput(d: Date | null | undefined): string {
  if (!d) return ''
  const shifted = new Date(d.getTime() + 7 * 3_600_000)
  return shifted.toISOString().slice(0, 16)
}

