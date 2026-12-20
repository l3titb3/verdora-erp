import { describe, expect, it } from 'vitest'
import type { QuickSegment } from '../src/lib/rules/quick-price'
import { estimatePricing, groupByItem, investorTotal, itemSummaries, parseInvestorCosts, priceStructure } from '../src/lib/rules/estimate-pricing'
import { TEMPLATES, expandTemplate, findTemplate } from '../src/lib/rules/estimate-templates'

// Thông số mảng Thi công theo dữ liệu khởi tạo (QT-KD-01, 05.1, QC-KD-01); chi phí chung 14% (CompanySetting)
const THI_CONG: QuickSegment = { name: 'Thi công cảnh quan', targetMarginMin: 25, targetMarginMax: 35, floorMargin: null, contributionFloor: 15, largeOrderMinValue: null, brokerRate: 5, brokerRenewalRate: null }
const MOI: QuickSegment = { name: 'Mảng mới', targetMarginMin: null, targetMarginMax: null, floorMargin: null, contributionFloor: null, largeOrderMinValue: null, brokerRate: null, brokerRenewalRate: null }
const settings = { overheadRate: 14, warrantyReservePct: 3, quoteGdThreshold: 50_000_000, gdSignLimit: 250_000_000, hdtvThreshold: 500_000_000 }
const opts = { hasBroker: false, isRenewal: false, warranty: false, vatRate: 8, level: 'MID' as const }

describe('giá bán, lãi lỗ của dự toán (số mẫu giao diện KCN Dốc Đá Trắng, Ken duyệt 20/12/2026)', () => {
  // T = 6.101.134.660 (N1 + D2), GXDTT theo TT 36 (Hạ tầng kỹ thuật, 5,5% / 2% / 5,5%) = 6.919.449.346
  const T = 6_101_134_660
  const G = 6_919_449_346
  const p = estimatePricing(T, THI_CONG, opts, settings, { statePrice: G })

  it('giá sàn theo LNĐG 15% sau chi phí chung 14%', () => {
    expect(p.floor?.price).toBe(8_593_147_408)
  })

  it('giá khuyến nghị biên giữa khoảng 30%, gồm VAT 8%', () => {
    expect(p.recommended?.price).toBe(8_715_906_657)
    expect(p.recommended?.total).toBe(9_413_179_190)
    expect(p.scenarios.find((s) => s.key === 'RECOMMENDED')?.verdict.key).toBe('DAT')
  })

  it('bán bằng dự toán Nhà nước chưa VAT thì lỗ sau chi phí chung', () => {
    const s = p.scenarios.find((x) => x.key === 'STATE')!
    expect(s.analysis.gross).toBe(818_314_686)
    expect(s.analysis.overhead).toBe(968_722_908)
    expect(s.analysis.contribution).toBe(-150_408_222)
    expect(s.verdict.key).toBe('LO')
    expect(p.warnings.some((w) => w.tone === 'danger' && w.text.includes('150.408.222'))).toBe(true)
  })

  it('giá nhập thử dưới sàn nhưng còn lãi: Dưới giá sàn', () => {
    const t = estimatePricing(T, THI_CONG, opts, settings, { testPrice: 8_000_000_000 })
    const s = t.scenarios.find((x) => x.key === 'TEST')!
    expect(s.analysis.contribution).toBeGreaterThan(0)
    expect(s.verdict.key).toBe('DUOI_SAN')
  })

  it('mảng chưa có biên mục tiêu: không đưa giá khuyến nghị', () => {
    const m = estimatePricing(T, MOI, opts, settings, { statePrice: G })
    expect(m.recommended).toBeNull()
    expect(m.floor).toBeNull()
    expect(m.scenarios.find((x) => x.key === 'STATE')?.verdict.key).toBe('LO')
  })

  it('cơ cấu giá cộng đúng bằng giá bán', () => {
    const a = p.recommended!
    const rows = priceStructure(a, { vl: 5_396_636_421, nc: 288_738_423, m: 415_759_816 })
    expect(rows.reduce((s, r) => s + r.amount, 0)).toBe(a.price)
  })
})

describe('chia dòng theo hạng mục', () => {
  const items = [{ id: 'n1', name: 'Tuyến N1' }, { id: 'd2', name: 'Tuyến D2' }]
  const line = (itemId: string | null, section: string | null, vl: number) => ({ itemId, section, amountVl: vl, amountNc: 0, amountM: 0 })
  const rates = { overheadBase: 'T' as const, overheadRate: 5.5, undefinedRate: 2, profitRate: 5.5, campRate: 0, vatRate: 8 }

  it('dòng chưa gắn hạng mục vào phần chung ở cuối', () => {
    const g = groupByItem(items, [line('n1', 'A', 1), line(null, 'B', 2), line('d2', 'A', 3)])
    expect(g.map((x) => [x.id, x.lines.length])).toEqual([['n1', 1], ['d2', 1], [null, 1]])
  })

  it('không chia hạng mục: một nhóm toàn công trình', () => {
    expect(groupByItem([], [line(null, null, 1)]).map((x) => x.name)).toEqual(['Toàn công trình'])
  })

  it('tổng hợp từng hạng mục và nhóm công việc', () => {
    const s = itemSummaries(items, [line('n1', 'Cây trồng', 1_000_000), line('n1', 'Cây trồng', 500_000), line('d2', null, 2_000_000)], rates)
    expect(s[0].totals.direct).toBe(1_500_000)
    expect(s[0].sections).toEqual([{ name: 'Cây trồng', amount: 1_500_000 }])
    expect(s[1].sections).toEqual([{ name: 'Khác', amount: 2_000_000 }])
    expect(s).toHaveLength(2)
  })
})

describe('tổng mức đầu tư tham khảo', () => {
  it('đọc dữ liệu nhập tay, bỏ khoản không hợp lệ, cộng với chi phí xây dựng', () => {
    const c = parseInvestorCosts({ qlda: { amount: 1_000.4, note: 'Tạm tính' }, tv: { amount: 'x' }, abc: { amount: 5 } })
    expect(c.qlda).toEqual({ amount: 1_000, note: 'Tạm tính' })
    expect(c.tv).toEqual({ amount: null, note: null })
    expect(investorTotal(10_000, c)).toBe(11_000)
  })
})

describe('mẫu cấu kiện cây xanh (hệ số theo file KCN Dốc Đá Trắng bản 11.11)', () => {
  it('44 giàn hoa giấy ra đúng khối lượng tuyến N1', () => {
    const rows = expandTemplate(findTemplate('GIAN_HOA_GIAY')!, 44)
    const q = (purpose: string) => rows.find((r) => r.row.purpose === purpose)!.quantity
    expect(q('Phá đá hố trồng hoa giấy, đá cấp IV')).toBe(0.2317)
    expect(q('Phá đá móng giàn, đá cấp IV')).toBe(1.1594)
    expect(q('Đào móng giàn phần đất, đất cấp III')).toBe(0.1122)
    expect(q('Bê tông lót móng đá 2x4 mác 100')).toBe(7.48)
    expect(q('Bê tông móng đá 1x2 mác 250')).toBe(59.048)
    expect(q('Ván khuôn móng giàn')).toBe(2.5388)
    expect(q('Đắp đất móng giàn, đầm cầm tay')).toBe(0.6248)
    expect(q('Cốt thép móng đường kính ≤ 10 mm')).toBe(1.2324)
    expect(q('Cốt thép móng đường kính > 10 mm')).toBe(2.4332)
    expect(q('Gia công đỉnh móng giàn')).toBe(1.1497)
    expect(q('Sơn mạ kẽm đỉnh móng')).toBe(12.32)
    expect(q('Lắp dựng khung giàn hoa giấy')).toBe(5.9334)
    expect(q('Cây hoa giấy trồng giàn')).toBe(44)
    expect(rows[0].note).toBe('Đào hố trồng hoa giấy, đất cấp III: N × 0,1215 / 100 (N = 44 giàn)')
  })

  it('cọc chống 4 cọc mỗi cây; diện tích dùng ký hiệu S', () => {
    expect(expandTemplate(findTemplate('HO_CAY_BONG_MAT')!, 24).find((r) => r.row.type === 'STAKE')!.quantity).toBe(96)
    const co = expandTemplate(findTemplate('THAM_CO_NEN_DA')!, 5321.46)
    expect(co[0].quantity).toBe(5.3215)
    expect(co[0].note).toContain('(S = 5.321,46 m2)')
  })

  it('mỗi mẫu có đúng một dòng cây và mã định mức có đơn vị', () => {
    for (const t of TEMPLATES) {
      expect(t.rows.filter((r) => r.type === 'PLANT')).toHaveLength(1)
      for (const r of t.rows) if (r.type === 'NORM') expect(r.unit).not.toBe('')
    }
  })
})
