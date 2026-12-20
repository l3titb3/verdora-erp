import { describe, expect, it } from 'vitest'
import { SEED_NORMS, SEED_PLANT_QUOTE, SEED_PRICES, SEED_RESOURCES } from '../src/lib/catalog/doc-da-trang-1111'
import { planCatalogSeed, seedPriceRows } from '../src/lib/rules/catalog-seed'
import { unitCost, type EstimateComponent } from '../src/lib/rules/estimate'

const price = new Map<string, number>(seedPriceRows([...SEED_PRICES.NC, ...SEED_PRICES.MAY, ...SEED_PRICES.VL]).map((r) => [r.code, r.price]))
const res = new Map(SEED_RESOURCES.map((r) => [r.code, r]))
const comps = (code: string): EstimateComponent[] =>
  SEED_NORMS.find((n) => n.code === code)!.components.map(([c, qty]) => {
    const r = res.get(c)!
    return { code: c, name: r.name, unit: r.unit, kind: r.kind, qty, price: r.unit === '%' ? null : (price.get(c) ?? null) }
  })

describe('danh mục nạp sẵn từ file 11.11 Dốc Đá Trắng (Ken yêu cầu 21/12/2026)', () => {
  it('đủ 18 mã định mức, 49 tài nguyên, báo giá 16 dòng; mã không trùng', () => {
    expect(SEED_NORMS).toHaveLength(18)
    expect(SEED_RESOURCES).toHaveLength(49)
    expect(SEED_PLANT_QUOTE.items).toHaveLength(16)
    expect(new Set(SEED_RESOURCES.map((r) => r.code)).size).toBe(49)
    expect(new Set(SEED_PLANT_QUOTE.items.map((i) => i[0])).size).toBe(16)
    expect(SEED_PLANT_QUOTE.items.some((i) => res.has(i[0]))).toBe(false)
  })

  it('mọi thành phần định mức có trong danh mục tài nguyên và có giá (trừ thành phần %)', () => {
    for (const n of SEED_NORMS) {
      for (const [c] of n.components) {
        const r = res.get(c)
        expect(r, `${n.code} ${c}`).toBeDefined()
        if (r!.unit !== '%') expect(price.has(c), `${n.code} ${c}`).toBe(true)
      }
    }
  })

  it('số nguyên văn file 11.11: nhân công nhóm 1 227.549 đ/công, máy đào 1,25 m3 4.684.368 đ/ca; AB.25123 hao phí 4,41 công, 0,321 ca', () => {
    expect(price.get('N1')).toBe(227549)
    expect(price.get('M101.0105')).toBe(4684368)
    expect(SEED_NORMS[0]).toMatchObject({ code: 'AB.25123', unit: '100m3', components: [['N1', 4.41], ['M101.0105', 0.321]] })
  })

  it('đơn giá tính ra khớp lần chạy thử 20/12/2026 (vật liệu khác % tính trên giá đến hiện trường, Ken chốt)', () => {
    expect(unitCost(comps('AB.25123'))).toMatchObject({ vl: 0, nc: 1003491, m: 1503682, missing: [] })
    expect(unitCost(comps('AF.11210'))).toMatchObject({ vl: 1125285, nc: 336431, m: 67439, missing: [] })
    expect(unitCost(comps('AI.11911'))).toMatchObject({ vl: 19378150, nc: 5688682, m: 3048145, missing: [] })
    expect(unitCost(comps('SB.82220'))).toMatchObject({ vl: 66608, nc: 30904, m: 0, missing: [] })
  })

  it('SB.82220 thuộc phần sửa chữa (Phụ lục VI), còn lại Phụ lục II', () => {
    expect(SEED_NORMS.filter((n) => n.setCode === 'TT38-2026-PL6').map((n) => n.code)).toEqual(['SB.82220'])
  })

  it('báo giá cây: tên, giá nguyên văn file (cây Chà là 26.400.000 đ, cọc chống 54.000 đ)', () => {
    expect(SEED_PLANT_QUOTE.items.find((i) => i[0] === 'CX.CL')).toEqual(['CX.CL', 'Cây Chà Là ĐK20-25CM,H=3-4M', 'cây', 26400000, 19])
    expect(SEED_PLANT_QUOTE.items.find((i) => i[0] === 'CX.COC')?.[3]).toBe(54000)
  })
})

describe('kế hoạch nạp danh mục', () => {
  const seed = { resources: SEED_RESOURCES, norms: SEED_NORMS }
  const sets = ['TT38-2026-PL2', 'TT38-2026-PL6', 'QD38-BXD-2025']

  it('cơ sở dữ liệu trống: nạp tất cả', () => {
    const p = planCatalogSeed(seed, { resources: [], norms: [], setCodes: sets })
    expect(p.errors).toEqual([])
    expect(p.newResources).toHaveLength(49)
    expect(p.newNorms).toHaveLength(18)
  })

  it('chạy lại: phần đã có thì bỏ qua', () => {
    const p = planCatalogSeed(seed, { resources: SEED_RESOURCES, norms: SEED_NORMS.map((n) => ({ setCode: n.setCode, code: n.code })), setCodes: sets })
    expect(p.errors).toEqual([])
    expect(p.newResources).toHaveLength(0)
    expect(p.newNorms).toHaveLength(0)
    expect(p.skippedNorms).toHaveLength(18)
  })

  it('tài nguyên cùng mã khác đơn vị hoặc khác loại: dừng, không ghi đè', () => {
    const p = planCatalogSeed(seed, { resources: [{ code: 'N1', kind: 'NC', unit: 'giờ' }, { code: 'A24.0180', kind: 'NC', unit: 'm3' }], norms: [], setCodes: sets })
    expect(p.errors).toHaveLength(2)
    expect(p.errors[0]).toContain('N1')
  })

  it('thiếu bộ định mức: báo lỗi', () => {
    const p = planCatalogSeed(seed, { resources: [], norms: [], setCodes: ['TT38-2026-PL2'] })
    expect(p.errors).toEqual(['Chưa có bộ định mức TT38-2026-PL6'])
  })

  it('giá làm tròn đồng, giá âm báo lỗi', () => {
    expect(seedPriceRows([['A', 1678.0614]])).toEqual([{ code: 'A', price: 1678 }])
    expect(() => seedPriceRows([['A', -1]])).toThrow()
  })
})
