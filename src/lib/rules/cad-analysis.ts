import { buildDictionary, isGenericPlantName, isNotPlantName, matchPlantName, plantInText } from './cad-plants'
import { capitalize, normalizeName } from './cad-text'

/**
 * Đọc mặt bằng cây xanh 2D (Ken chốt 20/12/2026): đếm ký hiệu cây trong không gian mô hình,
 * tự tách từng bản vẽ (khu vực) trong file, tự nhận bảng ký hiệu, tự phân loại ký hiệu theo bảng ký hiệu,
 * tên khối, tên lớp và ghi chú gần ký hiệu. Ký hiệu không chắc thì đánh dấu để người lập xác nhận, không gán bừa.
 */

export type CadInsert = { block: string; layer: string; x: number; y: number; sx: number; sy: number; rot: number; n: number }
export type CadText = { text: string; x: number; y: number; h: number }
export type CadBlock = { name: string; bx: number; by: number; inserts: CadInsert[]; others: number }
export type CadModel = { format: 'DWG' | 'DXF'; version?: string; inserts: CadInsert[]; texts: CadText[]; blocks: Record<string, CadBlock>; skipped: number }

export type SymbolSource = 'BANG_KY_HIEU' | 'TEN_KY_HIEU' | 'TEN_LOP' | 'GHI_CHU_GAN' | 'AI'
export type SymbolConfidence = 'CHAC' | 'CAN_XAC_NHAN' | 'CHUA_NHAN_RA' | 'KHONG_PHAI_CAY'
export type AreaKind = 'BAN_VE' | 'CHI_TIET' | 'NHO' | 'BANG_KY_HIEU' | 'GOC_TOA_DO'

export type CadArea = {
  key: string
  title: string
  kind: AreaKind
  selected: boolean
  bbox: [number, number, number, number]
  count: number
}

export type CadSymbolResult = {
  key: string
  block: string
  parent: string | null
  layers: string[]
  areaCounts: Record<string, number>
  legendCount: number
  suggestedName: string | null
  source: SymbolSource | null
  confidence: SymbolConfidence
  note: string | null
  evidence: { legend?: string; nearTexts?: string[]; candidates?: string[] }
}

export type CadPreview = { areas: Record<string, { bbox: [number, number, number, number]; points: [number, number, number][] }>; symbols: string[] }

export type CadAnalysis = { areas: CadArea[]; symbols: CadSymbolResult[]; preview: CadPreview; stats: { inserts: number; texts: number; expanded: number; skipped: number; ignored: { block: string; count: number }[] } }

type Occ = { key: string; block: string; layer: string; x: number; y: number; n: number; parent: string | null; legend: boolean }

const MAX_DEPTH = 4
const PREVIEW_POINTS = 2500

export const isAnonymousBlock = (name: string) => name.startsWith('*')

/** Khóa của một ký hiệu: khối ẩn danh (*U, khối động) gộp theo lớp */
function symbolKey(block: string, layer: string, parent: string | null): string {
  const b = isAnonymousBlock(block) ? `(khối ẩn danh)@${layer}` : block
  return parent ? `${parent} > ${b}` : b
}

export function displayBlock(block: string): string {
  return isAnonymousBlock(block) ? 'Khối ẩn danh' : block
}

/** Khoảng cách gần nhất trung vị (lấy mẫu) để chọn bán kính gom khu vực và tìm ghi chú */
function medianSpacing(pts: { x: number; y: number }[]): number {
  if (pts.length < 2) return 1
  const step = Math.max(1, Math.floor(pts.length / 400))
  const sample = pts.filter((_, i) => i % step === 0)
  const sorted = [...pts].sort((a, b) => a.x - b.x)
  const xs = sorted.map((p) => p.x)
  const lower = (v: number) => {
    let lo = 0
    let hi = xs.length
    while (lo < hi) {
      const m = (lo + hi) >> 1
      if (xs[m] < v) lo = m + 1
      else hi = m
    }
    return lo
  }
  const ds: number[] = []
  for (const p of sample) {
    let best = Infinity
    const i = lower(p.x)
    // Quét hai phía theo trục x cho đến khi chênh lệch x lớn hơn khoảng cách tốt nhất
    for (let j = i; j < sorted.length && sorted[j].x - p.x < best; j++) {
      const q = sorted[j]
      const d = Math.hypot(q.x - p.x, q.y - p.y)
      if (d > 1e-9 && d < best) best = d
    }
    for (let j = i - 1; j >= 0 && p.x - sorted[j].x < best; j--) {
      const q = sorted[j]
      const d = Math.hypot(q.x - p.x, q.y - p.y)
      if (d > 1e-9 && d < best) best = d
    }
    if (best < Infinity) ds.push(best)
  }
  ds.sort((a, b) => a - b)
  return ds.length ? Math.max(ds[Math.floor(ds.length / 2)], 1e-6) : 1
}

/** Gom điểm thành khu vực: lưới ô vuông, các ô kề nhau thuộc cùng khu vực */
function cluster(pts: { x: number; y: number }[], cell: number): number[] {
  const cells = new Map<string, number[]>()
  pts.forEach((p, i) => {
    const k = `${Math.floor(p.x / cell)},${Math.floor(p.y / cell)}`
    const a = cells.get(k)
    if (a) a.push(i)
    else cells.set(k, [i])
  })
  const label = new Array<number>(pts.length).fill(-1)
  const seen = new Set<string>()
  let next = 0
  for (const start of cells.keys()) {
    if (seen.has(start)) continue
    const stack = [start]
    seen.add(start)
    while (stack.length) {
      const c = stack.pop()!
      for (const i of cells.get(c)!) label[i] = next
      const [cx, cy] = c.split(',').map(Number)
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++) {
          const k = `${cx + dx},${cy + dy}`
          if (cells.has(k) && !seen.has(k)) {
            seen.add(k)
            stack.push(k)
          }
        }
    }
    next++
  }
  return label
}

/** Hình chi tiết, mặt cắt, mặt đứng: phóng to một đoạn của mặt bằng, đếm chung sẽ trùng */
const DETAIL_TITLE = /\b(chi tiet|mat cat|mat dung|trac doc|cat ngang|detail|section)\b/

const LEGEND_HEADER = /\b(ky hieu|chu thich|chu giai|legend|bang ky hieu)\b/

/**
 * Bảng ký hiệu: dưới dòng tiêu đề "Ký hiệu", "Chú thích"..., mỗi hàng có một ký hiệu và chữ ghi tên ở bên phải.
 * Trả về chỉ số các ký hiệu mẫu và nhãn chữ của từng ký hiệu.
 */
function findLegend(inserts: CadInsert[], texts: CadText[]): { samples: Set<number>; labels: Map<string, string> } {
  const samples = new Set<number>()
  const labels = new Map<string, string>()
  const heights = texts.map((t) => t.h).filter((h) => h > 0).sort((a, b) => a - b)
  const medianH = heights.length ? heights[Math.floor(heights.length / 2)] : 1
  for (const head of texts) {
    if (!LEGEND_HEADER.test(normalizeName(head.text)) || head.text.length > 40) continue
    const h = head.h > 0 ? head.h : medianH
    const inZone = (x: number, y: number, right: number) => x >= head.x - 15 * h && x <= head.x + right * h && y <= head.y + 3 * h && y >= head.y - 150 * h
    const zone = inserts.map((s, i) => ({ s, i })).filter(({ s }) => inZone(s.x, s.y, 40))
    if (zone.length < 2) continue
    // Các ký hiệu mẫu xếp thẳng một cột: lấy cột đông nhất, bỏ ký hiệu lạc ngoài cột
    const byCol = new Map<number, typeof zone>()
    for (const c of zone) pushTo(byCol, Math.round(c.s.x / (2 * h)), c)
    const colKey = [...byCol.entries()].sort((a, b) => b[1].length - a[1].length)[0][0]
    const cand = zone.filter((c) => Math.abs(Math.round(c.s.x / (2 * h)) - colKey) <= 1)
    if (cand.length < 2) continue
    const ys = cand.map((c) => c.s.y).sort((a, b) => b - a)
    const pitches = ys.slice(1).map((y, k) => ys[k] - y).filter((d) => d > 0).sort((a, b) => a - b)
    const pitch = pitches.length ? pitches[Math.floor(pitches.length / 2)] : Infinity
    const assigned = new Map<number, CadText[]>()
    for (const t of texts) {
      if (t === head || !inZone(t.x, t.y, 200) || !/\p{L}/u.test(t.text)) continue
      const th = t.h > 0 ? t.h : h
      const maxDy = Math.min(3 * Math.max(th, h * 0.5), 0.6 * pitch)
      let best: { i: number; d: number } | null = null
      for (const { s, i } of cand) {
        if (s.x >= t.x || t.x - s.x > 40 * h) continue
        const d = Math.abs(t.y - s.y)
        if (d <= maxDy && (!best || d < best.d)) best = { i, d }
      }
      if (best) pushTo(assigned, best.i, t)
    }
    if (assigned.size < 2) continue
    for (const [i, ts] of assigned) {
      samples.add(i)
      const label = ts
        .sort((a, b) => b.y - a.y)
        .map((t) => t.text)
        .join(' ')
        .trim()
      const block = inserts[i].block
      if (!labels.has(block) && !isAnonymousBlock(block)) labels.set(block, label)
    }
  }
  return { samples, labels }
}

/** Tên cây từ nhãn bảng ký hiệu: "cây bóng mát vỉa hè (xoài)" -> "Xoài - cây bóng mát vỉa hè" */
export function nameFromLegendLabel(label: string, dict: ReturnType<typeof buildDictionary>): string {
  const paren = label.match(/\(([^()]*\p{L}[^()]*)\)/u)
  if (paren) {
    const inner = paren[1].trim()
    const outside = label.replace(paren[0], ' ').replace(/\s+/g, ' ').replace(/[:\-–]+$/, '').trim()
    const known = plantInText(inner, dict)
    const name = known && normalizeName(known) === normalizeName(inner) ? known : capitalize(inner)
    return outside ? `${name} - ${outside.toLowerCase()}` : name
  }
  const known = plantInText(label, dict)
  return known ?? capitalize(label.replace(/^(ký hiệu|kh)\s*[:\-]?\s*/i, ''))
}

/** Tâm cụm điểm gần gốc tọa độ trong khi phần lớn bản vẽ đặt ở tọa độ thật (VN2000...) */
function nearOrigin(bbox: [number, number, number, number], typical: number): boolean {
  const cx = (bbox[0] + bbox[2]) / 2
  const cy = (bbox[1] + bbox[3]) / 2
  return typical > 10000 && Math.hypot(cx, cy) < typical * 0.001
}

export function analyzeCad(model: CadModel, opts: { extraNames?: string[] } = {}): CadAnalysis {
  const dict = buildDictionary(opts.extraNames)
  const { samples, labels } = findLegend(model.inserts, model.texts)

  // Phân loại theo tên khối (bảng ký hiệu trước, rồi tên khối)
  const nameMatchCache = new Map<string, ReturnType<typeof matchPlantName>>()
  const blockMatch = (b: string) => {
    if (!nameMatchCache.has(b)) nameMatchCache.set(b, isAnonymousBlock(b) ? null : matchPlantName(b, dict))
    return nameMatchCache.get(b)!
  }

  // Ký hiệu chắc chắn không phải cây (mũi tên, kích thước, khung tên, cao độ...): không đếm, chỉ thống kê
  const notPlant = (b: string, layer: string) =>
    !labels.has(b) && (isAnonymousBlock(b) ? isNotPlantName(layer) && !matchPlantName(layer, dict) : isNotPlantName(b) && !blockMatch(b))
  // Khối có tên cây (bảng ký hiệu hoặc tên khối khớp từ điển)
  const plantLike = (b: string) => labels.has(b) || (!isAnonymousBlock(b) && !isNotPlantName(b) && !!blockMatch(b))
  // Khối chứa (đệ quy) ít nhất một khối con có tên cây: nhóm cây gộp trong một khối
  const containsCache = new Map<string, boolean>()
  const containsPlant = (b: string, depth = 0): boolean => {
    if (containsCache.has(b)) return containsCache.get(b)!
    containsCache.set(b, false)
    const blk = model.blocks[b]
    const yes = !!blk && depth < MAX_DEPTH && blk.inserts.some((c) => plantLike(c.block) || containsPlant(c.block, depth + 1))
    containsCache.set(b, yes)
    return yes
  }

  const occ: Occ[] = []
  const ignored = new Map<string, number>()
  let expanded = 0
  const push = (ins: CadInsert, x: number, y: number, n: number, parent: string | null, legend: boolean, depth: number, sx: number, sy: number, rot: number) => {
    if (notPlant(ins.block, ins.layer)) {
      const k = symbolKey(ins.block, ins.layer, null)
      ignored.set(k, (ignored.get(k) ?? 0) + n)
      return
    }
    const blk = model.blocks[ins.block]
    // Chỉ bung khối không có tên cây nhưng bên trong có khối cây; khối con không phải cây thì bỏ
    if (!legend && blk && depth < MAX_DEPTH && !plantLike(ins.block) && containsPlant(ins.block)) {
      expanded++
      const cos = Math.cos(rot)
      const sin = Math.sin(rot)
      for (const c of blk.inserts) {
        if (!plantLike(c.block) && !containsPlant(c.block)) continue
        const lx = (c.x - blk.bx) * sx
        const ly = (c.y - blk.by) * sy
        const cx = x + lx * cos - ly * sin
        const cy = y + lx * sin + ly * cos
        push(c, cx, cy, n * c.n, parent ?? displayBlock(ins.block), false, depth + 1, sx * c.sx, sy * c.sy, rot + c.rot)
      }
      return
    }
    occ.push({ key: symbolKey(ins.block, ins.layer, depth ? parent : null), block: ins.block, layer: ins.layer, x, y, n, parent: depth ? parent : null, legend })
  }
  model.inserts.forEach((ins, i) => push(ins, ins.x, ins.y, ins.n, null, samples.has(i), 0, ins.sx || 1, ins.sy || 1, ins.rot || 0))

  // Khu vực: gom theo khoảng cách (20 lần khoảng cách trung vị giữa các ký hiệu)
  const spacing = medianSpacing(occ)
  const cell = spacing * 20
  const labelOf = cluster(occ, cell)
  const groups = new Map<number, number[]>()
  labelOf.forEach((l, i) => pushTo(groups, l, i))
  const radii = occ.map((o) => Math.hypot(o.x, o.y)).sort((a, b) => a - b)
  const typical = radii.length ? radii[Math.floor(radii.length / 2)] : 0
  const ordered = [...groups.entries()].sort((a, b) => b[1].length - a[1].length)
  // Khu vực rất ít ký hiệu so với khu vực lớn nhất: thường là hình chi tiết, mặt cắt; không chọn sẵn
  const biggest = ordered.length ? ordered[0][1].reduce((sum, i) => sum + occ[i].n, 0) : 0
  const smallLimit = Math.max(5, Math.ceil(biggest * 0.01))
  const areaOf = new Array<string>(occ.length)
  const areas: CadArea[] = []
  ordered.forEach(([, idx], k) => {
    const key = `KV${k + 1}`
    let x0 = Infinity
    let y0 = Infinity
    let x1 = -Infinity
    let y1 = -Infinity
    let legendN = 0
    let count = 0
    for (const i of idx) {
      const o = occ[i]
      areaOf[i] = key
      x0 = Math.min(x0, o.x)
      y0 = Math.min(y0, o.y)
      x1 = Math.max(x1, o.x)
      y1 = Math.max(y1, o.y)
      count += o.n
      if (o.legend) legendN++
    }
    const bbox: [number, number, number, number] = [x0, y0, x1, y1]
    const title = areaTitle(bbox, model.texts, spacing, k + 1)
    const kind: AreaKind =
      legendN * 2 >= idx.length
        ? 'BANG_KY_HIEU'
        : nearOrigin(bbox, typical)
          ? 'GOC_TOA_DO'
          : count < smallLimit
            ? 'NHO'
            : DETAIL_TITLE.test(normalizeName(title))
              ? 'CHI_TIET'
              : 'BAN_VE'
    // Mặc định chỉ chọn bản vẽ lớn nhất; khu vực khác người lập tự tick nếu thuộc phạm vi (tránh đếm trùng, đếm thừa)
    areas.push({ key, title, kind, selected: kind === 'BAN_VE' && !areas.some((a) => a.kind === 'BAN_VE'), bbox, count })
  })

  // Chỉ mục chữ theo lưới để tìm ghi chú gần ký hiệu
  const radius = spacing * 15
  const textGrid = new Map<string, CadText[]>()
  for (const t of model.texts) {
    const k = `${Math.floor(t.x / radius)},${Math.floor(t.y / radius)}`
    pushTo(textGrid, k, t)
  }
  const nearestTexts = (x: number, y: number) => {
    const cx = Math.floor(x / radius)
    const cy = Math.floor(y / radius)
    const out: { t: CadText; d: number }[] = []
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (const t of textGrid.get(`${cx + dx},${cy + dy}`) ?? []) {
          const d = Math.hypot(t.x - x, t.y - y)
          if (d <= radius) out.push({ t, d })
        }
    return out.sort((a, b) => a.d - b.d)
  }

  // Gom theo ký hiệu
  const bySymbol = new Map<string, number[]>()
  occ.forEach((o, i) => pushTo(bySymbol, o.key, i))
  const symbols: CadSymbolResult[] = []
  for (const [key, idx] of bySymbol) {
    const first = occ[idx[0]]
    const areaCounts: Record<string, number> = {}
    const layerCount = new Map<string, number>()
    let legendCount = 0
    for (const i of idx) {
      const o = occ[i]
      layerCount.set(o.layer, (layerCount.get(o.layer) ?? 0) + o.n)
      if (o.legend) legendCount += o.n
      else areaCounts[areaOf[i]] = (areaCounts[areaOf[i]] ?? 0) + o.n
    }
    const layers = [...layerCount.entries()].sort((a, b) => b[1] - a[1]).map(([l]) => l)
    const res = classify(first.block, layers, labels.get(first.block) ?? null, dict)
    // Ghi chú gần ký hiệu: tên cây được nhắc trong dòng chữ gần nhất (lấy mẫu tối đa 300 vị trí)
    const plotted = idx.filter((i) => !occ[i].legend)
    const step = Math.max(1, Math.floor(plotted.length / 300))
    const votes = new Map<string, number>()
    const near = new Map<string, number>()
    let sampled = 0
    for (let j = 0; j < plotted.length; j += step) {
      const o = occ[plotted[j]]
      sampled++
      const ts = nearestTexts(o.x, o.y)
      for (const { t } of ts.slice(0, 3)) near.set(t.text, (near.get(t.text) ?? 0) + 1)
      const hit = ts.map(({ t }) => plantInText(t.text, dict)).find(Boolean)
      if (hit) votes.set(hit, (votes.get(hit) ?? 0) + 1)
    }
    const nearTexts = [...near.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([t]) => t.slice(0, 120))
    const top = [...votes.entries()].sort((a, b) => b[1] - a[1])
    if (top.length && res.confidence !== 'CHAC' && res.confidence !== 'KHONG_PHAI_CAY') {
      const [name, v] = top[0]
      const second = top[1]?.[1] ?? 0
      if (v >= 3 && v >= sampled * 0.4 && second < v * 0.6) {
        if (!res.suggestedName && !res.evidence.candidates?.length) {
          res.suggestedName = name
          res.source = 'GHI_CHU_GAN'
          res.confidence = 'CAN_XAC_NHAN'
          res.note = `Ghi chú gần ký hiệu nhắc "${name}" (${v}/${sampled} vị trí lấy mẫu). Cần xác nhận.`
        } else if (!res.suggestedName) {
          res.note = `${res.note ?? ''} Lưu ý: ghi chú gần ký hiệu ghi "${name}".`.trim()
        } else if (normalizeName(res.suggestedName).startsWith(normalizeName(name)) || normalizeName(name).startsWith(normalizeName(res.suggestedName))) {
          res.note = `${res.note ?? ''} Ghi chú gần ký hiệu cũng ghi "${name}".`.trim()
        } else {
          res.note = `${res.note ?? ''} Lưu ý: ghi chú gần ký hiệu lại ghi "${name}".`.trim()
          if (res.confidence === 'CHUA_NHAN_RA') res.confidence = 'CAN_XAC_NHAN'
        }
      }
    }
    symbols.push({ key, block: first.block, parent: first.parent, layers: layers.slice(0, 5), areaCounts, legendCount, ...res, evidence: { ...res.evidence, nearTexts } })
  }
  symbols.sort((a, b) => total(b) - total(a))

  // Hình xem trước: điểm của từng khu vực, mã màu theo 10 ký hiệu nhiều nhất
  const topSymbols = symbols.filter((s) => s.confidence !== 'KHONG_PHAI_CAY').slice(0, 10).map((s) => s.key)
  const colorIdx = new Map(topSymbols.map((k, i) => [k, i]))
  const preview: CadPreview = { areas: {}, symbols: topSymbols }
  const stride = Math.max(1, Math.ceil(occ.length / PREVIEW_POINTS))
  for (const a of areas) preview.areas[a.key] = { bbox: a.bbox, points: [] }
  occ.forEach((o, i) => {
    if (i % stride && !o.legend) return
    preview.areas[areaOf[i]].points.push([round2(o.x), round2(o.y), colorIdx.get(o.key) ?? -1])
  })

  return { areas, symbols, preview, stats: {
      inserts: model.inserts.length,
      texts: model.texts.length,
      expanded,
      skipped: model.skipped,
      ignored: [...ignored.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([block, count]) => ({ block, count })),
    },
  }
}

function pushTo<K, V>(m: Map<K, V[]>, k: K, v: V) {
  const a = m.get(k)
  if (a) a.push(v)
  else m.set(k, [v])
}

const round2 = (n: number) => Math.round(n * 100) / 100
const total = (s: CadSymbolResult) => Object.values(s.areaCounts).reduce((a, b) => a + b, 0)

/** Tên khu vực: dòng chữ cao nhất trong khu vực (thường là tên bản vẽ hoặc tên tuyến) */
function areaTitle(bbox: [number, number, number, number], texts: CadText[], spacing: number, no: number): string {
  const pad = Math.max(spacing * 5, (bbox[2] - bbox[0] + bbox[3] - bbox[1]) * 0.05)
  let best: CadText | null = null
  for (const t of texts) {
    if (t.x < bbox[0] - pad || t.x > bbox[2] + pad || t.y < bbox[1] - pad || t.y > bbox[3] + pad) continue
    if (!/\p{L}{2}/u.test(t.text) || t.text.length > 120) continue
    if (!best || t.h > best.h) best = t
  }
  return best ? `Khu vực ${no}: ${best.text.slice(0, 80)}` : `Khu vực ${no}`
}

/** Phân loại một ký hiệu: bảng ký hiệu > tên khối > tên lớp; có mâu thuẫn thì hạ xuống "cần xác nhận" */
function classify(
  block: string,
  layers: string[],
  legendLabel: string | null,
  dict: ReturnType<typeof buildDictionary>,
): Pick<CadSymbolResult, 'suggestedName' | 'source' | 'confidence' | 'note' | 'evidence'> {
  const evidence: CadSymbolResult['evidence'] = {}
  const nameM = isAnonymousBlock(block) ? null : matchPlantName(block, dict)
  const mainLayer = layers[0] ?? ''
  const layerM = mainLayer && !/^0$/.test(mainLayer) ? matchPlantName(mainLayer, dict) : null
  const layerExact = layerM?.how === 'EXACT' ? layerM.name : null
  if (legendLabel) {
    evidence.legend = legendLabel
    const name = nameFromLegendLabel(legendLabel, dict)
    const conflict = nameM?.how === 'EXACT' && !normalizeName(name).includes(normalizeName(nameM.name))
    return {
      suggestedName: name,
      source: 'BANG_KY_HIEU',
      confidence: conflict ? 'CAN_XAC_NHAN' : 'CHAC',
      note: conflict ? `Bảng ký hiệu ghi "${legendLabel}" nhưng tên khối gợi ý "${nameM!.name}".` : `Theo bảng ký hiệu trên bản vẽ: "${legendLabel}".`,
      evidence,
    }
  }
  if (nameM) {
    evidence.candidates = nameM.candidates
    if (nameM.how === 'NHIEU_NGHIA') {
      return {
        suggestedName: null,
        source: 'TEN_KY_HIEU',
        confidence: 'CAN_XAC_NHAN',
        note: `Tên khối "${block}" có nhiều cách hiểu: ${nameM.candidates.join(' hoặc ')}. Chọn đúng loài theo hồ sơ thiết kế, phần mềm không tự chọn.`,
        evidence,
      }
    }
    if (nameM.how === 'EXACT') {
      const conflict = layerExact && normalizeName(layerExact) !== normalizeName(nameM.name)
      return {
        suggestedName: nameM.name,
        source: 'TEN_KY_HIEU',
        confidence: conflict ? 'CAN_XAC_NHAN' : 'CHAC',
        note: conflict ? `Tên khối là "${nameM.name}" nhưng lớp chính "${mainLayer}" lại gợi ý "${layerExact}".` : `Tên khối "${block}" trùng tên cây.`,
        evidence,
      }
    }
    const agreed = layerExact && nameM.candidates.find((c) => normalizeName(c) === normalizeName(layerExact))
    if (agreed) {
      return {
        suggestedName: agreed,
        source: 'TEN_KY_HIEU',
        confidence: 'CHAC',
        note: `Tên khối "${block}" và tên lớp "${mainLayer}" cùng chỉ "${agreed}".`,
        evidence,
      }
    }
    return {
      suggestedName: nameM.name,
      source: 'TEN_KY_HIEU',
      confidence: 'CAN_XAC_NHAN',
      note:
        nameM.how === 'ABBREV'
          ? `Tên khối "${block}" có thể là viết tắt của: ${nameM.candidates.join(', ')}.`
          : `Tên khối "${block}" có chứa tên: ${nameM.candidates.join(', ')}.`,
      evidence,
    }
  }
  if (layerM) {
    evidence.candidates = layerM.candidates
    return { suggestedName: layerM.name, source: 'TEN_LOP', confidence: 'CAN_XAC_NHAN', note: `Theo tên lớp "${mainLayer}".`, evidence }
  }
  if (!isAnonymousBlock(block) && isNotPlantName(block)) {
    return { suggestedName: null, source: null, confidence: 'KHONG_PHAI_CAY', note: 'Tên khối là ký hiệu kỹ thuật (kích thước, mũi tên, khung, đèn, cột...).', evidence }
  }
  const generic = !isAnonymousBlock(block) && (isGenericPlantName(block) || isGenericPlantName(mainLayer))
  return { suggestedName: null, source: null, confidence: 'CHUA_NHAN_RA', note: generic ? 'Tên khối, tên lớp chỉ cho biết là cây, chưa rõ loài.' : null, evidence }
}

/** Tổng số ký hiệu trong các khu vực đã chọn */
export function selectedCount(areaCounts: Record<string, number>, selected: Set<string>): number {
  let n = 0
  for (const [k, v] of Object.entries(areaCounts)) if (selected.has(k)) n += v
  return n
}
