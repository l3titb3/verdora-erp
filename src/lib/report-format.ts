import type { ReportPeriod } from './rules/report-period'
import { formatDate } from './rules/dates'
import type { XlsxCell, XlsxRow, XlsxSheet, XlsxStyle } from './xlsx'

export type ReportColumn = { header: string; style: XlsxStyle; width: number }
export type ReportBlock = {
  title: string
  columns: ReportColumn[]
  rows: XlsxCell[][]
  total?: XlsxCell[]
  empty?: string
  note?: string
}
export type ReportSheet = { name: string; title: string; blocks: ReportBlock[] }
export type ReportData = {
  period: ReportPeriod
  companyName: string
  scope: string
  generatedAt: string
  generatedBy: string
  sheets: ReportSheet[]
}

export function reportTitle(p: ReportPeriod): string {
  return p.kind === 'tuan' ? 'BÁO CÁO KINH DOANH TUẦN' : 'BÁO CÁO KẾT QUẢ KINH DOANH THÁNG'
}

export function reportFileName(p: ReportPeriod): string {
  return p.kind === 'tuan' ? `VERDORA_Bao cao tuan_${p.key}.xlsx` : `VERDORA_Bao cao thang_${p.key}.xlsx`
}

/** Chuyển báo cáo sang các trang tính Excel: mỗi phần một trang, mỗi bảng có tiêu đề, dòng cộng, ghi chú */
export function reportToSheets(r: ReportData): XlsxSheet[] {
  return r.sheets.map((s) => {
    const width = Math.max(...s.blocks.map((b) => b.columns.length))
    const widths = Array.from({ length: width }, (_, i) => Math.max(...s.blocks.map((b) => b.columns[i]?.width ?? 0), 8))
    const rows: XlsxRow[] = [
      { kind: 'subtitle', cells: [r.companyName.toUpperCase()] },
      { kind: 'title', cells: [`${reportTitle(r.period)}: ${s.title.toUpperCase()}`] },
      { kind: 'subtitle', cells: [`Kỳ báo cáo: ${r.period.label}. Hạn báo cáo: ${formatDate(r.period.deadline)}. Phạm vi: ${r.scope}.`] },
      { kind: 'note', cells: [`Lập lúc ${r.generatedAt}, người lập: ${r.generatedBy}. Đơn vị tiền: đồng.`] },
      { cells: [] },
    ]
    for (const b of s.blocks) {
      const styles = b.columns.map((c) => c.style)
      rows.push({ kind: 'subtitle', cells: [b.title] })
      rows.push({ kind: 'header', cells: b.columns.map((c) => c.header) })
      if (b.rows.length) for (const row of b.rows) rows.push({ cells: row, styles })
      else rows.push({ kind: 'note', cells: [b.empty ?? 'Không có số liệu.'] })
      if (b.total && b.rows.length) rows.push({ kind: 'total', cells: b.total, styles })
      if (b.note) rows.push({ kind: 'note', cells: [b.note] })
      rows.push({ cells: [] })
    }
    return { name: s.name, widths, rows }
  })
}
