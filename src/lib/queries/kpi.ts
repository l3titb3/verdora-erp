import { prisma } from '../db'
import { KPI_KINDS, scoreSheet, type KpiKind } from '../rules/kpi'

/** Chức danh Giám đốc: phiếu KPI do Chủ tịch HĐTV giao, đánh giá (02.5 Điều 6a khoản 1) */
export const DIRECTOR_POSITION = 'GD'

/**
 * KPI cấp Ban điều hành (Giám đốc, Phó Giám đốc; bộ KPI_01, KPI_02, KPI_05) xây dựng sau theo quyết định của Giám đốc
 * ngày 14/12/2026; hiện chỉ áp dụng KPI cấp phòng. Chưa lập phiếu cho vị trí thuộc Ban Giám đốc; điểm KPI Giám đốc trên
 * bảng lương do Chủ tịch HĐTV nhập (02.5 Điều 6.1). Phần mềm giữ sẵn luồng phiếu Giám đốc, Phó Giám đốc để bật khi ban hành.
 */
export const BOARD_KPI_ENABLED = false
export const BOARD_KPI_NOTE = 'KPI cấp Ban điều hành xây dựng sau; hiện chỉ áp dụng KPI cấp phòng'

/** Vị trí được lập phiếu KPI cá nhân */
export function kpiApplies(position: { department: string }): boolean {
  return BOARD_KPI_ENABLED || position.department !== 'BGD'
}

/** Bộ chỉ tiêu dùng được: bỏ bộ chỉ gán cho vị trí Ban Giám đốc khi KPI cấp Ban điều hành chưa áp dụng */
export function usableTemplate(t: { positions: Array<{ department: string }> }): boolean {
  return BOARD_KPI_ENABLED || !t.positions.length || t.positions.some((p) => p.department !== 'BGD')
}

export const KPI_STATUS: Record<string, { label: string; tone: 'gray' | 'amber' | 'green' }> = {
  NHAP: { label: 'Đang soạn chỉ tiêu', tone: 'gray' },
  DA_GIAO: { label: 'Đã giao, chờ chấm', tone: 'amber' },
  DA_DUYET: { label: 'Đã duyệt kết quả', tone: 'green' },
}

export function asKind(v: string): KpiKind {
  return (KPI_KINDS as readonly string[]).includes(v) ? (v as KpiKind) : 'CAO'
}

export async function loadKpiSheet(id: string) {
  return prisma.kpiSheet.findUnique({
    where: { id },
    include: {
      employee: { select: { id: true, code: true, fullName: true, positionId: true } },
      template: { select: { code: true, name: true } },
      items: { orderBy: { sortOrder: 'asc' } },
      createdBy: { select: { name: true } },
      assignedBy: { select: { name: true } },
      approvedBy: { select: { name: true } },
    },
  })
}

/** Tính lại tỷ lệ, điểm từng chỉ tiêu và điểm phiếu theo số thực hiện đã nhập */
export function sheetScore(items: Array<{ name: string; kind: string; weightPct: number; plan: number | null; actual: number | null }>, capPct: number) {
  return scoreSheet(items.map((i) => ({ ...i, kind: asKind(i.kind) })), capPct)
}
