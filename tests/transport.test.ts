import { describe, expect, it } from 'vitest'
import { parseTransport, transportFormula, transportLineName, transportQuantity, transportUnitPrice } from '../src/lib/rules/transport'

const base = { rate: null, distanceKm: null, shiftPrice: null, capacity: null, tripsPerShift: null, loading: 0 }

describe('cước vận chuyển (thông số nhập tay, Ken chốt 19/12/2026)', () => {
  it('theo ca xe: giá ca ô tô 10 tấn trong file 11.11 chia tải trọng x số chuyến, làm tròn đồng', () => {
    const r = transportUnitPrice({ ...base, method: 'THEO_CA_XE', shiftPrice: 2821228, capacity: 10, tripsPerShift: 2 })
    expect(r).toMatchObject({ unit: 141061 })
  })

  it('trọn gói, theo km, cộng bốc xếp', () => {
    expect(transportUnitPrice({ ...base, method: 'TRUC_TIEP', rate: 47591 })).toMatchObject({ unit: 47591 })
    expect(transportUnitPrice({ ...base, method: 'THEO_KM', rate: 2500.5, distanceKm: 12 })).toMatchObject({ unit: 30006 })
    expect(transportUnitPrice({ ...base, method: 'TRUC_TIEP', rate: 100000, loading: 15000 })).toMatchObject({ unit: 115000 })
  })

  it('thiếu thông số của cách tính đã chọn thì báo lỗi, không tự điền số', () => {
    expect(transportUnitPrice({ ...base, method: 'TRUC_TIEP' })).toHaveProperty('error')
    expect(transportUnitPrice({ ...base, method: 'THEO_KM', rate: 1000 })).toHaveProperty('error')
    expect(transportUnitPrice({ ...base, method: 'THEO_CA_XE', shiftPrice: 1000, capacity: 10 })).toHaveProperty('error')
    expect(transportUnitPrice({ ...base, method: 'TRUC_TIEP', rate: 1000, loading: -1 })).toHaveProperty('error')
  })

  it('khối lượng từ bảng tổng hợp x hệ số đổi, tên dòng, đọc lại thông số', () => {
    expect(transportQuantity(12.34567, 1.5)).toBe(18.5185)
    expect(transportLineName({ material: 'cát vàng', vehicle: 'ô tô tự đổ 10 tấn', distanceKm: 15 })).toBe('Vận chuyển cát vàng bằng ô tô tự đổ 10 tấn, cự ly 15 km')
    const saved = { material: 'đá 1x2', vehicle: 'xe 10 tấn', distanceKm: null, method: 'TRUC_TIEP', rate: 47591, loading: 0, factor: 1, sourceCode: null }
    expect(parseTransport(saved)?.method).toBe('TRUC_TIEP')
    expect(parseTransport({ method: 'KHAC' })).toBeNull()
    expect(transportFormula(saved)).toContain('47.591')
  })
})
