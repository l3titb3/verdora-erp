import { describe, expect, it } from 'vitest'
import { quickPrice, type QuickInput, type QuickSegment } from '../src/lib/rules/quick-price'

// Thông số mảng theo dữ liệu khởi tạo (QT-KD-01, 05.1, QC-KD-01); chi phí chung 14% (CompanySetting)
const THI_CONG: QuickSegment = { name: 'Thi công cảnh quan', targetMarginMin: 25, targetMarginMax: 35, floorMargin: null, contributionFloor: 15, largeOrderMinValue: null, brokerRate: 5, brokerRenewalRate: null }
const BAN_LE: QuickSegment = { name: 'Bán lẻ cây, chậu', targetMarginMin: 40, targetMarginMax: 50, floorMargin: 30, contributionFloor: null, largeOrderMinValue: null, brokerRate: null, brokerRenewalRate: null }
const MOI: QuickSegment = { name: 'Mảng mới', targetMarginMin: null, targetMarginMax: null, floorMargin: null, contributionFloor: null, largeOrderMinValue: null, brokerRate: null, brokerRenewalRate: null }
const settings = { overheadRate: 14, warrantyReservePct: 3, quoteGdThreshold: 50_000_000, gdSignLimit: 250_000_000, hdtvThreshold: 500_000_000 }

const base: QuickInput = {
  lines: [
    { kind: 'VAT_TU', name: 'Cây', unit: 'cây', quantity: 100, unitCost: 500_000, wastagePct: 5 },
    { kind: 'NHAN_CONG', name: 'Công trồng', unit: 'công', quantity: 100, unitCost: 300_000, wastagePct: 0 },
    { kind: 'VAN_CHUYEN', name: 'Xe tải', unit: 'chuyến', quantity: 4, unitCost: 2_500_000, wastagePct: 0 },
  ],
  contingencyPct: 5,
  hasBroker: false,
  isRenewal: false,
  warranty: true,
  vatRate: 8,
  level: 'MID',
}

describe('tính giá nhanh', () => {
  it('giá vốn gồm hao hụt vật tư và dự phòng phát sinh', () => {
    const r = quickPrice(base, THI_CONG, settings)
    expect(r.wastageTotal).toBe(2_500_000)
    expect(r.direct).toBe(92_500_000)
    expect(r.contingency).toBe(4_625_000)
    expect(r.cost).toBe(97_125_000)
  })

  it('giá theo biên mục tiêu thấp hơn sàn LNĐG thì nâng lên giá sàn, LNĐG đạt sàn', () => {
    const r = quickPrice(base, THI_CONG, settings)
    // sàn = 97.125.000 / (1 - (3 + 14 + 15)%) = 142.830.882
    expect(r.floor?.price).toBe(142_830_882)
    expect(r.raisedToFloor).toBe(true)
    expect(r.recommended?.price).toBe(142_830_882)
    expect(r.recommended!.contribution * 100).toBeGreaterThanOrEqual(15 * r.recommended!.price - 100)
    expect(r.recommended?.vat).toBe(11_426_471)
  })

  it('không cam kết bảo hành: giá giữa khoảng 30% cao hơn sàn nên giữ nguyên', () => {
    const r = quickPrice({ ...base, warranty: false }, THI_CONG, settings)
    expect(r.floor?.price).toBe(136_795_775)
    expect(r.raisedToFloor).toBe(false)
    expect(r.recommended?.price).toBe(138_750_000)
    expect(r.levels.map((l) => l.key)).toEqual(['FLOOR', 'RECOMMENDED', 'LOW', 'HIGH'])
  })

  it('có môi giới: trừ 5% vào giá sàn', () => {
    const r = quickPrice({ ...base, hasBroker: true }, THI_CONG, settings)
    expect(r.floor?.price).toBe(Math.round(97_125_000 / (1 - 0.37)))
    expect(r.recommended?.brokerRate).toBe(5)
  })

  it('bán lẻ: sàn theo biên LN gộp 30%', () => {
    const r = quickPrice({ ...base, warranty: false }, BAN_LE, settings)
    expect(r.floor?.price).toBe(138_750_000)
    expect(r.recommended?.price).toBe(Math.round(97_125_000 / 0.55))
  })

  it('cảnh báo: thiếu giá, chưa nhập hao hụt, mảng chưa có biên mục tiêu', () => {
    const r = quickPrice(
      { ...base, contingencyPct: 0, lines: [{ kind: 'VAT_TU', name: 'Cỏ', unit: 'm2', quantity: 10, unitCost: null, wastagePct: 0 }] },
      MOI,
      settings,
    )
    expect(r.recommended).toBeNull()
    const text = r.warnings.map((w) => w.text).join('\n')
    expect(text).toContain('chưa có giá: Cỏ')
    expect(text).toContain('chưa nhập % hao hụt')
    expect(text).toContain('chưa có biên lợi nhuận mục tiêu')
    expect(text).toContain('Chưa nhập dự phòng phát sinh')
    expect(text).toContain('Chưa có chi phí nhân công')
  })
})
