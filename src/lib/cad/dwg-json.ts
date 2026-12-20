import { createReadStream } from 'node:fs'
import type { CadBlock, CadInsert, CadModel, CadText } from '@/lib/rules/cad-analysis'
import { type CadEncoding, cleanMtext, decodeCadText, decodeLatin1String, fontEncoding } from '@/lib/rules/cad-text'

/**
 * Đọc tệp JSON do LibreDWG (dwgread -O JSON) xuất từ bản vẽ DWG.
 *
 * Tệp rất lớn (bản vẽ Dốc Đá Trắng 131-186 MB) nên đọc theo luồng: chỉ tách từng đối tượng trong mảng
 * "OBJECTS" rồi phân tích các loại cần dùng (INSERT, MINSERT, TEXT, MTEXT, BLOCK_HEADER, LAYER, STYLE).
 * Chuỗi có thể chứa byte TCVN3 hoặc Latin-1 không phải UTF-8 nên đọc theo Latin-1 rồi giải mã lại từng chuỗi;
 * chữ TEXT/MTEXT giải mã theo phông của kiểu chữ (STYLE) và mã đổi phông trong MTEXT.
 *
 * Mã xử lý (handle) trong tệp có thể trùng giữa các loại đối tượng, nên tra cứu theo từng loại riêng.
 */

type Ref = number[] | undefined
type RawInsert = { h: number; bh: number; layer: number; x: number; y: number; sx: number; sy: number; rot: number; mode: number; n: number }
type RawBlock = { h: number; name: string; bx: number; by: number; entities: number[]; anonymous: boolean }

const WANTED = /"(entity|object)": "(INSERT|MINSERT|TEXT|MTEXT|BLOCK_HEADER|LAYER|STYLE)"/

const handleOf = (r: Ref) => (Array.isArray(r) && r.length ? Number(r[r.length - 1]) : 0)

export async function parseDwgJson(path: string): Promise<CadModel> {
  const layers = new Map<number, string>()
  const blocks = new Map<number, RawBlock>()
  const inserts: RawInsert[] = []
  const rawTexts: { raw: string; style: number; x: number; y: number; h: number }[] = []
  const styles = new Map<number, CadEncoding>()
  let version: string | undefined
  let skipped = 0

  const handle = (src: string) => {
    const head = src.slice(0, 240)
    const m = WANTED.exec(head)
    if (!m) return
    let o: Record<string, unknown>
    try {
      o = JSON.parse(src)
    } catch {
      try {
        o = JSON.parse(src.replace(/(?<=[:,[]\s*)-?(nan|inf)\b/gi, '0'))
      } catch {
        skipped++
        return
      }
    }
    const kind = m[2]
    if (kind === 'STYLE') {
      styles.set(handleOf(o.handle as Ref), fontEncoding(String(o.font_file ?? '')))
    } else if (kind === 'LAYER') {
      layers.set(handleOf(o.handle as Ref), decodeLatin1String(String(o.name ?? '')))
    } else if (kind === 'BLOCK_HEADER') {
      const base = (o.base_pt as number[] | undefined) ?? [0, 0]
      blocks.set(handleOf(o.handle as Ref), {
        h: handleOf(o.handle as Ref),
        name: decodeLatin1String(String(o.name ?? '')),
        bx: Number(base[0]) || 0,
        by: Number(base[1]) || 0,
        entities: ((o.entities as Ref[] | undefined) ?? []).map(handleOf),
        anonymous: Number(o.anonymous) === 1,
      })
    } else if (kind === 'INSERT' || kind === 'MINSERT') {
      const p = (o.ins_pt as number[] | undefined) ?? [0, 0]
      const sc = (o.scale as number[] | undefined) ?? [1, 1]
      const n = kind === 'MINSERT' ? Math.max(1, Number(o.num_cols) || 1) * Math.max(1, Number(o.num_rows) || 1) : 1
      inserts.push({
        h: handleOf(o.handle as Ref),
        bh: handleOf(o.block_header as Ref),
        layer: handleOf(o.layer as Ref),
        x: Number(p[0]) || 0,
        y: Number(p[1]) || 0,
        sx: Number(sc[0]) || 1,
        sy: Number(sc[1]) || 1,
        rot: Number(o.rotation) || 0,
        mode: Number(o.entmode),
        n,
      })
    } else if (Number(o.entmode) === 2) {
      const raw = String((kind === 'TEXT' ? o.text_value : o.text) ?? '')
      const p = (o.ins_pt as number[] | undefined) ?? [0, 0]
      if (raw) rawTexts.push({ raw, style: handleOf(o.style as Ref), x: Number(p[0]) || 0, y: Number(p[1]) || 0, h: Number(kind === 'TEXT' ? o.height : o.text_height) || 0 })
    }
  }

  await scanObjects(path, handle, (v) => (version = v))

  // Giải mã chữ sau khi đã có đủ kiểu chữ (STYLE có thể nằm sau chữ trong tệp)
  const texts: CadText[] = []
  for (const t of rawTexts) {
    const text = cleanMtext(decodeCadText(t.raw, styles.get(t.style) ?? null))
    if (text) texts.push({ text, x: t.x, y: t.y, h: t.h })
  }

  // Tên khối: khối ẩn danh (*U, *D...) đặt thêm mã để không trùng
  const blockName = (b: RawBlock) => (b.anonymous || b.name.startsWith('*') ? `${b.name || '*'}#${b.h}` : b.name)
  const layerName = (h: number) => layers.get(h) ?? '0'
  const insertByHandle = new Map<number, RawInsert>()
  for (const i of inserts) if (i.mode !== 2 || !insertByHandle.has(i.h)) insertByHandle.set(i.h, i)
  const toInsert = (i: RawInsert, b: RawBlock): CadInsert => ({ block: blockName(b), layer: layerName(i.layer), x: i.x, y: i.y, sx: i.sx, sy: i.sy, rot: i.rot, n: i.n })

  const outBlocks: Record<string, CadBlock> = {}
  for (const b of blocks.values()) {
    const lower = b.name.toLowerCase()
    if (lower === '*model_space' || lower.startsWith('*paper_space')) continue
    const children: CadInsert[] = []
    for (const h of b.entities) {
      const i = insertByHandle.get(h)
      const cb = i && i.mode === 0 ? blocks.get(i.bh) : undefined
      if (i && cb) children.push(toInsert(i, cb))
    }
    outBlocks[blockName(b)] = { name: blockName(b), bx: b.bx, by: b.by, inserts: children, others: Math.max(0, b.entities.length - children.length) }
  }

  const modelInserts: CadInsert[] = []
  for (const i of inserts) {
    if (i.mode !== 2) continue
    const b = blocks.get(i.bh)
    if (!b) {
      skipped++
      continue
    }
    modelInserts.push(toInsert(i, b))
  }
  return { format: 'DWG', version, inserts: modelInserts, texts, blocks: outBlocks, skipped }
}

/**
 * Quét tệp JSON theo byte: theo dõi độ sâu ngoặc ngoài chuỗi; mỗi đối tượng ở cấp 3 trong mảng "OBJECTS"
 * được gửi cho hàm xử lý dưới dạng chuỗi Latin-1.
 */
async function scanObjects(path: string, onObject: (src: string) => void, onVersion: (v: string) => void): Promise<void> {
  let depth = 0
  let inString = false
  let escape = false
  let keyBytes: number[] | null = null
  let lastKey = ''
  let inObjects = false
  let parts: Buffer[] = []
  let capturing = false
  let headerSeen = 0
  let headerBuf = ''

  const stream = createReadStream(path, { highWaterMark: 4 * 1024 * 1024 })
  for await (const chunk of stream as AsyncIterable<Buffer>) {
    if (headerSeen < 400) {
      headerBuf += chunk.subarray(0, 400).toString('latin1')
      headerSeen = 400
      const v = /"version":\s*"([^"]+)"/.exec(headerBuf)
      if (v) onVersion(v[1])
    }
    let start = capturing ? 0 : -1
    for (let i = 0; i < chunk.length; i++) {
      const c = chunk[i]
      if (inString) {
        if (escape) escape = false
        else if (c === 0x5c) escape = true
        else if (c === 0x22) {
          inString = false
          if (keyBytes) {
            lastKey = Buffer.from(keyBytes).toString('latin1')
            keyBytes = null
          }
        } else if (keyBytes && keyBytes.length < 64) keyBytes.push(c)
        continue
      }
      if (c === 0x22) {
        inString = true
        if (depth === 1) keyBytes = []
      } else if (c === 0x7b || c === 0x5b) {
        if (depth === 1 && c === 0x5b) inObjects = lastKey === 'OBJECTS'
        depth++
        if (inObjects && depth === 3 && c === 0x7b) {
          capturing = true
          start = i
          parts = []
        }
      } else if (c === 0x7d || c === 0x5d) {
        depth--
        if (capturing && depth === 2) {
          parts.push(chunk.subarray(start, i + 1))
          onObject(Buffer.concat(parts).toString('latin1'))
          parts = []
          capturing = false
          start = -1
        }
        if (depth === 1) inObjects = false
      }
    }
    if (capturing) parts.push(Buffer.from(chunk.subarray(start < 0 ? 0 : start)))
  }
}
