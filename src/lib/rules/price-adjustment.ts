import { roundVnd } from './money'

/**
 * Bù chênh lệch giá vật liệu (giai đoạn 2, đặc tả mục 1): so đơn giá đã chụp trong dự toán với bảng giá vật liệu mới
 * đã duyệt (ví dụ công bố giá tháng thanh toán). Chênh lệch = khối lượng vật liệu × (giá mới - giá trong dự toán),
 * làm tròn đến đồng từng dòng. Chỉ dùng khi hợp đồng có điều khoản điều chỉnh giá; giá chưa VAT.
 */
export type AdjustInput = { code: string; name: string; unit: string; quantity: number; price: number | null }
export type AdjustRow = AdjustInput & { oldPrice: number; newPrice: number; diffUnit: number; diffAmount: number }

export function priceAdjustment(materials: AdjustInput[], newPrices: Map<string, number>) {
  const rows: AdjustRow[] = []
  const notInNew: AdjustInput[] = []
  const noOldPrice: AdjustInput[] = []
  for (const m of materials) {
    if (m.price === null) {
      noOldPrice.push(m)
      continue
    }
    const np = newPrices.get(m.code)
    if (np === undefined) {
      notInNew.push(m)
      continue
    }
    const diffUnit = np - m.price
    rows.push({ ...m, oldPrice: m.price, newPrice: np, diffUnit, diffAmount: roundVnd(m.quantity * diffUnit) })
  }
  const increase = rows.reduce((s, r) => s + (r.diffAmount > 0 ? r.diffAmount : 0), 0)
  const decrease = rows.reduce((s, r) => s + (r.diffAmount < 0 ? r.diffAmount : 0), 0)
  return { rows, notInNew, noOldPrice, increase, decrease, total: increase + decrease }
}
