import { selectedCount } from './cad-analysis'
import { normalizeName } from './cad-text'

/**
 * Đưa số lượng đếm từ bản vẽ vào dự toán (mục 1C): chỉ ký hiệu người lập đã xác nhận là cây và đã chọn giá.
 * Ký hiệu còn số lượng trong khu vực đã chọn mà chưa xác nhận thì chặn, không tự bỏ qua (Ken: không chắc thì đánh dấu, không gán bừa).
 */

export const CAD_DECISIONS = ['CAY', 'KHONG_PHAI_CAY', 'BO_QUA'] as const
export type CadDecision = (typeof CAD_DECISIONS)[number]

export const CAD_DECISION_LABEL: Record<CadDecision, string> = {
  CAY: 'Cây, đưa vào dự toán',
  KHONG_PHAI_CAY: 'Không phải cây',
  BO_QUA: 'Bỏ qua (ngoài phạm vi)',
}

export type CadPushSymbol = {
  id: string
  label: string
  decision: string | null
  plantName: string | null
  priceItemId: string | null
  areaCounts: Record<string, number>
  pushed: boolean
}

export type CadPushLine = { priceItemId: string; quantity: number; symbolIds: string[]; labels: string[] }

export function cadPushPlan(symbols: CadPushSymbol[], selectedAreas: Set<string>) {
  const undecided: CadPushSymbol[] = []
  const missingPrice: CadPushSymbol[] = []
  const alreadyPushed: CadPushSymbol[] = []
  const byPrice = new Map<string, CadPushLine>()
  for (const s of symbols) {
    const qty = selectedCount(s.areaCounts, selectedAreas)
    if (qty <= 0) continue
    if (!s.decision) {
      undecided.push(s)
      continue
    }
    if (s.decision !== 'CAY') continue
    if (s.pushed) {
      alreadyPushed.push(s)
      continue
    }
    if (!s.priceItemId) {
      missingPrice.push(s)
      continue
    }
    // Hai ký hiệu cùng một loại cây, cùng giá: cộng thành một dòng
    const line = byPrice.get(s.priceItemId) ?? { priceItemId: s.priceItemId, quantity: 0, symbolIds: [], labels: [] }
    line.quantity += qty
    line.symbolIds.push(s.id)
    line.labels.push(`${s.label}: ${qty}`)
    byPrice.set(s.priceItemId, line)
  }
  return { lines: [...byPrice.values()], undecided, missingPrice, alreadyPushed }
}

/**
 * Gợi ý hạng mục báo giá cho tên cây: tên báo giá trùng hoặc có chứa tên cây (bỏ dấu, bỏ chữ "cây").
 * Chỉ gợi ý khi có đúng một hạng mục phù hợp; nhiều quy cách khác nhau thì để người lập chọn.
 */
export function suggestPriceItem(plantName: string | null, items: { id: string; name: string }[]): string | null {
  if (!plantName) return null
  const strip = (s: string) => ` ${normalizeName(s).replace(/^cay /, '')} `
  const key = strip(plantName.split(' - ')[0])
  if (key.trim().length < 2) return null
  const exact = items.filter((i) => strip(i.name) === key)
  if (exact.length === 1) return exact[0].id
  const hits = items.filter((i) => strip(i.name).includes(key))
  return hits.length === 1 ? hits[0].id : null
}
