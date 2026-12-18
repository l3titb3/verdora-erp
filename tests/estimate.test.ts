import { describe, expect, it } from 'vitest'
import {
  estimateTotals,
  estimateWarnings,
  formatEstimateNumber,
  isPercentComponent,
  lineAmounts,
  lookupRate,
  materialSummary,
  parseComponentLines,
  parseDecimal,
  roundQuantity,
  unitCost,
  snapshotComponents,
  computeLine,
  parseComponents,
  ratesFromTables,
  quoteLinesFromEstimate,
  MANUAL_LABOR_CATEGORY,
  type CostRateRow,
  type EstimateComponent,
} from '@/lib/rules/estimate'
import { DOC_DA_TRANG_LINES } from './fixtures/doc-da-trang'

describe('Dự toán: đối chiếu bộ Dốc Đá Trắng (file 11.11)', () => {
  for (const line of DOC_DA_TRANG_LINES) {
    it(`${line.code} đơn giá và thành tiền khớp tính độc lập`, () => {
      const u = unitCost(line.components)
      expect(u.missing).toEqual([])
      expect({ vl: u.vl, nc: u.nc, m: u.m }).toEqual(line.expectedUnit)
      expect(lineAmounts(line.quantity, u)).toEqual(line.expectedAmount)
    })
  }

  it('thành phần "%" tính theo tổng các thành phần cùng loại, khớp giá trị 1% ghi trong file', () => {
    let checked = 0
    for (const line of DOC_DA_TRANG_LINES) {
      for (const pc of line.percentChecks) {
        const base = line.components
          .filter((c) => c.kind === pc.kind && !isPercentComponent(c))
          .reduce((s, c) => s + c.qty * (c.price ?? 0), 0)
        expect(base / 100).toBeCloseTo(pc.onePercent, 1)
        checked++
      }
    }
    expect(checked).toBeGreaterThan(0)
  })

  it('tổng chi phí trực tiếp 18 công tác bằng cộng các dòng đã làm tròn', () => {
    const lines = DOC_DA_TRANG_LINES.map((l) => {
      const a = lineAmounts(l.quantity, unitCost(l.components))
      return { amountVl: a.vl, amountNc: a.nc, amountM: a.m }
    })
    const t = estimateTotals(lines, { overheadBase: 'T', overheadRate: 4.3, undefinedRate: 0, profitRate: 5.5, campRate: 0, vatRate: 8 })
    expect([t.vl, t.nc, t.m]).toEqual([1188907781, 516986681, 518736790])
    expect(t.direct).toBe(2224631252)
    // CPC 4,3%, TNCT 5,5% như file 11.11
    expect(t.overhead).toBe(Math.round(2224631252 * 0.043))
    expect(t.profit).toBe(Math.round((t.direct + t.indirect) * 0.055))
    expect(t.beforeVat).toBe(t.direct + t.indirect + t.profit)
    expect(t.total).toBe(t.afterVat)
  })
})

describe('Dự toán: hàm tính', () => {
  const comps: EstimateComponent[] = [
    { code: 'V1', name: 'Xi măng', unit: 'kg', kind: 'VL', qty: 2.5, price: 1500 },
    { code: 'Z999', name: 'Vật liệu khác', unit: '%', kind: 'VL', qty: 2, price: null },
    { code: 'N1', name: 'Nhân công 3,0/7', unit: 'công', kind: 'NC', qty: 0.333, price: 227549 },
    { code: 'M1', name: 'Máy trộn', unit: 'ca', kind: 'MAY', qty: 0.1, price: null },
  ]

  it('đơn giá áp hệ số, liệt kê tài nguyên thiếu giá', () => {
    const u = unitCost(comps, { vl: 1, nc: 1.1, m: 1 })
    expect(u.vl).toBe(Math.round(2.5 * 1500 * 1.02))
    expect(u.nc).toBe(Math.round(0.333 * 227549 * 1.1))
    expect(u.m).toBe(0)
    expect(u.missing).toEqual(['M1'])
  })

  it('khối lượng làm tròn 4 chữ số thập phân', () => {
    expect(roundQuantity(1.23456)).toBe(1.2346)
    expect(lineAmounts(1.23456, { vl: 1000, nc: 0, m: 0 }).vl).toBe(1235)
  })

  it('chi phí chung tính trên nhân công (Bảng 3.4) và nhà tạm', () => {
    const t = estimateTotals([{ amountVl: 1000000, amountNc: 2000000, amountM: 0 }], {
      overheadBase: 'NC',
      overheadRate: 51,
      undefinedRate: 2,
      profitRate: 5.5,
      campRate: 1.1,
      vatRate: 8,
    })
    expect(t.overhead).toBe(1020000)
    expect(t.undefinedWork).toBe(60000)
    expect(t.indirect).toBe(1080000)
    expect(t.profit).toBe(Math.round((3000000 + 1080000) * 0.055))
    expect(t.vat).toBe(Math.round(t.beforeVat * 0.08))
    expect(t.camp).toBe(Math.round(t.beforeVat * 0.011 * 1.08))
    expect(t.total).toBe(t.afterVat + t.camp)
  })

  it('tra tỷ lệ theo ngưỡng quy mô (Bảng 3.3 HTKT) và bảng không ngưỡng (Bảng 3.6)', () => {
    const bands: Array<[number | null, number]> = [
      [40, 5.5], [60, 5.3], [100, 5.0], [300, 4.8], [500, 4.5], [750, 4.4], [1000, 4.3], [null, 4.0],
    ]
    const rows: CostRateRow[] = bands.map(([upToBillion, rate]) => ({ kind: 'CPC_TRUC_TIEP', category: 'HTKT', upToBillion, rate }))
    rows.push({ kind: 'TNCT', category: 'HTKT', upToBillion: null, rate: 5.5 })
    expect(lookupRate(rows, 'CPC_TRUC_TIEP', 'HTKT', 2.2)).toBe(5.5)
    expect(lookupRate(rows, 'CPC_TRUC_TIEP', 'HTKT', 40)).toBe(5.5)
    expect(lookupRate(rows, 'CPC_TRUC_TIEP', 'HTKT', 40.1)).toBe(5.3)
    expect(lookupRate(rows, 'CPC_TRUC_TIEP', 'HTKT', 1000)).toBe(4.3)
    expect(lookupRate(rows, 'CPC_TRUC_TIEP', 'HTKT', 1500)).toBe(4.0)
    expect(lookupRate(rows, 'CPC_TRUC_TIEP', 'HTKT', null)).toBeNull()
    expect(lookupRate(rows, 'TNCT', 'HTKT', null)).toBe(5.5)
    expect(lookupRate(rows, 'TNCT', 'DAN_DUNG', 10)).toBeNull()
  })

  it('số dự toán DT-VDR-YYYY-NNN', () => {
    expect(formatEstimateNumber(1, 2026)).toBe('DT-VDR-2026-001')
    expect(formatEstimateNumber(123, 2027)).toBe('DT-VDR-2027-123')
  })

  it('đọc hao phí dán từ bảng định mức', () => {
    const r = parseComponentLines('N1 | 0,333\nV1\t2.5\n\nX | abc\nchỉ mã')
    expect(r.rows).toEqual([
      { code: 'N1', qty: 0.333 },
      { code: 'V1', qty: 2.5 },
    ])
    expect(r.errors).toHaveLength(2)
    expect(parseDecimal('1.025,5')).toBe(1025.5)
    expect(parseDecimal('4,41')).toBe(4.41)
    expect(parseDecimal('')).toBeNull()
  })

  it('tổng hợp vật tư cộng theo tài nguyên, bỏ thành phần %', () => {
    const s = materialSummary([
      { quantity: 2, kVl: 1, kNc: 1, kM: 1, components: comps },
      { quantity: 1, kVl: 1, kNc: 1, kM: 1, components: comps },
    ])
    const v1 = s.find((r) => r.code === 'V1')
    expect(v1?.quantity).toBe(7.5)
    expect(v1?.amount).toBe(11250)
    expect(s.find((r) => r.code === 'Z999')).toBeUndefined()
    expect(s.map((r) => r.kind)).toEqual(['VL', 'NC', 'MAY'])
  })

  it('cảnh báo bảng giá cũ, bảng thử nghiệm, thiếu giá', () => {
    const w = estimateWarnings({
      estimateDate: new Date(Date.UTC(2026, 11, 18)),
      materialTableDate: new Date(Date.UTC(2026, 7, 1)),
      staleMonths: 3,
      usesTestTable: true,
      unverifiedBases: ['QĐ 646/QĐ-SXD'],
      expiredQuotes: [],
      missingPrices: ['M1', 'M1'],
      noRates: true,
    })
    expect(w).toHaveLength(5)
    expect(w.some((x) => x.includes('3 tháng'))).toBe(true)
    expect(w.some((x) => x.endsWith('M1.'))).toBe(true)
    const ok = estimateWarnings({
      estimateDate: new Date(Date.UTC(2026, 11, 18)),
      materialTableDate: new Date(Date.UTC(2026, 10, 1)),
      staleMonths: 3,
      usesTestTable: false,
      unverifiedBases: [],
      expiredQuotes: [],
      missingPrices: [],
      noRates: false,
    })
    expect(ok).toEqual([])
  })
})

describe('Dự toán: chụp giá, tra bộ tỷ lệ', () => {
  it('chụp giá theo loại tài nguyên, thành phần % không lấy giá', () => {
    const prices = { VL: new Map([['V1', 1500]]), NC: new Map([['N1', 227549]]), MAY: new Map<string, number>() }
    const snap = snapshotComponents(
      [
        { code: 'V1', name: 'Xi măng', unit: 'kg', kind: 'VL', qty: 2 },
        { code: 'Z999', name: 'Vật liệu khác', unit: '%', kind: 'VL', qty: 1 },
        { code: 'N1', name: 'Nhân công', unit: 'công', kind: 'NC', qty: 1 },
        { code: 'M1', name: 'Máy', unit: 'ca', kind: 'MAY', qty: 1 },
      ],
      prices,
    )
    expect(snap.map((c) => c.price)).toEqual([1500, null, 227549, null])
    const line = computeLine(snap, 2, { vl: 1, nc: 1, m: 1 })
    expect(line.unitVl).toBe(3030)
    expect(line.amountNc).toBe(455098)
    expect(line.missing).toEqual(['M1'])
    expect(parseComponents(JSON.parse(JSON.stringify(snap)))).toEqual(snap)
  })

  it('tra bộ tỷ lệ HTKT, có nhà tạm còn lại', () => {
    const rows: CostRateRow[] = [
      { kind: 'CPC_TRUC_TIEP', category: 'Hạ tầng kỹ thuật', upToBillion: 40, rate: 5.5 },
      { kind: 'CPC_TRUC_TIEP', category: 'Hạ tầng kỹ thuật', upToBillion: null, rate: 4.0 },
      { kind: 'CPC_NHAN_CONG', category: MANUAL_LABOR_CATEGORY, upToBillion: 15, rate: 51 },
      { kind: 'KHONG_XD_KL', category: 'Hạ tầng kỹ thuật', upToBillion: null, rate: 2 },
      { kind: 'TNCT', category: 'Hạ tầng kỹ thuật', upToBillion: null, rate: 5.5 },
      { kind: 'NHA_TAM', category: 'Công trình xây dựng còn lại', upToBillion: 15, rate: 1.1 },
    ]
    const r = ratesFromTables(rows, { workCategory: 'Hạ tầng kỹ thuật', overheadBase: 'T', includeUndefined: false, campCategory: 'Công trình xây dựng còn lại', scaleBillion: 2.2, laborBillion: 0.5 })
    expect([r.overheadRate, r.undefinedRate, r.profitRate, r.campRate]).toEqual([5.5, 0, 5.5, 1.1])
    const m = ratesFromTables(rows, { workCategory: 'Hạ tầng kỹ thuật', overheadBase: 'NC', includeUndefined: true, campCategory: null, scaleBillion: 2.2, laborBillion: 0.5 })
    expect([m.overheadRate, m.undefinedRate, m.campRate]).toEqual([51, 2, 0])
  })
})

describe('Dự toán: lập báo giá nháp', () => {
  it('tách nhóm A, B, C theo đơn giá trực tiếp; nhóm D chi phí gián tiếp, nhà tạm chưa thuế', () => {
    const lines = [
      { code: 'AB.1', name: 'Đào đất', unit: '100m3', quantity: 2.0905, unitVl: 0, unitNc: 1000, unitM: 5000 },
      { code: 'BG', name: 'Cây xoài', unit: 'cây', quantity: 10, unitVl: 2000000, unitNc: 0, unitM: 0 },
    ]
    const q = quoteLinesFromEstimate(lines, { overhead: 100, undefinedWork: 0, profit: 50, beforeVat: 1000000 }, { campRate: 1.1 })
    expect(q.map((l) => l.costGroup)).toEqual(['A', 'B', 'C', 'D', 'D', 'D'])
    expect(q[0]).toMatchObject({ name: 'Cây xoài', quantity: 10, unitPrice: 2000000, unitCost: 2000000 })
    expect(q[3]).toMatchObject({ name: 'Chi phí chung', unitPrice: 100, unitCost: 0 })
    expect(q[5].unitPrice).toBe(11000)
  })
})
