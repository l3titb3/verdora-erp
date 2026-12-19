import { unescapeXml, unzip } from './ooxml'

/**
 * Đọc trang tính đầu tiên của tệp Excel (.xlsx) thành bảng ô, không cần thư viện ngoài.
 * Ô số trả về number (giá trị lưu trong tệp, gồm kết quả công thức đã tính); ô chữ trả về string; ô lỗi (#REF!...) trả về chuỗi lỗi.
 */
export type ReadCell = string | number | null

const MAX_ROWS = 5000
const MAX_COLS = 60

function colIndex(ref: string): number {
  const letters = /^[A-Z]+/.exec(ref)?.[0] ?? 'A'
  let n = 0
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n - 1
}

/** Ghép chữ của một chuỗi (bỏ phần phiên âm rPh) */
function textOf(xml: string): string {
  const clean = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '')
  let s = ''
  for (const m of clean.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g)) s += m[1] ?? ''
  return unescapeXml(s)
}

function attr(tag: string, name: string): string | null {
  const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag)
  return m ? unescapeXml(m[1]) : null
}

export function readXlsxFirstSheet(buf: Buffer): ReadCell[][] {
  const files = unzip(buf, (n) => n === 'xl/workbook.xml' || n === 'xl/_rels/workbook.xml.rels' || n === 'xl/sharedStrings.xml' || n.startsWith('xl/worksheets/'))
  const workbook = files.get('xl/workbook.xml')?.toString('utf8')
  if (!workbook) throw new Error('Không tìm thấy nội dung bảng tính trong tệp')
  const firstSheet = /<sheet\b[^>]*>/.exec(workbook)?.[0]
  const rid = firstSheet ? (attr(firstSheet, 'r:id') ?? attr(firstSheet, 'id')) : null
  let path = 'xl/worksheets/sheet1.xml'
  const rels = files.get('xl/_rels/workbook.xml.rels')?.toString('utf8')
  if (rid && rels) {
    for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
      if (attr(m[0], 'Id') === rid) {
        const target = attr(m[0], 'Target') ?? ''
        path = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`
      }
    }
  }
  const sheet = files.get(path)?.toString('utf8')
  if (!sheet) throw new Error('Không đọc được trang tính đầu tiên')

  const shared: string[] = []
  const sst = files.get('xl/sharedStrings.xml')?.toString('utf8')
  if (sst) for (const m of sst.matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)) shared.push(m[1] ? textOf(m[1]) : '')

  const rows: ReadCell[][] = []
  for (const rm of sheet.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
    const r = Number(attr(rm[1], 'r') ?? rows.length + 1) - 1
    if (r >= MAX_ROWS) throw new Error(`Tệp quá ${MAX_ROWS} dòng`)
    const row: ReadCell[] = []
    for (const cm of rm[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = attr(cm[1], 'r')
      const c = ref ? colIndex(ref) : row.length
      if (c >= MAX_COLS) continue
      const t = attr(cm[1], 't')
      const body = cm[2] ?? ''
      const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1]
      let value: ReadCell = null
      if (t === 's') value = v !== undefined ? (shared[Number(v)] ?? '') : null
      else if (t === 'inlineStr') value = textOf(/<is>([\s\S]*?)<\/is>/.exec(body)?.[1] ?? '')
      else if (t === 'str' || t === 'e') value = v !== undefined ? unescapeXml(v) : null
      else if (t === 'b') value = v === '1' ? 'TRUE' : 'FALSE'
      else if (v !== undefined) {
        const n = Number(v)
        value = Number.isFinite(n) ? n : unescapeXml(v)
      }
      row[c] = value
    }
    for (let i = 0; i < row.length; i++) if (row[i] === undefined) row[i] = null
    rows[r] = row
  }
  for (let i = 0; i < rows.length; i++) if (!rows[i]) rows[i] = []
  return rows
}

/** Bảng dán từ Excel (tách dòng, tách cột bằng phím Tab; nếu không có Tab thì tách bằng dấu |) */
export function rowsFromPastedText(text: string): ReadCell[][] {
  return text
    .split(/\r?\n/)
    .map((line) => (line.includes('\t') ? line.split('\t') : line.split('|')).map((c) => (c.trim() === '' ? null : c.trim())))
}
