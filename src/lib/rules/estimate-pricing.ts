import { roundVnd } from './money'
import { priceFromCost } from './pricing'
import { analyzePrice, floorPrice, QUICK_LEVEL_LABEL, type PriceAnalysis, type QuickLevel, type QuickSegment, type QuickSettings, type QuickWarning } from './quick-price'
import { estimateTotals, type EstimateRates } from './estimate'

/**
 * Giá bán, lãi lỗ của dự toán (Ken duyệt mẫu giao diện 20/12/2026, mục 7):
 * - Giá vốn = chi phí trực tiếp T của dự toán (VL + NC + M, gồm cước vận chuyển). Chưa gồm dự phòng nội bộ, lãi vay.
 * - Giá sàn, giá theo biên mục tiêu, khoản trừ (môi giới, dự phòng bảo hành, chi phí chung) dùng chung quy tắc của
 *   màn hình Tính giá nhanh (QT-KD-01 mục 3, QC-KD-01 Điều 4, Quy chế 05.1 Điều 5), thông số lấy từ Thiết lập và mảng.
 * - Kết luận: Lỗ khi lợi nhuận đóng góp âm; Dưới sàn khi giá thấp hơn giá sàn; còn lại Đạt quy chế.
 */

export type PricingOptions = { hasBroker: boolean; isRenewal: boolean; warranty: boolean; vatRate: number; level: QuickLevel }

export type VerdictKey = 'LO' | 'DUOI_SAN' | 'DAT' | 'CHUA_CO_SAN'
export type Verdict = { key: VerdictKey; label: string; tone: 'red' | 'amber' | 'green' | 'gray' }

export type PricedScenario = { key: string; label: string; note?: string; analysis: PriceAnalysis; verdict: Verdict }

export type EstimatePricing = {
  cost: number
  targetMargin: number | null
  floor: { price: number; reason: string } | null
  recommended: PriceAnalysis | null
  raisedToFloor: boolean
  scenarios: PricedScenario[]
  warnings: QuickWarning[]
}

export const VERDICT_LABEL: Record<VerdictKey, Verdict> = {
  LO: { key: 'LO', label: 'Lỗ', tone: 'red' },
  DUOI_SAN: { key: 'DUOI_SAN', label: 'Dưới giá sàn', tone: 'amber' },
  DAT: { key: 'DAT', label: 'Đạt quy chế', tone: 'green' },
  CHUA_CO_SAN: { key: 'CHUA_CO_SAN', label: 'Mảng chưa có sàn, Giám đốc quyết định', tone: 'gray' },
}

export function verdictFor(a: PriceAnalysis, floor: { price: number } | null): Verdict {
  if (a.contribution < 0) return VERDICT_LABEL.LO
  if (!floor) return VERDICT_LABEL.CHUA_CO_SAN
  return a.price < floor.price ? VERDICT_LABEL.DUOI_SAN : VERDICT_LABEL.DAT
}

export function targetMarginFor(segment: QuickSegment, level: QuickLevel): number | null {
  if (segment.targetMarginMin === null || segment.targetMarginMax === null) return null
  return level === 'MIN' ? segment.targetMarginMin : level === 'MAX' ? segment.targetMarginMax : (segment.targetMarginMin + segment.targetMarginMax) / 2
}

/**
 * Phân tích giá bán cho giá vốn `cost`. `statePrice` là chi phí xây dựng trước thuế theo TT 36 (GXDTT) để so sánh
 * phương án "bán bằng dự toán Nhà nước"; `testPrice` là giá người dùng nhập thử (chưa VAT).
 */
export function estimatePricing(
  cost: number,
  segment: QuickSegment,
  opts: PricingOptions,
  settings: QuickSettings,
  extra: { statePrice?: number; testPrice?: number | null } = {},
): EstimatePricing {
  const warnings: QuickWarning[] = []
  const analyze = (p: number) => analyzePrice(p, cost, segment, opts, settings.overheadRate)
  const targetMargin = targetMarginFor(segment, opts.level)
  const scenarios: PricedScenario[] = []
  let floor: { price: number; reason: string } | null = null
  let recommended: PriceAnalysis | null = null
  let raisedToFloor = false

  if (targetMargin === null) warnings.push({ tone: 'danger', text: `Mảng "${segment.name}" chưa có biên lợi nhuận mục tiêu trong QT-KD-01: phần mềm không đưa ra giá khuyến nghị, Giám đốc quyết định giá.` })
  if (segment.floorMargin === null && segment.contributionFloor === null) warnings.push({ tone: 'warning', text: `Mảng "${segment.name}" chưa có biên lợi nhuận sàn: báo giá phải trình Giám đốc duyệt.` })
  if (cost <= 0) return { cost, targetMargin, floor, recommended, raisedToFloor, scenarios, warnings }

  const f = floorPrice(cost, segment, opts, settings.overheadRate)
  if (f && 'error' in f) warnings.push({ tone: 'danger', text: f.error })
  else if (f) floor = f
  const push = (key: string, label: string, price: number, note?: string) => {
    const analysis = analyze(price)
    scenarios.push({ key, label, note, analysis, verdict: verdictFor(analysis, floor) })
    return analysis
  }

  if (floor) push('FLOOR', 'Giá sàn (thấp nhất được phép)', floor.price, floor.reason)
  if (targetMargin !== null) {
    let p = priceFromCost(cost, targetMargin)
    if (floor && floor.price > p) {
      p = floor.price
      raisedToFloor = true
      warnings.push({ tone: 'warning', text: `Giá theo biên mục tiêu ${targetMargin}% thấp hơn giá sàn (${floor.reason}): giá khuyến nghị đã nâng lên bằng giá sàn.` })
    }
    recommended = push('RECOMMENDED', `Giá khuyến nghị (${QUICK_LEVEL_LABEL[opts.level]}${raisedToFloor ? ', nâng lên giá sàn' : `, biên LN gộp ${targetMargin}%`})`, p)
    if (segment.targetMarginMax !== null && segment.targetMarginMax !== targetMargin) push('HIGH', `Giá theo biên mục tiêu cao ${segment.targetMarginMax}%`, priceFromCost(cost, segment.targetMarginMax))
  }
  if (extra.statePrice && extra.statePrice > 0) push('STATE', 'Bán bằng dự toán Nhà nước chưa VAT (GXDTT, TT 36)', extra.statePrice, 'Chi phí xây dựng trước thuế theo tổng hợp kinh phí')
  if (extra.testPrice && extra.testPrice > 0) push('TEST', 'Giá nhập thử', roundVnd(extra.testPrice))

  const state = scenarios.find((s) => s.key === 'STATE')
  if (state && state.verdict.key === 'LO') warnings.push({ tone: 'danger', text: `Bán bằng dự toán Nhà nước chưa VAT thì lỗ ${(-state.analysis.contribution).toLocaleString('vi-VN')} đồng sau chi phí chung ${settings.overheadRate}%.` })
  else if (state && state.verdict.key === 'DUOI_SAN') warnings.push({ tone: 'warning', text: 'Bán bằng dự toán Nhà nước chưa VAT thì thấp hơn giá sàn theo quy chế.' })

  if (recommended) {
    const t = recommended.total
    if (t >= settings.hdtvThreshold) warnings.push({ tone: 'info', text: `Giá trị gồm VAT từ ${(settings.hdtvThreshold / 1e6).toLocaleString('vi-VN')} triệu đồng: hợp đồng phải được HĐTV thông qua (Điều lệ Điều 12.2.d).` })
    else if (t >= settings.gdSignLimit) warnings.push({ tone: 'info', text: `Giá trị gồm VAT từ ${(settings.gdSignLimit / 1e6).toLocaleString('vi-VN')} triệu đồng: hợp đồng do Chủ tịch HĐTV phê duyệt (QT-KD-01 bước 7).` })
    if (t >= settings.quoteGdThreshold) warnings.push({ tone: 'info', text: `Báo giá từ ${(settings.quoteGdThreshold / 1e6).toLocaleString('vi-VN')} triệu đồng (gồm VAT) do Giám đốc duyệt (QT-KD-01 bước 4, 5).` })
    if (recommended.brokerRate > 0) warnings.push({ tone: 'info', text: `Đã trừ chi phí môi giới ${recommended.brokerRate}% theo QC-KD-01 Điều 4.` })
  }
  return { cost, targetMargin, floor, recommended, raisedToFloor, scenarios, warnings }
}

/** Cơ cấu một mức giá (chưa VAT): giá vốn theo VL, NC, máy và các khoản trừ, tỷ trọng trên giá */
export function priceStructure(a: PriceAnalysis, cost: { vl: number; nc: number; m: number }) {
  const rows = [
    { key: 'VL', label: 'Vật liệu, cây trồng (gồm cước vận chuyển)', amount: cost.vl },
    { key: 'NC', label: 'Nhân công', amount: cost.nc },
    { key: 'M', label: 'Máy thi công', amount: cost.m },
    { key: 'BROKER', label: `Chi phí môi giới${a.brokerRate ? ` ${a.brokerRate}%` : ''}`, amount: a.brokerFee },
    { key: 'WARRANTY', label: 'Dự phòng bảo hành', amount: a.warrantyReserve },
    { key: 'OVERHEAD', label: 'Chi phí chung của công ty', amount: a.overhead },
    { key: 'PROFIT', label: 'Lợi nhuận đóng góp', amount: a.contribution },
  ]
  return rows.map((r) => ({ ...r, share: a.price > 0 ? Math.round((r.amount / a.price) * 1000) / 10 : 0 }))
}

export type ItemGroup<L> = { id: string | null; name: string; lines: L[] }

type LineAmounts = { itemId: string | null; section: string | null; amountVl: number; amountNc: number; amountM: number }

/** Chia dòng theo hạng mục (thứ tự hạng mục; dòng chưa gắn hạng mục vào nhóm "Phần chung" ở cuối) */
export function groupByItem<L extends { itemId: string | null }>(items: { id: string; name: string }[], lines: L[]): ItemGroup<L>[] {
  const groups: ItemGroup<L>[] = items.map((i) => ({ id: i.id, name: i.name, lines: lines.filter((l) => l.itemId === i.id) }))
  const known = new Set(items.map((i) => i.id))
  const rest = lines.filter((l) => !l.itemId || !known.has(l.itemId))
  if (rest.length || !items.length) groups.push({ id: null, name: items.length ? 'Phần chung (chưa gắn hạng mục)' : 'Toàn công trình', lines: rest })
  return groups
}

/** Tổng hợp kinh phí riêng từng hạng mục với cùng tỷ lệ của dự toán. Cộng các hạng mục có thể lệch vài đồng do làm tròn. */
export function itemSummaries<L extends LineAmounts>(items: { id: string; name: string }[], lines: L[], rates: EstimateRates) {
  return groupByItem(items, lines).map((g) => {
    const totals = estimateTotals(g.lines, rates)
    const sections = new Map<string, number>()
    for (const l of g.lines) {
      const k = l.section?.trim() || 'Khác'
      sections.set(k, (sections.get(k) ?? 0) + l.amountVl + l.amountNc + l.amountM)
    }
    return { ...g, totals, sections: [...sections.entries()].map(([name, amount]) => ({ name, amount })) }
  })
}

/** Khoản của tổng mức đầu tư nhập tay (chi phí xây dựng lấy từ dự toán) */
export const INVESTOR_COST_KEYS = ['gpmb', 'tb', 'qlda', 'tv', 'khac', 'dp'] as const
export type InvestorCostKey = (typeof INVESTOR_COST_KEYS)[number]
export const INVESTOR_COST_LABEL: Record<InvestorCostKey, string> = {
  gpmb: 'Chi phí bồi thường, hỗ trợ, tái định cư',
  tb: 'Chi phí thiết bị',
  qlda: 'Chi phí quản lý dự án',
  tv: 'Chi phí tư vấn đầu tư xây dựng',
  khac: 'Chi phí khác',
  dp: 'Chi phí dự phòng',
}
export type InvestorCosts = Partial<Record<InvestorCostKey, { amount: number | null; note: string | null }>>

export function parseInvestorCosts(raw: unknown): InvestorCosts {
  const out: InvestorCosts = {}
  if (!raw || typeof raw !== 'object') return out
  for (const k of INVESTOR_COST_KEYS) {
    const v = (raw as Record<string, unknown>)[k]
    if (!v || typeof v !== 'object') continue
    const amount = (v as { amount?: unknown }).amount
    const note = (v as { note?: unknown }).note
    out[k] = { amount: typeof amount === 'number' && Number.isFinite(amount) ? roundVnd(amount) : null, note: typeof note === 'string' && note.trim() ? note.trim() : null }
  }
  return out
}

export function investorTotal(construction: number, costs: InvestorCosts) {
  return construction + INVESTOR_COST_KEYS.reduce((s, k) => s + (costs[k]?.amount ?? 0), 0)
}
