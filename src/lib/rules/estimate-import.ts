import { parseDecimal, roundQuantity } from './estimate'

/**
 * Nhập khối lượng dự toán từ Excel (giai đoạn 2, đặc tả mục 1): đọc bảng có dòng tiêu đề "Mã hiệu", "Khối lượng",
 * ghép mã với định mức đã duyệt hoặc hạng mục báo giá đã duyệt. Có một dòng lỗi thì không nhập dòng nào.
 */

export type SheetCell = string | number | null

export type ImportRow = {
  /** Số dòng trên tệp (đếm từ 1) để báo lỗi */
  row: number
  section: string | null
  code: string
  name: string | null
  unit: string | null
  quantity: number
  note: string | null
}

export const IMPORT_MAX_ROWS = 500

/** Chữ thường, bỏ dấu tiếng Việt, gộp khoảng trắng: dùng để nhận tiêu đề cột và so tên */
export function normalizeText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** So đơn vị: bỏ khoảng trắng, dấu chấm, m³ = m3, m² = m2; "1m2" = "m2" (định mức ghi đơn vị 1 m2, bảng khối lượng ghi m2) */
export function normalizeUnit(s: string): string {
  return normalizeText(s).replace(/³/g, '3').replace(/²/g, '2').replace(/[\s.]/g, '').replace(/^1(?=[a-z])/, '')
}

type Columns = { code: number; quantity: number; section?: number; name?: number; unit?: number; note?: number }

function headerColumns(row: SheetCell[]): Columns | null {
  const cols: Partial<Columns> = {}
  row.forEach((cell, i) => {
    if (typeof cell !== 'string') return
    const h = normalizeText(cell)
    if (cols.code === undefined && (h.startsWith('ma hieu') || h === 'ma' || h === 'ma so' || h.startsWith('ma dinh muc') || h.startsWith('ma cong tac'))) cols.code = i
    else if (cols.quantity === undefined && (h.startsWith('khoi luong') || h === 'kl')) cols.quantity = i
    else if (cols.section === undefined && (h.startsWith('hang muc') || h === 'phan')) cols.section = i
    else if (cols.name === undefined && (h.startsWith('noi dung') || h.startsWith('ten cong tac') || h === 'ten' || h.startsWith('ten cong viec'))) cols.name = i
    else if (cols.unit === undefined && (h.startsWith('don vi') || h === 'dvt')) cols.unit = i
    else if (cols.note === undefined && (h.startsWith('dien giai') || h.startsWith('ghi chu') || h.startsWith('cach tinh'))) cols.note = i
  })
  return cols.code !== undefined && cols.quantity !== undefined ? (cols as Columns) : null
}

const text = (c: SheetCell | undefined): string | null => {
  if (c === null || c === undefined) return null
  const s = String(c).trim()
  return s === '' ? null : s
}

/** Dòng đánh số cột (1, 2, 3...) ngay dưới tiêu đề */
function isColumnNumberRow(row: SheetCell[]): boolean {
  const vals = row.map(text).filter((v): v is string => v !== null)
  return vals.length > 1 && vals.every((v) => /^\(?\d{1,2}\)?$/.test(v))
}

/** Khối lượng: ô số giữ nguyên; ô chữ đọc theo kiểu Việt Nam (dấu phẩy thập phân). "1.234" không rõ nghĩa thì báo lỗi */
function readQuantity(c: SheetCell | undefined): number | 'ambiguous' | null {
  if (typeof c === 'number') return Number.isFinite(c) ? c : null
  const s = text(c)
  if (!s) return null
  if (/^\d{1,3}(\.\d{3})+$/.test(s.replace(/\s/g, ''))) return 'ambiguous'
  return parseDecimal(s)
}

export function parseQuantitySheet(rows: SheetCell[][]): { rows: ImportRow[]; errors: string[] } {
  const errors: string[] = []
  let header = -1
  let cols: Columns | null = null
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    cols = headerColumns(rows[i] ?? [])
    if (cols) {
      header = i
      break
    }
  }
  if (!cols) return { rows: [], errors: ['Không tìm thấy dòng tiêu đề có cột "Mã hiệu" và cột "Khối lượng"'] }

  const out: ImportRow[] = []
  let currentSection: string | null = null
  for (let i = header + 1; i < rows.length; i++) {
    const r = rows[i] ?? []
    const rowNo = i + 1
    if (isColumnNumberRow(r)) continue
    const codeRaw = r[cols.code]
    const code = typeof codeRaw === 'number' ? null : text(codeRaw)
    const name = cols.name !== undefined ? text(r[cols.name]) : null
    const sectionCell = cols.section !== undefined ? text(r[cols.section]) : null
    if (sectionCell) currentSection = sectionCell
    if (!code) {
      // Dòng tiêu đề nhóm (không mã, không khối lượng): lấy làm hạng mục khi tệp không có cột hạng mục
      const qty = readQuantity(r[cols.quantity])
      if (cols.section === undefined && qty === null) {
        const label = name ?? r.map(text).find((v) => v !== null && !/^[\dIVXivx.]+$/.test(v)) ?? null
        if (label) currentSection = label
      }
      continue
    }
    if (normalizeText(code).startsWith('ma hieu')) continue
    const q = readQuantity(r[cols.quantity])
    if (q === 'ambiguous') {
      errors.push(`Dòng ${rowNo} (${code}): khối lượng "${text(r[cols.quantity])}" không rõ dấu thập phân; ghi dạng số trong Excel hoặc dùng dấu phẩy thập phân`)
      continue
    }
    if (q === null || !(q > 0)) {
      errors.push(`Dòng ${rowNo} (${code}): khối lượng không hợp lệ (${text(r[cols.quantity]) ?? 'trống'})`)
      continue
    }
    out.push({
      row: rowNo,
      section: currentSection,
      code,
      name,
      unit: cols.unit !== undefined ? text(r[cols.unit]) : null,
      quantity: roundQuantity(q),
      note: cols.note !== undefined ? text(r[cols.note]) : null,
    })
  }
  if (!out.length && !errors.length) errors.push('Không có dòng nào có mã hiệu và khối lượng')
  if (out.length > IMPORT_MAX_ROWS) errors.push(`Tệp có ${out.length} dòng, tối đa ${IMPORT_MAX_ROWS} dòng mỗi lần nhập`)
  return { rows: out, errors }
}

export type NormOption = { id: string; code: string; unit: string; setCode: string }
export type QuoteItemOption = { id: string; code: string; name: string; unit: string; supplier: string | null }
export type MatchedRow = ImportRow & ({ kind: 'DINH_MUC'; normId: string } | { kind: 'BAO_GIA'; itemId: string })

/**
 * Ghép mã: ưu tiên mã định mức đã duyệt; không có thì tìm hạng mục báo giá đã duyệt theo mã tài nguyên,
 * mã "BG" (cách ghi trong file dự toán) thì tìm theo đúng tên. Đơn vị trên tệp (nếu có) phải trùng đơn vị định mức.
 */
export function matchImportRows(rows: ImportRow[], norms: NormOption[], items: QuoteItemOption[]): { matched: MatchedRow[]; errors: string[] } {
  const errors: string[] = []
  const matched: MatchedRow[] = []
  const key = (s: string) => s.trim().toUpperCase()
  for (const r of rows) {
    const where = `Dòng ${r.row} (${r.code})`
    const unitOk = (u: string) => !r.unit || normalizeUnit(r.unit) === normalizeUnit(u)
    const ns = norms.filter((n) => key(n.code) === key(r.code))
    if (ns.length > 1) {
      errors.push(`${where}: mã có trong nhiều bộ định mức (${ns.map((n) => n.setCode).join(', ')}); thêm tay dòng này`)
      continue
    }
    if (ns.length === 1) {
      if (!unitOk(ns[0].unit)) errors.push(`${where}: đơn vị trên tệp "${r.unit}" khác đơn vị định mức "${ns[0].unit}"`)
      else matched.push({ ...r, kind: 'DINH_MUC', normId: ns[0].id })
      continue
    }
    const byName = key(r.code) === 'BG'
    if (byName && !r.name) {
      errors.push(`${where}: dòng báo giá cần tên hạng mục để tìm trong báo giá đã duyệt`)
      continue
    }
    const is = byName ? items.filter((i) => normalizeText(i.name) === normalizeText(r.name ?? '')) : items.filter((i) => key(i.code) === key(r.code))
    if (is.length > 1) {
      errors.push(`${where}: có ${is.length} hạng mục báo giá trùng (${is.map((i) => i.supplier ?? i.code).join(', ')}); thêm tay dòng này`)
      continue
    }
    if (is.length === 1) {
      if (!unitOk(is[0].unit)) errors.push(`${where}: đơn vị trên tệp "${r.unit}" khác đơn vị báo giá "${is[0].unit}"`)
      else matched.push({ ...r, kind: 'BAO_GIA', itemId: is[0].id })
      continue
    }
    errors.push(byName ? `${where}: không có hạng mục báo giá đã duyệt tên "${r.name}"` : `${where}: chưa có mã định mức hoặc hạng mục báo giá đã duyệt`)
  }
  return { matched, errors }
}
