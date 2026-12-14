import { prisma } from '../db'
import { KPI_KINDS, scoreSheet, type KpiKind } from '../rules/kpi'

/** Chức danh Giám đốc: phiếu KPI do Chủ tịch HĐTV giao, đánh giá (02.5 Điều 6a khoản 1) */
export const DIRECTOR_POSITION = 'GD'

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
