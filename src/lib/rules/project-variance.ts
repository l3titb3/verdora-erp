import { COST_CATEGORIES, overrunPercent, type CostCategory, type CostSet } from './settlement'

/**
 * So sánh dự toán với chi phí thực tế của công trình (giai đoạn 3). Theo khoản mục: dự toán định mức (VL, NC, máy),
 * dự toán công trình đã duyệt (ProjectBudget) và chi phí thực tế đã duyệt (ProjectCost). Theo dòng công tác: chỉ các
 * khoản chi được gắn dòng; phần chưa gắn cộng riêng. Chênh lệch = thực tế - dự toán (dương là vượt).
 */

/** Khoản mục chi phí trực tiếp tương ứng phần VL, NC, máy của dự toán định mức; KHAC không có trong định mức */
export const ESTIMATE_PART: Record<CostCategory, 'vl' | 'nc' | 'm' | null> = { VAT_TU: 'vl', NHAN_CONG: 'nc', MAY_VC: 'm', KHAC: null }

export type CategoryVarianceRow = {
  category: CostCategory
  estimate: number | null
  budget: number | null
  actual: number
  /** Thực tế - mốc so sánh (dự toán công trình, không có thì dự toán định mức) */
  diff: number | null
  percent: number | null
}

export function categoryVariance(estimate: { vl: number; nc: number; m: number } | null, budget: CostSet | null, actual: CostSet): CategoryVarianceRow[] {
  return COST_CATEGORIES.map((category) => {
    const part = ESTIMATE_PART[category]
    const est = estimate && part ? estimate[part] : null
    const bud = budget ? budget[category] : null
    const base = bud ?? est
    return {
      category,
      estimate: est,
      budget: bud,
      actual: actual[category],
      diff: base === null ? null : actual[category] - base,
      percent: base === null ? null : overrunPercent(base, actual[category]),
    }
  })
}

export type VarianceLine = { id: string; code: string; name: string; unit: string; section: string | null; quantity: number; amount: number }
export type TaggedCost = { estimateLineId: string | null; quantity: number | null; amount: number }
export type LineVarianceRow = VarianceLine & {
  actualAmount: number
  /** Cộng khối lượng thực tế đã ghi; null khi chưa có khoản nào ghi khối lượng */
  actualQuantity: number | null
  /** Số khoản chi đã gắn dòng nhưng chưa ghi khối lượng */
  costsWithoutQuantity: number
  costCount: number
  diff: number
  percent: number | null
}

export function lineVariance(lines: VarianceLine[], costs: TaggedCost[]) {
  const rows: LineVarianceRow[] = lines.map((l) => {
    const mine = costs.filter((c) => c.estimateLineId === l.id)
    const withQty = mine.filter((c) => c.quantity !== null)
    const actualAmount = mine.reduce((s, c) => s + c.amount, 0)
    return {
      ...l,
      actualAmount,
      actualQuantity: withQty.length ? Math.round(withQty.reduce((s, c) => s + (c.quantity ?? 0), 0) * 1e4) / 1e4 : null,
      costsWithoutQuantity: mine.length - withQty.length,
      costCount: mine.length,
      diff: actualAmount - l.amount,
      percent: overrunPercent(l.amount, actualAmount),
    }
  })
  const ids = new Set(lines.map((l) => l.id))
  const untagged = costs.filter((c) => !c.estimateLineId || !ids.has(c.estimateLineId)).reduce((s, c) => s + c.amount, 0)
  const tagged = rows.reduce((s, r) => s + r.actualAmount, 0)
  return { rows, tagged, untagged }
}
