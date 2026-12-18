import { roundVnd } from './money'

/**
 * Lập dự toán theo định mức, đơn giá Nhà nước.
 * Căn cứ: Thông tư 36/2026/TT-BXD, Phụ lục III, Bảng 3.8 (tổng hợp dự toán chi phí xây dựng);
 * tỷ lệ chi phí tại Bảng 3.3 đến 3.7. Quy tắc làm tròn Ken duyệt ngày 18/12/2026:
 * khối lượng 4 chữ số thập phân; đơn giá, thành tiền làm tròn đến đồng ở từng dòng; tổng bằng cộng các dòng.
 */

export type ComponentKind = 'VL' | 'NC' | 'MAY'

/** Một thành phần hao phí đã chụp vào dòng dự toán */
export type EstimateComponent = {
  code: string
  name: string
  unit: string
  kind: ComponentKind
  /** Hao phí cho một đơn vị định mức; với đơn vị "%" là tỷ lệ phần trăm */
  qty: number
  /** Đơn giá chưa VAT; null khi bảng giá chưa có tài nguyên này */
  price: number | null
}

export type Coefficients = { vl: number; nc: number; m: number }

export type UnitCost = { vl: number; nc: number; m: number; missing: string[] }

export const KIND_LABEL: Record<ComponentKind, string> = { VL: 'Vật liệu', NC: 'Nhân công', MAY: 'Máy thi công' }

/** "Vật liệu khác", "Máy khác" ghi đơn vị % : tính theo tỷ lệ trên tổng các thành phần cùng loại */
export function isPercentComponent(c: Pick<EstimateComponent, 'unit'>): boolean {
  return c.unit.trim() === '%'
}

export function roundQuantity(q: number): number {
  if (!Number.isFinite(q)) return 0
  return Math.round(q * 1e4) / 1e4
}

function kindCost(components: EstimateComponent[], kind: ComponentKind, missing: string[]): number {
  let base = 0
  let percent = 0
  for (const c of components) {
    if (c.kind !== kind) continue
    if (isPercentComponent(c)) {
      percent += c.qty
      continue
    }
    if (c.price === null || !Number.isFinite(c.price)) {
      missing.push(c.code)
      continue
    }
    base += c.qty * c.price
  }
  return base * (1 + percent / 100)
}

/**
 * Đơn giá một đơn vị công tác (chưa VAT), từng phần vật liệu, nhân công, máy, đã nhân hệ số điều chỉnh
 * và làm tròn đến đồng. Thành phần thiếu giá được liệt kê trong missing và không tính.
 */
export function unitCost(components: EstimateComponent[], k: Coefficients = { vl: 1, nc: 1, m: 1 }): UnitCost {
  const missing: string[] = []
  const vl = roundVnd(kindCost(components, 'VL', missing) * k.vl)
  const nc = roundVnd(kindCost(components, 'NC', missing) * k.nc)
  const m = roundVnd(kindCost(components, 'MAY', missing) * k.m)
  return { vl, nc, m, missing }
}

/** Thành tiền một dòng = khối lượng × đơn giá đã làm tròn, làm tròn đến đồng */
export function lineAmounts(quantity: number, unit: Pick<UnitCost, 'vl' | 'nc' | 'm'>): { vl: number; nc: number; m: number } {
  const q = roundQuantity(quantity)
  return { vl: roundVnd(q * unit.vl), nc: roundVnd(q * unit.nc), m: roundVnd(q * unit.m) }
}

export type EstimateRates = {
  /** Chi phí chung tính trên T (chi phí trực tiếp, Bảng 3.3) hoặc NC (chi phí nhân công, Bảng 3.4) */
  overheadBase: 'T' | 'NC'
  overheadRate: number
  /** Chi phí một số công việc không xác định được khối lượng từ thiết kế (Bảng 3.5), 0 nếu không tính */
  undefinedRate: number
  /** Thu nhập chịu thuế tính trước (Bảng 3.6) */
  profitRate: number
  /** Nhà tạm để ở và điều hành thi công (Bảng 3.7), 0 nếu không tính */
  campRate: number
  vatRate: number
}

export type EstimateTotals = {
  vl: number
  nc: number
  m: number
  /** T = VL + NC + M */
  direct: number
  /** C */
  overhead: number
  /** TT */
  undefinedWork: number
  /** GT = C + TT */
  indirect: number
  /** TL = (T + GT) × tỷ lệ */
  profit: number
  /** GXDTT = T + GT + TL */
  beforeVat: number
  vat: number
  /** GXD = GXDTT + GTGT */
  afterVat: number
  /** LT = GXDTT × tỷ lệ × (1 + thuế suất GTGT) */
  camp: number
  /** Tổng cộng = GXD + LT */
  total: number
}

/**
 * Tổng hợp dự toán chi phí xây dựng theo Bảng 3.8 Phụ lục III TT 36/2026/TT-BXD.
 * Khoản nhà tạm: bản PDF công bố ghi "GXDTT x Tỷ lệ x TGTGT"; phần mềm tính GXDTT × tỷ lệ × (1 + TGTGT)
 * như cách tính của các thông tư trước. Cần kế toán đối chiếu bản gốc (xem đặc tả mục 5).
 */
export function estimateTotals(lines: Array<{ amountVl: number; amountNc: number; amountM: number }>, r: EstimateRates): EstimateTotals {
  const vl = lines.reduce((s, l) => s + l.amountVl, 0)
  const nc = lines.reduce((s, l) => s + l.amountNc, 0)
  const m = lines.reduce((s, l) => s + l.amountM, 0)
  const direct = vl + nc + m
  const overhead = roundVnd(((r.overheadBase === 'NC' ? nc : direct) * r.overheadRate) / 100)
  const undefinedWork = roundVnd((direct * r.undefinedRate) / 100)
  const indirect = overhead + undefinedWork
  const profit = roundVnd(((direct + indirect) * r.profitRate) / 100)
  const beforeVat = direct + indirect + profit
  const vat = roundVnd((beforeVat * r.vatRate) / 100)
  const afterVat = beforeVat + vat
  const camp = roundVnd(((beforeVat * r.campRate) / 100) * (1 + r.vatRate / 100))
  return { vl, nc, m, direct, overhead, undefinedWork, indirect, profit, beforeVat, vat, afterVat, camp, total: afterVat + camp }
}

export type CostRateRow = { kind: string; category: string; upToBillion: number | null; rate: number }

/**
 * Tra tỷ lệ theo bảng có ngưỡng (tỷ đồng): lấy cột nhỏ nhất có ngưỡng >= quy mô; vượt mọi ngưỡng thì lấy cột "trên".
 * Bảng không có ngưỡng (3.5, 3.6) thì bỏ qua quy mô.
 */
export function lookupRate(rows: CostRateRow[], kind: string, category: string, scaleBillion: number | null): number | null {
  const candidates = rows.filter((r) => r.kind === kind && r.category === category)
  if (!candidates.length) return null
  const banded = candidates.filter((r) => r.upToBillion !== null).sort((a, b) => (a.upToBillion as number) - (b.upToBillion as number))
  if (!banded.length) return candidates[0].rate
  if (scaleBillion === null || !Number.isFinite(scaleBillion) || scaleBillion < 0) return null
  const hit = banded.find((r) => scaleBillion <= (r.upToBillion as number))
  if (hit) return hit.rate
  const above = candidates.find((r) => r.upToBillion === null)
  return above ? above.rate : banded[banded.length - 1].rate
}

/** Số dự toán DT-VDR-YYYY-NNN, đánh số lại từ đầu mỗi năm (Ken duyệt 18/12/2026) */
export function formatEstimateNumber(seq: number, year: number): string {
  return `DT-VDR-${year}-${String(seq).padStart(3, '0')}`
}

export const ESTIMATE_COUNTER = (year: number) => `DT-${year}`

/** Tổng hợp vật tư: cộng hao phí × khối lượng × hệ số theo từng tài nguyên (không gồm thành phần tính theo %) */
export function materialSummary(
  lines: Array<{ quantity: number; kVl: number; kNc: number; kM: number; components: EstimateComponent[] }>,
): Array<{ code: string; name: string; unit: string; kind: ComponentKind; quantity: number; price: number | null; amount: number }> {
  const map = new Map<string, { code: string; name: string; unit: string; kind: ComponentKind; quantity: number; price: number | null }>()
  for (const l of lines) {
    const q = roundQuantity(l.quantity)
    for (const c of l.components) {
      if (isPercentComponent(c)) continue
      const k = c.kind === 'VL' ? l.kVl : c.kind === 'NC' ? l.kNc : l.kM
      const key = `${c.kind}|${c.code}|${c.price ?? ''}`
      const cur = map.get(key) ?? { code: c.code, name: c.name, unit: c.unit, kind: c.kind, quantity: 0, price: c.price }
      cur.quantity += q * c.qty * k
      map.set(key, cur)
    }
  }
  const order: Record<ComponentKind, number> = { VL: 0, NC: 1, MAY: 2 }
  return [...map.values()]
    .sort((a, b) => order[a.kind] - order[b.kind] || a.code.localeCompare(b.code))
    .map((r) => ({ ...r, quantity: roundQuantity(r.quantity), amount: r.price === null ? 0 : roundVnd(roundQuantity(r.quantity) * r.price) }))
}

/**
 * Đọc danh sách hao phí dán từ bảng định mức: mỗi dòng "mã tài nguyên | hao phí" (dấu | hoặc tab).
 * Hao phí chấp nhận dấu phẩy thập phân kiểu Việt Nam.
 */
export function parseComponentLines(text: string): { rows: Array<{ code: string; qty: number }>; errors: string[] } {
  const rows: Array<{ code: string; qty: number }> = []
  const errors: string[] = []
  text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .forEach((line, i) => {
      const parts = line.split(/\t|\|/).map((p) => p.trim()).filter((p) => p !== '')
      if (parts.length < 2) {
        errors.push(`Dòng ${i + 1}: cần "mã | hao phí"`)
        return
      }
      const qty = parseDecimal(parts[parts.length - 1])
      if (qty === null || qty < 0) {
        errors.push(`Dòng ${i + 1}: hao phí không hợp lệ`)
        return
      }
      rows.push({ code: parts[0], qty })
    })
  return { rows, errors }
}

/** Số thập phân: "4,41" hoặc "4.41"; "1.025" là một nghìn không trăm hai mươi lăm nếu có dạng nhóm nghìn kèm dấu phẩy */
export function parseDecimal(raw: string): number | null {
  const s = raw.replace(/\s/g, '')
  if (s === '') return null
  let t = s
  if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(t)) t = t.replace(/\./g, '').replace(',', '.')
  else if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.')
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

/** Cảnh báo khi lập dự toán (đặc tả mục 6) */
export function estimateWarnings(input: {
  estimateDate: Date
  materialTableDate: Date | null
  /** Số tháng tối đa của bảng giá vật liệu (CompanySetting.estimatePriceStaleMonths) */
  staleMonths: number
  usesTestTable: boolean
  unverifiedBases: string[]
  expiredQuotes: string[]
  missingPrices: string[]
  noRates: boolean
}): string[] {
  const out: string[] = []
  if (input.usesTestTable) out.push('Dự toán dùng bảng giá thử nghiệm, chỉ để kiểm tra phần mềm, không dùng để báo giá.')
  if (input.materialTableDate && input.staleMonths > 0) {
    const d = input.estimateDate
    const limit = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - input.staleMonths, d.getUTCDate()))
    if (input.materialTableDate < limit) out.push(`Bảng giá vật liệu cũ hơn ${input.staleMonths} tháng so với ngày lập dự toán.`)
  }
  for (const b of input.unverifiedBases) out.push(`Dùng định mức, bảng giá theo văn bản ${b} chưa đối chiếu bản gốc (mức xác minh B, C).`)
  for (const q of input.expiredQuotes) out.push(`Báo giá nhà cung cấp quá hạn hiệu lực: ${q}.`)
  if (input.missingPrices.length) out.push(`Chưa có giá cho tài nguyên: ${[...new Set(input.missingPrices)].join(', ')}.`)
  if (input.noRates) out.push('Chưa chọn tỷ lệ chi phí chung, thu nhập chịu thuế tính trước.')
  return out
}

export type PriceLookup = Record<ComponentKind, Map<string, number>>

/**
 * Chụp hao phí định mức kèm đơn giá: vật liệu lấy từ bảng giá vật liệu, nhân công từ bảng giá nhân công,
 * máy từ bảng giá ca máy đã chọn cho dự toán. Thành phần "%" không cần giá.
 */
export function snapshotComponents(
  components: Array<{ code: string; name: string; unit: string; kind: ComponentKind; qty: number }>,
  prices: PriceLookup,
): EstimateComponent[] {
  return components.map((c) => ({
    ...c,
    price: isPercentComponent(c) ? null : (prices[c.kind].get(c.code) ?? null),
  }))
}

/** Đơn giá và thành tiền một dòng từ hao phí đã chụp */
export function computeLine(components: EstimateComponent[], quantity: number, k: Coefficients) {
  const unit = unitCost(components, k)
  const amount = lineAmounts(quantity, unit)
  return {
    unitVl: unit.vl,
    unitNc: unit.nc,
    unitM: unit.m,
    amountVl: amount.vl,
    amountNc: amount.nc,
    amountM: amount.m,
    missing: unit.missing,
  }
}

export function parseComponents(raw: unknown): EstimateComponent[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((c): c is Record<string, unknown> => !!c && typeof c === 'object')
    .map((c) => ({
      code: String(c.code ?? ''),
      name: String(c.name ?? ''),
      unit: String(c.unit ?? ''),
      kind: (['VL', 'NC', 'MAY'].includes(String(c.kind)) ? c.kind : 'VL') as ComponentKind,
      qty: Number(c.qty) || 0,
      price: c.price === null || c.price === undefined || !Number.isFinite(Number(c.price)) ? null : Number(c.price),
    }))
}

/** Danh mục loại công trình tra Phụ lục III TT 36/2026/TT-BXD (Bảng 3.3, 3.5, 3.6) */
export const WORK_CATEGORIES = ['Dân dụng', 'Công nghiệp', 'Giao thông', 'Nông nghiệp và môi trường', 'Hạ tầng kỹ thuật'] as const
/** Bảng 3.4: chỉ áp dụng công trình nông nghiệp và môi trường thi công hoàn toàn thủ công */
export const MANUAL_LABOR_CATEGORY = 'Nông nghiệp và môi trường thi công hoàn toàn thủ công'
/** Bảng 3.7 */
export const CAMP_CATEGORIES = ['Công trình xây dựng theo tuyến', 'Công trình xây dựng còn lại'] as const

/**
 * Tra bộ tỷ lệ theo TT 36/2026: chi phí chung (Bảng 3.3 theo chi phí trực tiếp hoặc Bảng 3.4 theo nhân công),
 * công việc không xác định được khối lượng (Bảng 3.5, nếu chọn), thu nhập chịu thuế tính trước (Bảng 3.6),
 * nhà tạm (Bảng 3.7, nếu chọn). Quy mô (tỷ đồng): Bảng 3.3, 3.7 theo chi phí xây dựng trước thuế; Bảng 3.4 theo chi phí nhân công.
 */
export function ratesFromTables(
  rows: CostRateRow[],
  input: { workCategory: string; overheadBase: 'T' | 'NC'; includeUndefined: boolean; campCategory: string | null; scaleBillion: number; laborBillion: number },
): { overheadRate: number | null; undefinedRate: number; profitRate: number | null; campRate: number; notes: string[] } {
  const notes: string[] = []
  const overheadRate =
    input.overheadBase === 'NC'
      ? lookupRate(rows, 'CPC_NHAN_CONG', MANUAL_LABOR_CATEGORY, input.laborBillion)
      : lookupRate(rows, 'CPC_TRUC_TIEP', input.workCategory, input.scaleBillion)
  notes.push(
    input.overheadBase === 'NC'
      ? `Chi phí chung Bảng 3.4 (thủ công), quy mô nhân công ${input.laborBillion.toLocaleString('vi-VN', { maximumFractionDigits: 3 })} tỷ`
      : `Chi phí chung Bảng 3.3 (${input.workCategory}), quy mô ${input.scaleBillion.toLocaleString('vi-VN', { maximumFractionDigits: 3 })} tỷ`,
  )
  const undefinedRate = input.includeUndefined ? (lookupRate(rows, 'KHONG_XD_KL', input.workCategory, null) ?? 0) : 0
  if (input.includeUndefined) notes.push(`Bảng 3.5 (${input.workCategory})`)
  const profitRate = lookupRate(rows, 'TNCT', input.workCategory, null)
  notes.push(`Thu nhập chịu thuế tính trước Bảng 3.6 (${input.workCategory})`)
  const campRate = input.campCategory ? (lookupRate(rows, 'NHA_TAM', input.campCategory, input.scaleBillion) ?? 0) : 0
  if (input.campCategory) notes.push(`Nhà tạm Bảng 3.7 (${input.campCategory})`)
  return { overheadRate, undefinedRate, profitRate, campRate, notes }
}

export type QuoteDraftLine = { name: string; spec: string | null; unit: string; quantity: number; unitPrice: number; unitCost: number; costGroup: 'A' | 'B' | 'C' | 'D' }

/**
 * Lập báo giá nháp từ dự toán đã duyệt (đặc tả GĐ1 mục 7): mỗi công tác tách nhóm A vật liệu, B nhân công,
 * C máy theo bố cục BM-KD-14, đơn giá bằng chi phí trực tiếp; chi phí chung, công việc không xác định khối lượng,
 * thu nhập chịu thuế tính trước, nhà tạm (chưa thuế) vào nhóm D với giá vốn 0. Thuế GTGT do báo giá tính.
 * Người lập báo giá điều chỉnh giá bán trước khi trình duyệt theo QT-KD-01.
 */
export function quoteLinesFromEstimate(
  lines: Array<{ code: string; name: string; unit: string; quantity: number; unitVl: number; unitNc: number; unitM: number }>,
  t: Pick<EstimateTotals, 'overhead' | 'undefinedWork' | 'profit' | 'beforeVat'>,
  rates: Pick<EstimateRates, 'campRate'>,
): QuoteDraftLine[] {
  const out: QuoteDraftLine[] = []
  const parts: Array<['vl' | 'nc' | 'm', 'A' | 'B' | 'C', string]> = [
    ['vl', 'A', 'vật liệu'],
    ['nc', 'B', 'nhân công'],
    ['m', 'C', 'máy thi công'],
  ]
  for (const [key, group, label] of parts) {
    for (const l of lines) {
      const unit = key === 'vl' ? l.unitVl : key === 'nc' ? l.unitNc : l.unitM
      const q = roundQuantity(l.quantity)
      if (unit <= 0 || q <= 0) continue
      out.push({ name: l.name, spec: `${l.code} - ${label}`, unit: l.unit, quantity: q, unitPrice: unit, unitCost: unit, costGroup: group })
    }
  }
  const camp = roundVnd((t.beforeVat * rates.campRate) / 100)
  const extras: Array<[string, number]> = [
    ['Chi phí chung', t.overhead],
    ['Chi phí một số công việc không xác định được khối lượng từ thiết kế', t.undefinedWork],
    ['Thu nhập chịu thuế tính trước', t.profit],
    ['Chi phí nhà tạm để ở và điều hành thi công (chưa thuế GTGT)', camp],
  ]
  for (const [name, amount] of extras) {
    if (amount > 0) out.push({ name, spec: null, unit: 'khoản', quantity: 1, unitPrice: amount, unitCost: 0, costGroup: 'D' })
  }
  return out
}
