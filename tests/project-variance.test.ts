import { describe, expect, it } from 'vitest'
import { categoryVariance, lineVariance } from '@/lib/rules/project-variance'

describe('so sánh dự toán với chi phí thực tế', () => {
  it('theo khoản mục: so với dự toán công trình, không có thì so với dự toán định mức', () => {
    const actual = { VAT_TU: 110, NHAN_CONG: 40, MAY_VC: 0, KHAC: 5 }
    const withBudget = categoryVariance({ vl: 90, nc: 50, m: 10 }, { VAT_TU: 100, NHAN_CONG: 50, MAY_VC: 10, KHAC: 0 }, actual)
    expect(withBudget.map((r) => r.diff)).toEqual([10, -10, -10, 5])
    expect(withBudget[0].percent).toBe(10)
    expect(withBudget[3].percent).toBeNull()
    const noBudget = categoryVariance({ vl: 100, nc: 50, m: 10 }, null, actual)
    expect(noBudget.map((r) => r.diff)).toEqual([10, -10, -10, null])
    expect(noBudget[3].estimate).toBeNull()
  })

  it('theo dòng công tác: cộng tiền, khối lượng các khoản đã gắn; phần chưa gắn cộng riêng', () => {
    const lines = [
      { id: 'a', code: 'BG', name: 'Cây chà là', unit: 'cây', section: null, quantity: 24, amount: 1000 },
      { id: 'b', code: 'AB.1', name: 'Đào', unit: 'm3', section: null, quantity: 10, amount: 500 },
    ]
    const r = lineVariance(lines, [
      { estimateLineId: 'a', quantity: 20, amount: 900 },
      { estimateLineId: 'a', quantity: 5, amount: 300 },
      { estimateLineId: 'b', quantity: null, amount: 100 },
      { estimateLineId: null, quantity: null, amount: 70 },
      { estimateLineId: 'dong-phien-ban-cu', quantity: 1, amount: 30 },
    ])
    expect(r.rows[0]).toMatchObject({ actualAmount: 1200, actualQuantity: 25, diff: 200, percent: 20, costCount: 2, costsWithoutQuantity: 0 })
    expect(r.rows[1]).toMatchObject({ actualAmount: 100, actualQuantity: null, diff: -400, costsWithoutQuantity: 1 })
    expect(r.tagged).toBe(1300)
    expect(r.untagged).toBe(100)
  })
})
