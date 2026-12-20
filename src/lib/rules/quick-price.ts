import { roundVnd } from './money'
import { grossMarginPercent, priceFromCost } from './pricing'
import { brokerStandardRate, contributionFloorFor, type BrokerSegment } from './brokerage'
import { roundQuantity } from './estimate'

/**
 * Tính giá nhanh cho người không chuyên dự toán (Ken yêu cầu 19/12/2026): người lập nhập tay chi phí sơ bộ, phần mềm
 * tính giá vốn, ba mức giá và cảnh báo theo quy chế nội bộ đã có trong phần mềm:
 * - Giá bán theo biên lợi nhuận gộp mục tiêu của mảng: Giá = Giá vốn / (1 - biên) (QT-KD-01 mục 3).
 * - Giá sàn: không thấp hơn biên LN gộp sàn của mảng (bán lẻ 30%, QT-KD-01 mục 3.2) và biên lợi nhuận đóng góp sàn
 *   sau chi phí môi giới (QC-KD-01 Điều 4), chi phí chung (CompanySetting.overheadRate) và dự phòng bảo hành (CompanySetting.warrantyReservePct) khi có
 *   cam kết bảo hành (01.3) (Quy chế 05.1 Điều 3, 5).
 * Hao hụt và dự phòng phát sinh do người lập nhập; phần mềm không tự điền tỷ lệ nào.
 */

export const QUICK_KINDS = ['VAT_TU', 'NHAN_CONG', 'VAN_CHUYEN', 'MAY', 'KHAC'] as const
export type QuickKind = (typeof QUICK_KINDS)[number]

export const QUICK_KIND_LABEL: Record<QuickKind, string> = {
  VAT_TU: 'Vật tư, cây',
  NHAN_CONG: 'Nhân công',
  VAN_CHUYEN: 'Vận chuyển',
  MAY: 'Máy, thiết bị',
  KHAC: 'Chi phí khác',
}

export const QUICK_LEVELS = ['MIN', 'MID', 'MAX'] as const
export type QuickLevel = (typeof QUICK_LEVELS)[number]
export const QUICK_LEVEL_LABEL: Record<QuickLevel, string> = { MIN: 'mức thấp', MID: 'giữa khoảng', MAX: 'mức cao' }

export type QuickLineInput = { kind: QuickKind; name: string; unit: string; quantity: number; unitCost: number | null; wastagePct: number }

export type QuickSegment = BrokerSegment & { name: string; targetMarginMin: number | null; targetMarginMax: number | null }

/** Tỷ lệ lấy từ Thiết lập công ty: chi phí chung (CPC), dự phòng bảo hành (Quy chế tài chính 01.3 Điều 11.3) */
export type CostRates = { overheadRate: number; warrantyReservePct: number }
export type QuickSettings = CostRates & { quoteGdThreshold: number; gdSignLimit: number; hdtvThreshold: number }

export type QuickInput = {
  lines: QuickLineInput[]
  contingencyPct: number
  hasBroker: boolean
  isRenewal: boolean
  warranty: boolean
  vatRate: number
  level: QuickLevel
}

export type QuickLine = QuickLineInput & { base: number; wastage: number; amount: number }

/** Phân tích một mức giá: các khoản trừ trên doanh thu chưa VAT và lợi nhuận còn lại */
export type PriceAnalysis = {
  price: number
  brokerRate: number
  brokerFee: number
  warrantyReserve: number
  overhead: number
  gross: number
  grossMargin: number
  contribution: number
  contributionMargin: number
  vat: number
  total: number
}

export type QuickWarning = { tone: 'danger' | 'warning' | 'info'; text: string }

export type QuickResult = {
  lines: QuickLine[]
  byKind: Record<QuickKind, number>
  wastageTotal: number
  direct: number
  contingency: number
  cost: number
  targetMargin: number | null
  floor: { price: number; reason: string } | null
  levels: { key: 'FLOOR' | 'LOW' | 'RECOMMENDED' | 'HIGH'; label: string; analysis: PriceAnalysis }[]
  recommended: PriceAnalysis | null
  raisedToFloor: boolean
  warnings: QuickWarning[]
}

export function quickLine(l: QuickLineInput): QuickLine {
  const q = roundQuantity(l.quantity)
  const base = l.unitCost === null ? 0 : roundVnd(q * l.unitCost)
  const amount = l.unitCost === null ? 0 : roundVnd(q * l.unitCost * (1 + (l.kind === 'VAT_TU' ? l.wastagePct : 0) / 100))
  return { ...l, quantity: q, base, wastage: amount - base, amount }
}

export function analyzePrice(price: number, cost: number, segment: QuickSegment, input: Pick<QuickInput, 'hasBroker' | 'isRenewal' | 'warranty' | 'vatRate'>, rates: CostRates): PriceAnalysis {
  const { overheadRate, warrantyReservePct } = rates
  const brokerRate = input.hasBroker ? brokerStandardRate(segment, price, input.isRenewal) : 0
  const brokerFee = roundVnd((price * brokerRate) / 100)
  const warrantyReserve = input.warranty ? roundVnd((price * warrantyReservePct) / 100) : 0
  const overhead = roundVnd((price * overheadRate) / 100)
  const gross = price - cost
  const contribution = gross - brokerFee - warrantyReserve - overhead
  const vat = roundVnd((price * input.vatRate) / 100)
  return {
    price,
    brokerRate,
    brokerFee,
    warrantyReserve,
    overhead,
    gross,
    grossMargin: grossMarginPercent(price, cost),
    contribution,
    contributionMargin: price > 0 ? Math.round((contribution / price) * 1000) / 10 : 0,
    vat,
    total: price + vat,
  }
}

/**
 * Giá sàn: giá thấp nhất đạt biên LN gộp sàn (nếu mảng có) và biên LNĐG sàn (nếu áp dụng ở giá trị đó).
 * Giá LNĐG sàn = Giá vốn / (1 - (môi giới + bảo hành + chi phí chung + LNĐG sàn)/100); mức môi giới và việc áp dụng
 * sàn phụ thuộc giá trị (bán buôn từ 50 triệu) nên tính lại một lần theo giá vừa tìm được.
 */
export function floorPrice(cost: number, segment: QuickSegment, input: Pick<QuickInput, 'hasBroker' | 'isRenewal' | 'warranty'>, rates: CostRates): { price: number; reason: string } | { error: string } | null {
  const { overheadRate, warrantyReservePct } = rates
  const candidates: { price: number; reason: string }[] = []
  if (segment.floorMargin !== null) {
    // Biên LN gộp sau chi phí môi giới không thấp hơn sàn (quoteApprovalLevel)
    const broker = input.hasBroker ? brokerStandardRate(segment, priceFromCost(cost, segment.floorMargin), input.isRenewal) : 0
    if (segment.floorMargin + broker >= 100) return { error: 'Biên LN gộp sàn và chi phí môi giới cộng lại từ 100% doanh thu, không tính được giá sàn' }
    candidates.push({ price: roundVnd(cost / (1 - (segment.floorMargin + broker) / 100)), reason: `biên LN gộp sàn ${segment.floorMargin}%${broker ? ` sau môi giới ${broker}%` : ''} (QT-KD-01 mục 3.2)` })
  }
  if (segment.contributionFloor !== null) {
    let guess = cost
    let result: { price: number; reason: string } | null = null
    for (let i = 0; i < 3; i++) {
      const floor = contributionFloorFor(segment, guess)
      if (floor === null) break
      const broker = input.hasBroker ? brokerStandardRate(segment, guess, input.isRenewal) : 0
      const deduct = broker + (input.warranty ? warrantyReservePct : 0) + overheadRate + floor
      if (deduct >= 100) return { error: `Chi phí chung, bảo hành, môi giới và biên LNĐG sàn cộng lại ${deduct}% doanh thu, không tính được giá sàn` }
      const p = roundVnd(cost / (1 - deduct / 100))
      result = { price: p, reason: `biên LNĐG sàn ${floor}% sau ${[broker ? `môi giới ${broker}%` : null, input.warranty ? `dự phòng bảo hành ${warrantyReservePct}%` : null, `chi phí chung ${overheadRate}%`].filter(Boolean).join(', ')} (Quy chế 05.1 Điều 5)` }
      if (p === guess) break
      guess = p
    }
    if (result) candidates.push(result)
  }
  if (!candidates.length) return null
  return candidates.reduce((a, b) => (b.price > a.price ? b : a))
}

export function quickPrice(input: QuickInput, segment: QuickSegment, settings: QuickSettings): QuickResult {
  const lines = input.lines.map(quickLine)
  const byKind = Object.fromEntries(QUICK_KINDS.map((k) => [k, 0])) as Record<QuickKind, number>
  for (const l of lines) byKind[l.kind] += l.amount
  const wastageTotal = lines.reduce((s, l) => s + l.wastage, 0)
  const direct = lines.reduce((s, l) => s + l.amount, 0)
  const contingency = roundVnd((direct * input.contingencyPct) / 100)
  const cost = direct + contingency
  const warnings: QuickWarning[] = []
  const analyze = (p: number) => analyzePrice(p, cost, segment, input, settings)

  const missing = lines.filter((l) => l.unitCost === null)
  if (!lines.length) warnings.push({ tone: 'danger', text: 'Chưa có dòng chi phí nào.' })
  if (missing.length) warnings.push({ tone: 'danger', text: `Còn ${missing.length} dòng chưa có giá: ${missing.map((l) => l.name).join(', ')}. Chưa đủ căn cứ đưa ra giá.` })
  const noWastage = lines.filter((l) => l.kind === 'VAT_TU' && l.wastagePct === 0)
  if (noWastage.length) warnings.push({ tone: 'warning', text: `${noWastage.length} dòng vật tư, cây chưa nhập % hao hụt (cây chết, dập khi vận chuyển, trồng; vật tư rơi vãi). Nhập theo kinh nghiệm hoặc thỏa thuận với nhà cung cấp.` })
  for (const k of ['NHAN_CONG', 'VAN_CHUYEN'] as const) if (lines.length && byKind[k] === 0) warnings.push({ tone: 'warning', text: `Chưa có chi phí ${QUICK_KIND_LABEL[k].toLowerCase()}. Bỏ qua nếu nhà cung cấp đã tính trong giá vật tư.` })
  if (lines.length && input.contingencyPct === 0) warnings.push({ tone: 'warning', text: 'Chưa nhập dự phòng phát sinh. Công trình có nhiều rủi ro (thời tiết, mặt bằng, giá biến động) nên có khoản dự phòng.' })

  let targetMargin: number | null = null
  if (segment.targetMarginMin !== null && segment.targetMarginMax !== null) {
    targetMargin = input.level === 'MIN' ? segment.targetMarginMin : input.level === 'MAX' ? segment.targetMarginMax : (segment.targetMarginMin + segment.targetMarginMax) / 2
  } else {
    warnings.push({ tone: 'danger', text: `Mảng "${segment.name}" chưa có biên lợi nhuận mục tiêu trong QT-KD-01: phần mềm không đưa ra giá khuyến nghị, Giám đốc quyết định giá.` })
  }
  if (segment.floorMargin === null && segment.contributionFloor === null) warnings.push({ tone: 'warning', text: `Mảng "${segment.name}" chưa có biên lợi nhuận sàn: báo giá phải trình Giám đốc duyệt.` })

  const levels: QuickResult['levels'] = []
  let floor: { price: number; reason: string } | null = null
  let recommended: PriceAnalysis | null = null
  let raisedToFloor = false
  if (cost > 0 && !missing.length) {
    const f = floorPrice(cost, segment, input, settings)
    if (f && 'error' in f) warnings.push({ tone: 'danger', text: f.error })
    else if (f) floor = f
    if (floor) levels.push({ key: 'FLOOR', label: 'Giá sàn (thấp nhất được phép)', analysis: analyze(floor.price) })
    if (segment.targetMarginMin !== null && segment.targetMarginMax !== null) {
      levels.push({ key: 'LOW', label: `Giá theo biên mục tiêu thấp ${segment.targetMarginMin}%`, analysis: analyze(priceFromCost(cost, segment.targetMarginMin)) })
      levels.push({ key: 'HIGH', label: `Giá theo biên mục tiêu cao ${segment.targetMarginMax}%`, analysis: analyze(priceFromCost(cost, segment.targetMarginMax)) })
    }
    if (targetMargin !== null) {
      let p = priceFromCost(cost, targetMargin)
      if (floor && floor.price > p) {
        p = floor.price
        raisedToFloor = true
        warnings.push({ tone: 'warning', text: `Giá theo biên mục tiêu ${targetMargin}% thấp hơn giá sàn (${floor.reason}): giá khuyến nghị đã nâng lên bằng giá sàn.` })
      }
      recommended = analyze(p)
      levels.splice(floor ? 1 : 0, 0, { key: 'RECOMMENDED', label: `Giá khuyến nghị (${QUICK_LEVEL_LABEL[input.level]}${raisedToFloor ? ', nâng lên giá sàn' : `, biên ${targetMargin}%`})`, analysis: recommended })
      const t = recommended.total
      if (t >= settings.hdtvThreshold) warnings.push({ tone: 'info', text: `Giá trị gồm VAT từ ${(settings.hdtvThreshold / 1e6).toLocaleString('vi-VN')} triệu đồng: hợp đồng phải được HĐTV thông qua (Điều lệ Điều 12.2.d).` })
      else if (t >= settings.gdSignLimit) warnings.push({ tone: 'info', text: `Giá trị gồm VAT từ ${(settings.gdSignLimit / 1e6).toLocaleString('vi-VN')} triệu đồng: hợp đồng do Chủ tịch HĐTV phê duyệt (QT-KD-01 bước 7).` })
      if (t >= settings.quoteGdThreshold) warnings.push({ tone: 'info', text: `Báo giá từ ${(settings.quoteGdThreshold / 1e6).toLocaleString('vi-VN')} triệu đồng (gồm VAT) do Giám đốc duyệt (QT-KD-01 bước 4, 5).` })
      if (recommended.brokerRate > 0) warnings.push({ tone: 'info', text: `Đã trừ chi phí môi giới ${recommended.brokerRate}% theo QC-KD-01 Điều 4.` })
    }
  }
  return { lines, byKind, wastageTotal, direct, contingency, cost, targetMargin, floor, levels, recommended, raisedToFloor, warnings }
}
