import { describe, expect, it } from 'vitest'
import { priceAdjustment } from '@/lib/rules/price-adjustment'

describe('bù chênh lệch giá vật liệu', () => {
  it('chênh lệch = khối lượng × (giá mới - giá cũ), làm tròn từng dòng; tách dòng không có trong bảng mới, dòng thiếu giá cũ', () => {
    const r = priceAdjustment(
      [
        { code: 'XM', name: 'Xi măng', unit: 'kg', quantity: 1234.5678, price: 1500 },
        { code: 'CAT', name: 'Cát', unit: 'm3', quantity: 2.5, price: 300000 },
        { code: 'DA', name: 'Đá', unit: 'm3', quantity: 1, price: 400000 },
        { code: 'THEP', name: 'Thép', unit: 'kg', quantity: 10, price: null },
      ],
      new Map([
        ['XM', 1580],
        ['CAT', 280000],
      ]),
    )
    expect(r.rows.map((x) => x.diffAmount)).toEqual([98765, -50000])
    expect(r.increase).toBe(98765)
    expect(r.decrease).toBe(-50000)
    expect(r.total).toBe(48765)
    expect(r.notInNew.map((x) => x.code)).toEqual(['DA'])
    expect(r.noOldPrice.map((x) => x.code)).toEqual(['THEP'])
  })
})
