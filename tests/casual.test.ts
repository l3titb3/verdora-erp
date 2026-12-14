import { describe, expect, it } from 'vitest'
import {
  casualAmounts,
  cashNotAllowed,
  cashWarning,
  checkCasual,
  continuousSpan,
  insuranceEquivalentPct,
  minDayRate,
  oneMonthEnd,
  reachesOneMonth,
  type CasualPolicy,
} from '@/lib/rules/casual'

// Tham số theo 02.4: lương tối thiểu giờ vùng II 24.400 đồng (Điều 7.9), Công ty đóng BHXH 17,5%, BHYT 3%, BHTN 1% (Điều 7.11),
// khấu trừ 10% từ 5.000.000 đồng/lần (Điều 7a.5, NĐ 253/2026 Điều 50.2), kỳ trả công nhật tối đa 15 ngày (Điều 7a.3),
// ngưỡng chi không dùng tiền mặt 5.000.000 đồng (NĐ 320/2025 Điều 9)
const P: CasualPolicy = {
  minHourlyWage: 24400,
  coBhxhPct: 17.5,
  coBhytPct: 3,
  coBhtnPct: 1,
  shortTermTaxPct: 10,
  shortTermTaxThreshold: 5000000,
  cashPayLimit: 5000000,
  casualPayPeriodDays: 15,
}
const d = (s: string) => new Date(`${s}T00:00:00Z`)

describe('Khoản tiền của lần chi trả', () => {
  it('khoản trả thêm thay bảo hiểm = mức Công ty đóng 21,5% (Điều 168.3 BLLĐ; 02.4 Điều 7a.4)', () => {
    expect(insuranceEquivalentPct(P)).toBe(21.5)
  })

  it('đơn giá ngày công tối thiểu = 24.400 x 8 = 195.200 đồng (02.4 Điều 7.9)', () => {
    expect(minDayRate(P)).toBe(195200)
  })

  it('công nhật 10 ngày x 300.000: trả thêm 645.000, tổng 3.645.000 dưới 5 triệu nên không khấu trừ', () => {
    const a = casualAmounts({ kind: 'CONG_NHAT', days: 10, dayRate: 300000, commitment: false }, P)
    expect(a).toEqual({ gross: 3000000, insurance: 645000, taxable: 3645000, pit: 0, net: 3645000, companyCost: 3645000 })
  })

  it('công nhật 14 ngày x 350.000: tổng 5.953.500 từ 5 triệu nên khấu trừ 10% = 595.350', () => {
    const a = casualAmounts({ kind: 'CONG_NHAT', days: 14, dayRate: 350000, commitment: false }, P)
    expect(a.gross).toBe(4900000)
    expect(a.insurance).toBe(1053500)
    expect(a.taxable).toBe(5953500)
    expect(a.pit).toBe(595350)
    expect(a.net).toBe(5358150)
    expect(a.companyCost).toBe(5953500)
  })

  it('khoán 12.000.000 không cam kết: khấu trừ 1.200.000, không có khoản trả thêm bảo hiểm', () => {
    const a = casualAmounts({ kind: 'KHOAN', quantity: 400, unitPrice: 30000, commitment: false }, P)
    expect(a).toEqual({ gross: 12000000, insurance: 0, taxable: 12000000, pit: 1200000, net: 10800000, companyCost: 12000000 })
  })

  it('có bản cam kết thì không khấu trừ', () => {
    expect(casualAmounts({ kind: 'KHOAN', quantity: 1, unitPrice: 12000000, commitment: true }, P).pit).toBe(0)
  })

  it('đúng ngưỡng 5.000.000 thì khấu trừ ("từ 5.000.000 đồng/lần trở lên")', () => {
    expect(casualAmounts({ kind: 'KHOAN', quantity: 1, unitPrice: 5000000, commitment: false }, P).pit).toBe(500000)
    expect(casualAmounts({ kind: 'KHOAN', quantity: 1, unitPrice: 4999999, commitment: false }, P).pit).toBe(0)
  })
})

describe('Thời hạn dưới 01 tháng', () => {
  it('bắt đầu 01/03 thì làm đến 31/03 là đủ 01 tháng', () => {
    expect(oneMonthEnd(d('2027-03-01')).toISOString().slice(0, 10)).toBe('2027-03-31')
    expect(reachesOneMonth(d('2027-03-01'), d('2027-03-30'))).toBe(false)
    expect(reachesOneMonth(d('2027-03-01'), d('2027-03-31'))).toBe(true)
  })

  it('bắt đầu 31/01 thì đủ 01 tháng vào 27/02 (tháng 2 không có ngày 31)', () => {
    expect(oneMonthEnd(d('2027-01-31')).toISOString().slice(0, 10)).toBe('2027-02-27')
  })

  it('gộp các kỳ liền nhau hoặc chồng nhau, bỏ qua kỳ cách xa', () => {
    const span = continuousSpan({ from: d('2027-03-16'), to: d('2027-03-31') }, [
      { from: d('2027-03-01'), to: d('2027-03-15') },
      { from: d('2027-04-01'), to: d('2027-04-05') },
      { from: d('2027-05-10'), to: d('2027-05-20') },
    ])
    expect(span.from.toISOString().slice(0, 10)).toBe('2027-03-01')
    expect(span.to.toISOString().slice(0, 10)).toBe('2027-04-05')
  })
})

describe('Kiểm tra phiếu', () => {
  const base = { kind: 'CONG_NHAT' as const, days: 10, dayRate: 300000, commitment: false, others: [] }

  it('phiếu hợp lệ không có lỗi', () => {
    expect(checkCasual({ ...base, from: d('2027-03-01'), to: d('2027-03-12') }, P)).toEqual({ errors: [], warnings: [] })
  })

  it('đơn giá dưới 195.200 đồng bị chặn', () => {
    const r = checkCasual({ ...base, dayRate: 195000, from: d('2027-03-01'), to: d('2027-03-12') }, P)
    expect(r.errors).toEqual(['Đơn giá ngày công thấp hơn lương tối thiểu giờ x 8 giờ (195.200 đồng)'])
  })

  it('số ngày công lớn hơn số ngày của kỳ bị chặn', () => {
    const r = checkCasual({ ...base, days: 13, from: d('2027-03-01'), to: d('2027-03-12') }, P)
    expect(r.errors).toEqual(['Số ngày công lớn hơn số ngày của kỳ (12 ngày)'])
  })

  it('kỳ trả quá 15 ngày bị chặn (02.4 Điều 7a.3)', () => {
    const r = checkCasual({ ...base, from: d('2027-03-01'), to: d('2027-03-16') }, P)
    expect(r.errors[0]).toMatch(/không quá 15 ngày/)
  })

  it('kỳ đủ 01 tháng bị chặn, chuyển sang hợp đồng lao động và đóng bảo hiểm', () => {
    const r = checkCasual({ ...base, from: d('2027-03-01'), to: d('2027-03-31') }, { ...P, casualPayPeriodDays: 31 })
    expect(r.errors).toEqual(['Làm việc từ đủ 01 tháng: lập hồ sơ nhân viên, hợp đồng lao động và đóng BHXH, BHYT, BHTN (mục Nhân sự)'])
  })

  it('các kỳ liền nhau đủ 01 tháng thì cảnh báo người duyệt', () => {
    const r = checkCasual(
      { ...base, from: d('2027-03-16'), to: d('2027-03-31'), others: [{ from: d('2027-03-01'), to: d('2027-03-15') }] },
      { ...P, casualPayPeriodDays: 16 },
    )
    expect(r.errors).toEqual([])
    expect(r.warnings[0]).toMatch(/đã đủ 01 tháng/)
  })

  it('khoán: bắt buộc khối lượng, đơn giá; luôn nhắc không chấm công, không điều hành (Điều 13 BLLĐ)', () => {
    const r = checkCasual({ kind: 'KHOAN', commitment: false, others: [], from: d('2027-03-01'), to: d('2027-03-31') }, P)
    expect(r.errors).toEqual(['Nhập khối lượng nghiệm thu', 'Nhập đơn giá khoán'])
    expect(r.warnings[0]).toMatch(/Điều 13 BLLĐ/)
  })
})

describe('Hình thức chi', () => {
  it('tiền mặt từ 5.000.000 đồng bị chặn (NĐ 320/2025 Điều 9), dưới ngưỡng chỉ cảnh báo', () => {
    expect(cashNotAllowed('TIEN_MAT', 5000000, P)).toBe(true)
    expect(cashNotAllowed('TIEN_MAT', 4999999, P)).toBe(false)
    expect(cashNotAllowed('CHUYEN_KHOAN', 9000000, P)).toBe(false)
    expect(cashWarning('TIEN_MAT')).toMatch(/chuyển khoản/)
    expect(cashWarning('CHUYEN_KHOAN')).toBeNull()
  })
})
