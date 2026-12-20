import { describe, expect, it } from 'vitest'
import { buildCustomerQuote, customerUnit, defaultQuoteNotes, parseQuoteDoc, roundToStep, type QuoteSourceLine } from '../src/lib/rules/estimate-quote'

const line = (p: Partial<QuoteSourceLine> & { quantity: number; amountVl: number }): QuoteSourceLine => ({ section: null, code: 'X', name: 'Công tác', unit: 'cây', amountNc: 0, amountM: 0, ...p })

describe('báo giá gửi khách lập từ dự toán (Ken yêu cầu 21/12/2026)', () => {
  const lines = [
    line({ code: 'CX.CL', name: 'Cây Chà Là ĐK20-25CM,H=3-4M', quantity: 10, amountVl: 264_000_000, section: 'Cây trồng' }),
    line({ code: 'AB.25123', name: 'Đào hố', unit: '100m3', quantity: 0.4027, amountVl: 0, amountNc: 404_106, amountM: 605_533, section: 'Hố trồng' }),
  ]
  const cost = 264_000_000 + 404_106 + 605_533

  it('chia mức giá theo tỷ lệ đều trên chi phí từng dòng, làm tròn đơn giá đến trăm đồng', () => {
    const target = 330_000_000
    const q = buildCustomerQuote([{ name: null, lines }], target, { mode: 'LINE', step: 100, vatRate: 8, roundTotal: true })
    expect(q.cost).toBe(cost)
    const k = target / cost
    expect(q.groups[0].rows[0]).toMatchObject({ quantity: 10, unitPrice: roundToStep((264_000_000 / 10) * k, 100) })
    // Đơn vị 100m3 đổi về m3: 0,4027 x 100 = 40,27 m3
    const r1 = q.groups[0].rows[1]
    expect(r1).toMatchObject({ unit: 'm3', quantity: 40.27 })
    expect(r1.unitPrice).toBe(roundToStep(((404_106 + 605_533) / 40.27) * k, 100))
    expect(r1.amount).toBe(Math.round(40.27 * r1.unitPrice))
    expect(q.subtotal).toBe(q.groups[0].rows[0].amount + r1.amount)
    expect(q.diff).toBe(q.subtotal - target)
    expect(Math.abs(q.diff)).toBeLessThan(1000)
    expect(q.vat).toBe(Math.round(q.subtotal * 0.08))
    expect(q.total).toBe(q.subtotal + q.vat)
    expect(q.rounded % 1000).toBe(0)
    expect(Math.abs(q.rounded - q.total)).toBeLessThanOrEqual(500)
  })

  it('đổi đơn vị định mức có hệ số về đơn vị gốc', () => {
    expect(customerUnit('100m3')).toEqual({ unit: 'm3', factor: 100 })
    expect(customerUnit('1m2')).toEqual({ unit: 'm2', factor: 1 })
    expect(customerUnit('100 m2')).toEqual({ unit: 'm2', factor: 100 })
    expect(customerUnit('tấn')).toEqual({ unit: 'tấn', factor: 1 })
    expect(customerUnit('m3')).toEqual({ unit: 'm3', factor: 1 })
  })

  it('gộp theo nhóm công việc: mỗi nhóm một dòng trọn gói', () => {
    const q = buildCustomerQuote([{ name: 'Tuyến N1', lines }], cost, { mode: 'SECTION', step: 1, vatRate: 10, roundTotal: false })
    expect(q.groups[0].name).toBe('Tuyến N1')
    expect(q.groups[0].rows.map((r) => [r.name, r.unit, r.quantity, r.amount])).toEqual([
      ['Cây trồng', 'trọn gói', 1, 264_000_000],
      ['Hố trồng', 'trọn gói', 1, 1_009_639],
    ])
    expect(q.subtotal).toBe(cost)
    expect(q.rounded).toBe(q.total)
  })

  it('bỏ dòng khối lượng 0, nhóm rỗng; mức giá 0 thì đơn giá 0', () => {
    const q = buildCustomerQuote([{ name: 'A', lines: [line({ quantity: 0, amountVl: 0 })] }, { name: 'B', lines }], 0, { mode: 'LINE', step: 100, vatRate: 8, roundTotal: true })
    expect(q.groups.map((g) => g.name)).toEqual(['B'])
    expect(q.subtotal).toBe(0)
  })

  it('thông số lưu sai thì lấy mặc định; ghi chú mặc định theo báo giá Ngọc Hội', () => {
    expect(parseQuoteDoc({ basis: 'X', step: 7, mode: 'Y', manual: { ALL: -5, hm1: 1e9 } })).toMatchObject({ basis: 'RECOMMENDED', step: 1, mode: 'LINE', roundTotal: true, manual: { hm1: 1e9 } })
    expect(parseQuoteDoc({ roundTotal: false, recipient: '  ' })).toMatchObject({ roundTotal: false, recipient: null })
    expect(defaultQuoteNotes(15)).toContain('Báo giá có hiệu lực 15 ngày kể từ ngày lập.')
    expect(defaultQuoteNotes(15)).toContain('Hình thức thanh toán: chuyển khoản.')
  })
})
