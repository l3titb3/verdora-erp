import { roundVnd } from './money'

/**
 * Nạp sẵn danh mục định mức, tài nguyên, bảng giá (Ken yêu cầu 21/12/2026: "nhập sẵn mã định mức, hao phí... vì Ken
 * không nhớ mã"). Hàm thuần lập kế hoạch: tài nguyên đã có (cùng mã, cùng loại, cùng đơn vị) thì dùng lại; khác loại hoặc
 * khác đơn vị thì dừng, không ghi đè; mã định mức đã có trong bộ thì bỏ qua; bảng giá trùng tên thì bỏ qua.
 */

export type SeedResource = { code: string; name: string; unit: string; kind: 'VL' | 'NC' | 'MAY' }
export type SeedNorm = { code: string; name: string; unit: string; setCode: string; source: string; components: [string, number][] }

export type CatalogSeedPlan = {
  errors: string[]
  newResources: SeedResource[]
  newNorms: SeedNorm[]
  skippedNorms: string[]
}

export function planCatalogSeed(
  seed: { resources: SeedResource[]; norms: SeedNorm[] },
  existing: { resources: { code: string; kind: string; unit: string }[]; norms: { setCode: string; code: string }[]; setCodes: string[] },
): CatalogSeedPlan {
  const errors: string[] = []
  const byCode = new Map(existing.resources.map((r) => [r.code, r]))
  const seedCodes = new Set(seed.resources.map((r) => r.code))
  for (const r of seed.resources) {
    const e = byCode.get(r.code)
    if (e && (e.kind !== r.kind || e.unit !== r.unit)) errors.push(`Tài nguyên ${r.code} đã có với loại ${e.kind}, đơn vị "${e.unit}" (danh mục nạp sẵn: ${r.kind}, "${r.unit}")`)
  }
  for (const n of seed.norms) {
    if (!existing.setCodes.includes(n.setCode)) errors.push(`Chưa có bộ định mức ${n.setCode}`)
    for (const [code, qty] of n.components) {
      if (!seedCodes.has(code)) errors.push(`${n.code}: tài nguyên ${code} không có trong danh mục nạp sẵn`)
      if (!(qty > 0)) errors.push(`${n.code}: hao phí ${code} không hợp lệ`)
    }
  }
  const has = new Set(existing.norms.map((n) => `${n.setCode}|${n.code}`))
  return {
    errors: [...new Set(errors)],
    newResources: seed.resources.filter((r) => !byCode.has(r.code)),
    newNorms: seed.norms.filter((n) => !has.has(`${n.setCode}|${n.code}`)),
    skippedNorms: seed.norms.filter((n) => has.has(`${n.setCode}|${n.code}`)).map((n) => n.code),
  }
}

/** Dòng giá: giá chưa VAT làm tròn đồng (AGENTS.md); giá âm hoặc không phải số thì báo lỗi */
export function seedPriceRows(rows: [string, number][]): { code: string; price: number }[] {
  return rows.map(([code, price]) => {
    if (!Number.isFinite(price) || price < 0) throw new Error(`Giá ${code} không hợp lệ`)
    return { code, price: roundVnd(price) }
  })
}
