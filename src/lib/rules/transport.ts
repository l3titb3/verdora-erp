import { roundVnd } from './money'
import { roundQuantity } from './estimate'

/**
 * Cước vận chuyển vật liệu đến hiện trường (Ken chốt 19/12/2026: làm khung, mọi thông số người lập nhập tay vì
 * biến động theo thị trường; phần mềm không nạp sẵn đơn giá cước, cự ly hay loại xe nào).
 *
 * Cước cộng vào chi phí vật liệu của dự toán (giá vật liệu đến hiện trường công trình). Đơn giá cước một đơn vị
 * vận chuyển tính theo một trong ba cách, cộng chi phí bốc xếp (nếu có), làm tròn đến đồng:
 * - TRUC_TIEP: đơn giá trọn gói (đồng/đơn vị), ví dụ theo báo giá nhà xe đã gồm cự ly;
 * - THEO_KM: đơn giá theo km (đồng/đơn vị/km) × cự ly (km);
 * - THEO_CA_XE: giá ca xe (đồng/ca) ÷ (tải trọng mỗi chuyến × số chuyến mỗi ca).
 */
export const TRANSPORT_METHODS = ['TRUC_TIEP', 'THEO_KM', 'THEO_CA_XE'] as const
export type TransportMethod = (typeof TRANSPORT_METHODS)[number]

export const TRANSPORT_METHOD_LABEL: Record<TransportMethod, string> = {
  TRUC_TIEP: 'Đơn giá cước trọn gói (đồng/đơn vị)',
  THEO_KM: 'Đơn giá theo km (đồng/đơn vị/km) x cự ly',
  THEO_CA_XE: 'Giá ca xe / (tải trọng mỗi chuyến x số chuyến mỗi ca)',
}

export const TRANSPORT_SECTION = 'Vận chuyển vật liệu đến hiện trường'

export type TransportParams = {
  material: string
  vehicle: string
  distanceKm: number | null
  method: TransportMethod
  /** TRUC_TIEP: đồng/đơn vị; THEO_KM: đồng/đơn vị/km */
  rate: number | null
  shiftPrice: number | null
  capacity: number | null
  tripsPerShift: number | null
  /** Bốc xếp, đồng/đơn vị */
  loading: number
  /** Vật liệu trong bảng tổng hợp làm gốc khối lượng (nếu có) và hệ số đổi sang đơn vị tính cước */
  sourceCode: string | null
  factor: number
}

const positive = (n: number | null): n is number => n !== null && Number.isFinite(n) && n > 0

/** Đơn giá cước một đơn vị vận chuyển, đã làm tròn đến đồng; báo lỗi khi thiếu thông số của cách tính đã chọn */
export function transportUnitPrice(p: Pick<TransportParams, 'method' | 'rate' | 'distanceKm' | 'shiftPrice' | 'capacity' | 'tripsPerShift' | 'loading'>):
  | { unit: number; base: number; formula: string }
  | { error: string } {
  if (!Number.isFinite(p.loading) || p.loading < 0) return { error: 'Chi phí bốc xếp không được âm' }
  let base: number
  let formula: string
  if (p.method === 'TRUC_TIEP') {
    if (!positive(p.rate)) return { error: 'Nhập đơn giá cước trọn gói lớn hơn 0' }
    base = p.rate
    formula = fmt(p.rate)
  } else if (p.method === 'THEO_KM') {
    if (!positive(p.rate)) return { error: 'Nhập đơn giá cước theo km lớn hơn 0' }
    if (!positive(p.distanceKm)) return { error: 'Nhập cự ly vận chuyển (km) lớn hơn 0' }
    base = p.rate * p.distanceKm
    formula = `${fmt(p.rate)} x ${fmt(p.distanceKm)} km`
  } else if (p.method === 'THEO_CA_XE') {
    if (!positive(p.shiftPrice)) return { error: 'Nhập giá ca xe lớn hơn 0' }
    if (!positive(p.capacity)) return { error: 'Nhập tải trọng mỗi chuyến lớn hơn 0' }
    if (!positive(p.tripsPerShift)) return { error: 'Nhập số chuyến mỗi ca lớn hơn 0' }
    base = p.shiftPrice / (p.capacity * p.tripsPerShift)
    formula = `${fmt(p.shiftPrice)} / (${fmt(p.capacity)} x ${fmt(p.tripsPerShift)})`
  } else {
    return { error: 'Cách tính cước không hợp lệ' }
  }
  if (p.loading > 0) formula += ` + bốc xếp ${fmt(p.loading)}`
  return { unit: roundVnd(base + p.loading), base, formula }
}

/** Khối lượng vận chuyển lấy từ bảng tổng hợp vật liệu × hệ số đổi đơn vị, làm tròn 4 chữ số thập phân */
export function transportQuantity(materialQuantity: number, factor: number): number {
  return roundQuantity(materialQuantity * factor)
}

export function transportLineName(p: Pick<TransportParams, 'material' | 'vehicle' | 'distanceKm'>): string {
  return `Vận chuyển ${p.material} bằng ${p.vehicle}${p.distanceKm ? `, cự ly ${fmt(p.distanceKm)} km` : ''}`
}

/** Đọc lại thông số đã lưu trong dòng dự toán */
export function parseTransport(raw: unknown): TransportParams | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
  const method = TRANSPORT_METHODS.find((m) => m === o.method)
  if (!method || typeof o.material !== 'string' || typeof o.vehicle !== 'string') return null
  return {
    material: o.material,
    vehicle: o.vehicle,
    distanceKm: n(o.distanceKm),
    method,
    rate: n(o.rate),
    shiftPrice: n(o.shiftPrice),
    capacity: n(o.capacity),
    tripsPerShift: n(o.tripsPerShift),
    loading: n(o.loading) ?? 0,
    sourceCode: typeof o.sourceCode === 'string' ? o.sourceCode : null,
    factor: n(o.factor) ?? 1,
  }
}

function fmt(n: number): string {
  return n.toLocaleString('vi-VN', { maximumFractionDigits: 4 })
}

/** Diễn giải đơn giá cước của dòng đã lưu, dùng cho bản in, Word, Excel */
export function transportFormula(raw: unknown): string | null {
  const p = parseTransport(raw)
  if (!p) return null
  const r = transportUnitPrice(p)
  return 'error' in r ? null : `Đơn giá cước: ${r.formula} = ${fmt(r.unit)} đ/đơn vị`
}
