import { addDays, diffDays } from './dates'
import type { ProjectLimits } from './settlement'

/**
 * Quy trình thực hiện công trình, dịch vụ QT-KT-01 (hồ sơ 03.6, mục 2 "Các giai đoạn").
 * Áp dụng cho thi công cảnh quan, lắp đặt cây cho thuê, dịch vụ chăm sóc duy trì có mã công trình.
 * Chưa bổ nhiệm PGĐ Kỹ thuật - Thi công: Giám đốc trực tiếp đảm nhiệm phần việc của PGĐ (Quy chế tổ chức 01.2).
 */
export const PROJECT_STEPS = [
  { step: 1, content: 'Nhận hồ sơ (hợp đồng, dự toán, bản vẽ); họp khởi động; giao Chỉ huy công trình', by: 'PGĐ Kỹ thuật - Thi công', standard: 'Trong 02 ngày sau khi có mã công trình', records: 'Quyết định giao Chỉ huy công trình' },
  { step: 2, content: 'Lập kế hoạch thi công, kế hoạch nhân lực, danh sách cây - vật tư cần mua/xuất', by: 'Chỉ huy công trình', standard: 'Duyệt trước khởi công', records: 'Kế hoạch tiến độ; Phiếu đề nghị mua hàng, đề nghị xuất kho' },
  { step: 3, content: 'Chọn cây tại vườn/nhà cung cấp; nghiệm thu cây đầu vào', by: 'Phòng KT, Kho', standard: 'Đúng quy cách ± 10%; có ảnh, thẻ mã cây', records: 'Phiếu nhập kho; BM-KD-04 BB giao nhận' },
  { step: 4, content: 'Nhận mặt bằng; phổ biến nội quy công trình, an toàn cho công nhân', by: 'Chỉ huy công trình', standard: 'Trước ngày khởi công', records: 'BB bàn giao mặt bằng; Sổ phổ biến an toàn' },
  { step: 5, content: 'Thi công theo quy trình kỹ thuật; ghi nhật ký; báo cáo ảnh hằng ngày', by: 'Chỉ huy, tổ thi công', standard: 'Đúng tiến độ; phát sinh phải có BB xác nhận trước khi làm', records: 'Nhật ký công trình; BM-KD-05 BB phát sinh' },
  { step: 6, content: 'Nghiệm thu nội bộ', by: 'PGĐ Kỹ thuật - Thi công', standard: 'Trước khi mời khách 01 ngày', records: 'Phiếu kiểm tra nội bộ' },
  { step: 7, content: 'Nghiệm thu với khách hàng (giai đoạn/hoàn thành); bàn giao hướng dẫn chăm sóc', by: 'Chỉ huy, NVKD', standard: 'Theo hợp đồng', records: 'BM-KD-06 BB nghiệm thu' },
  { step: 8, content: 'Hoàn trả vật tư thừa về kho; quyết toán công trình; đề xuất quỹ thưởng', by: 'Chỉ huy, Kho, HCKT', standard: 'Trong 10 ngày sau nghiệm thu', records: 'Phiếu nhập lại kho; Bảng quyết toán (Excel); BM-TC-08' },
  { step: 9, content: 'Theo dõi bảo hành: kiểm tra định kỳ 15 ngày/lần; thay cây trong thời hạn cam kết', by: 'Phòng KT', standard: 'Tỷ lệ cây sống ≥ 95%', records: 'BM-KD-07 BB kiểm tra bảo hành' },
  { step: 10, content: 'Kết thúc bảo hành; thu tiền giữ lại; chi 30% quỹ thưởng còn lại', by: 'NVKD, HCKT', standard: 'Theo hợp đồng', records: 'BB kết thúc bảo hành' },
] as const

export type StepRecord = { step: number; plannedDate: Date | null; doneDate: Date | null }

export type ProjectDates = {
  /** Ngày có mã công trình (ngày hợp đồng được phê duyệt, ký) */
  codeDate: Date | null
  /** Ngày khởi công (ngày bắt đầu thực hiện của hợp đồng) */
  startDate: Date | null
  /** Ngày nghiệm thu hoàn thành (ghi nhận nghiệm thu / giao xong) */
  acceptedDate: Date | null
}

/**
 * Hạn của từng bước theo cột "Tiêu chuẩn / thời hạn" của QT-KT-01. Các bước không có hạn cố định dùng ngày dự kiến
 * do người phụ trách lập (kế hoạch tiến độ). Số ngày tính theo ngày lịch.
 */
export function stepDeadline(step: number, dates: ProjectDates, records: StepRecord[], lim: Pick<ProjectLimits, 'settlementDays'>): Date | null {
  const planned = records.find((r) => r.step === step)?.plannedDate ?? null
  switch (step) {
    case 1:
      return dates.codeDate ? addDays(dates.codeDate, 2) : planned
    case 2:
    case 4:
      // "Duyệt trước khởi công", "Trước ngày khởi công"
      return dates.startDate ? addDays(dates.startDate, -1) : planned
    case 6: {
      // "Trước khi mời khách 01 ngày": so với ngày dự kiến nghiệm thu với khách (bước 7)
      const step7 = records.find((r) => r.step === 7)?.plannedDate
      return step7 ? addDays(step7, -1) : planned
    }
    case 8:
      // "Trong 10 ngày sau nghiệm thu": số ngày lấy từ Thiết lập
      return dates.acceptedDate ? addDays(dates.acceptedDate, lim.settlementDays) : planned
    default:
      return planned
  }
}

export function isStepOverdue(step: number, dates: ProjectDates, records: StepRecord[], today: Date, lim: Pick<ProjectLimits, 'settlementDays'>): boolean {
  const rec = records.find((r) => r.step === step)
  if (rec?.doneDate) return false
  const due = stepDeadline(step, dates, records, lim)
  return !!due && today > due
}

/** Bước đang thực hiện: bước nhỏ nhất chưa hoàn thành; null khi đã xong cả 10 bước */
export function currentStep(records: StepRecord[]): number | null {
  for (const s of PROJECT_STEPS) {
    if (!records.find((r) => r.step === s.step)?.doneDate) return s.step
  }
  return null
}

/** Tỷ lệ cây sống (%) tại lần kiểm tra, làm tròn 1 chữ số thập phân */
export function survivalRate(checkedQty: number, abnormalQty: number): number {
  if (checkedQty <= 0) throw new Error('Số lượng kiểm tra phải lớn hơn 0')
  if (abnormalQty < 0 || abnormalQty > checkedQty) throw new Error('Số cây bất thường không hợp lệ')
  return Math.round(((checkedQty - abnormalQty) / checkedQty) * 1000) / 10
}

export function belowSurvivalStandard(rate: number, lim: Pick<ProjectLimits, 'minSurvivalRate'>): boolean {
  return rate < lim.minSurvivalRate
}

/** Ngày kết thúc bảo hành = ngày nghiệm thu hoàn thành + số ngày bảo hành của hợp đồng */
export function warrantyEnd(acceptedDate: Date | null, warrantyDays: number | null): Date | null {
  return acceptedDate && warrantyDays ? addDays(acceptedDate, warrantyDays) : null
}

/**
 * Lần kiểm tra bảo hành tiếp theo: một chu kỳ (QT-KT-01 bước 9: 15 ngày) sau lần kiểm tra gần nhất
 * (lần đầu: một chu kỳ sau nghiệm thu hoàn thành).
 * Không có lịch khi hợp đồng không có bảo hành hoặc đã quá ngày kết thúc bảo hành.
 */
export function nextWarrantyCheck(acceptedDate: Date | null, warrantyDays: number | null, checkDates: Date[], lim: Pick<ProjectLimits, 'warrantyCheckDays'>): Date | null {
  if (!acceptedDate || !warrantyDays) return null
  const last = checkDates.reduce<Date>((m, d) => (d > m ? d : m), acceptedDate)
  const next = addDays(last, lim.warrantyCheckDays)
  const end = warrantyEnd(acceptedDate, warrantyDays)
  if (end && next > end) return null
  return next
}

export function warrantyCheckOverdue(acceptedDate: Date | null, warrantyDays: number | null, checkDates: Date[], today: Date, lim: Pick<ProjectLimits, 'warrantyCheckDays'>): boolean {
  const next = nextWarrantyCheck(acceptedDate, warrantyDays, checkDates, lim)
  return !!next && diffDays(today, next) > 0
}
