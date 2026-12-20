import type { CadBlock, CadInsert, CadModel, CadText } from '@/lib/rules/cad-analysis'
import { cleanMtext, decodeLatin1String } from '@/lib/rules/cad-text'

/**
 * Đọc bản vẽ DXF dạng chữ (ASCII). Nội dung đọc theo Latin-1 để giữ nguyên byte, rồi giải mã từng chuỗi
 * (UTF-8 với DXF từ bản 2007, TCVN3 với bản vẽ cũ).
 * Chỉ lấy khối (BLOCKS), ký hiệu chèn (INSERT, kể cả chèn dạng lưới) và chữ (TEXT, MTEXT) ở không gian mô hình.
 */
export function parseDxf(latin1: string): CadModel {
  if (latin1.startsWith('AutoCAD Binary DXF')) throw new Error('Tệp DXF dạng nhị phân chưa hỗ trợ. Lưu lại dạng DXF ASCII hoặc tải lên tệp DWG.')
  const lines = latin1.split(/\r?\n/)
  const blocks: Record<string, CadBlock> = {}
  const inserts: CadInsert[] = []
  const texts: CadText[] = []
  let version: string | undefined
  let section = ''
  let current: CadBlock | null = null
  let skipped = 0

  let i = 0
  const read = (): [number, string] | null => {
    if (i + 1 >= lines.length) return null
    const code = Number.parseInt(lines[i].trim(), 10)
    const value = lines[i + 1]
    i += 2
    return Number.isNaN(code) ? null : [code, value]
  }

  let pair = read()
  while (pair) {
    const [code, value] = pair
    if (code !== 0) {
      pair = read()
      continue
    }
    const type = value.trim()
    // Gom các cặp mã của thực thể đến mã 0 kế tiếp
    const props: [number, string][] = []
    pair = read()
    while (pair && pair[0] !== 0) {
      props.push(pair)
      pair = read()
    }
    const get = (c: number) => props.find((p) => p[0] === c)?.[1]
    const num = (c: number, d = 0) => {
      const v = get(c)
      const n = v === undefined ? NaN : Number.parseFloat(v)
      return Number.isFinite(n) ? n : d
    }
    if (type === 'SECTION') {
      section = (get(2) ?? '').trim()
      // Biến tiêu đề nằm liền sau "2 HEADER" trước mã 0 kế tiếp: 9 $ACADVER, 1 AC10xx
      const k = props.findIndex((p) => p[0] === 9 && p[1].trim() === '$ACADVER')
      if (section === 'HEADER' && k >= 0 && props[k + 1]) version = props[k + 1][1].trim()
      continue
    }
    if (type === 'ENDSEC') {
      section = ''
      continue
    }
    if (section === 'BLOCKS' && type === 'BLOCK') {
      const name = decodeLatin1String((get(2) ?? '').trim())
      current = { name, bx: num(10), by: num(20), inserts: [], others: 0 }
      continue
    }
    if (section === 'BLOCKS' && type === 'ENDBLK') {
      if (current) {
        const lower = current.name.toLowerCase()
        if (lower !== '*model_space' && !lower.startsWith('*paper_space')) blocks[current.name] = current
      }
      current = null
      continue
    }
    const paper = get(67)?.trim() === '1'
    if (type === 'INSERT') {
      const ins: CadInsert = {
        block: decodeLatin1String((get(2) ?? '').trim()),
        layer: decodeLatin1String((get(8) ?? '0').trim()),
        x: num(10),
        y: num(20),
        sx: num(41, 1) || 1,
        sy: num(42, 1) || 1,
        rot: (num(50) * Math.PI) / 180,
        n: Math.max(1, num(70, 1)) * Math.max(1, num(71, 1)),
      }
      if (section === 'BLOCKS' && current) current.inserts.push(ins)
      else if (section === 'ENTITIES' && !paper) inserts.push(ins)
      continue
    }
    if (section === 'BLOCKS' && current) {
      if (type !== 'ATTRIB' && type !== 'SEQEND' && type !== 'ATTDEF') current.others++
      continue
    }
    if (section === 'ENTITIES' && !paper && (type === 'TEXT' || type === 'MTEXT')) {
      const raw = type === 'MTEXT' ? props.filter((p) => p[0] === 3).map((p) => p[1]).join('') + (get(1) ?? '') : (get(1) ?? '')
      const text = cleanMtext(decodeLatin1String(raw))
      if (text) texts.push({ text, x: num(10), y: num(20), h: num(40) })
    }
  }
  for (const ins of inserts) if (!blocks[ins.block]) skipped++
  return { format: 'DXF', version, inserts: inserts.filter((x) => blocks[x.block]), texts, blocks, skipped }
}
