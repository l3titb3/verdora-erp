import { roundVnd } from './money'
import { roundQuantity } from './estimate'

/**
 * Báo giá gửi khách lập từ dự toán (Ken yêu cầu 21/12/2026: "xuất thành báo giá hoàn chỉnh cho từng hạng mục công việc"
 * theo bố cục báo giá Nút giao Ngọc Hội, Suối Dầu). Bố cục bảng: STT | Hạng mục | ĐVT | Khối lượng | Đơn giá | Thành tiền;
 * dòng Cộng (chưa thuế GTGT), Thuế GTGT, Tổng cộng, Làm tròn đến nghìn đồng.
 *
 * Cách tính: mức giá chưa VAT người lập chọn (giá khuyến nghị, giá sàn, giá cao, dự toán Nhà nước GXDTT hoặc nhập tay)
 * chia theo tỷ lệ đều trên chi phí trực tiếp của từng dòng: k = mức giá / chi phí trực tiếp T của phạm vi báo giá;
 * đơn giá bán = chi phí trực tiếp một đơn vị x k, làm tròn theo bước (1, 100, 1.000 đồng); thành tiền = khối lượng x
 * đơn giá, làm tròn đồng. Đơn vị định mức có hệ số (100m3, 1m2) đổi về đơn vị gốc (m3, m2) cho khách dễ đọc. Cộng các dòng có thể lệch mức giá đã chọn vài đồng đến vài nghìn đồng do làm tròn đơn giá:
 * màn hình hiện số lệch, không tự sửa đơn giá cho khớp.
 */

export const QUOTE_BASES = ['RECOMMENDED', 'FLOOR', 'HIGH', 'STATE', 'MANUAL'] as const
export type QuoteBasis = (typeof QUOTE_BASES)[number]
export const QUOTE_BASIS_LABEL: Record<QuoteBasis, string> = {
  RECOMMENDED: 'Giá khuyến nghị VERDORA',
  FLOOR: 'Giá sàn theo quy chế',
  HIGH: 'Giá theo biên mục tiêu cao',
  STATE: 'Bằng dự toán Nhà nước chưa VAT (GXDTT)',
  MANUAL: 'Nhập tay tổng giá chưa VAT',
}

export const QUOTE_MODES = ['LINE', 'SECTION'] as const
export type QuoteMode = (typeof QUOTE_MODES)[number]
export const QUOTE_MODE_LABEL: Record<QuoteMode, string> = {
  LINE: 'Mỗi công tác một dòng (có đơn giá, khối lượng)',
  SECTION: 'Gộp theo nhóm công việc (trọn gói)',
}

export const QUOTE_STEPS = [1, 100, 1000] as const
export type QuoteStep = (typeof QUOTE_STEPS)[number]

/** Ghi chú mặc định theo báo giá Nút giao Ngọc Hội v4 (Ken duyệt 15/12/2026) */
export function defaultQuoteNotes(validDays: number): string {
  return [
    'Phạm vi công việc: theo các hạng mục và khối lượng nêu tại bảng trên.',
    'Quy cách cây (kích thước bầu, chiều cao, đường kính gốc) và mật độ trồng theo mô tả tại từng hạng mục.',
    'Đơn giá trên đã bao gồm chi phí vận chuyển cây đến công trình, nhân công, dụng cụ, phương tiện thực hiện.',
    'Thuế GTGT được áp dụng theo quy định của pháp luật hiện hành.',
    'Hình thức thanh toán: chuyển khoản.',
    `Báo giá có hiệu lực ${validDays} ngày kể từ ngày lập.`,
  ].join('\n')
}

export type QuoteDoc = {
  basis: QuoteBasis
  /** Tổng giá chưa VAT nhập tay theo phạm vi: "ALL" cả công trình hoặc id hạng mục */
  manual: Record<string, number>
  mode: QuoteMode
  step: QuoteStep
  roundTotal: boolean
  subtitle: string | null
  recipient: string | null
  project: string | null
  location: string | null
  number: string | null
  intro: string | null
  notes: string | null
  contactName: string | null
  contactPhone: string | null
}

const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)

/** Đọc thông số đã lưu (Estimate.quoteDoc); giá trị thiếu, sai thì lấy mặc định */
export function parseQuoteDoc(raw: unknown): QuoteDoc {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const manual: Record<string, number> = {}
  if (o.manual && typeof o.manual === 'object') {
    for (const [k, v] of Object.entries(o.manual as Record<string, unknown>)) if (typeof v === 'number' && Number.isFinite(v) && v > 0) manual[k] = roundVnd(v)
  }
  return {
    basis: (QUOTE_BASES as readonly string[]).includes(o.basis as string) ? (o.basis as QuoteBasis) : 'RECOMMENDED',
    manual,
    mode: (QUOTE_MODES as readonly string[]).includes(o.mode as string) ? (o.mode as QuoteMode) : 'LINE',
    step: (QUOTE_STEPS as readonly number[]).includes(o.step as number) ? (o.step as QuoteStep) : 1,
    roundTotal: o.roundTotal === undefined ? true : o.roundTotal === true,
    subtitle: text(o.subtitle),
    recipient: text(o.recipient),
    project: text(o.project),
    location: text(o.location),
    number: text(o.number),
    intro: text(o.intro),
    notes: text(o.notes),
    contactName: text(o.contactName),
    contactPhone: text(o.contactPhone),
  }
}

/**
 * Đơn vị định mức có hệ số ("100m3", "100m2", "1m2") đổi về đơn vị gốc cho khách dễ đọc: 0,1501 100m3 thành 15,01 m3.
 * Đơn vị không có số đứng đầu giữ nguyên, hệ số 1.
 */
export function customerUnit(unit: string): { unit: string; factor: number } {
  const m = unit.trim().match(/^(\d+)\s*([^\d\s].*)$/)
  if (!m) return { unit: unit.trim(), factor: 1 }
  const factor = Number(m[1])
  return factor > 0 ? { unit: m[2].trim(), factor } : { unit: unit.trim(), factor: 1 }
}

/** Làm tròn nửa lên theo bước (1, 100, 1.000 đồng) */
export function roundToStep(value: number, step: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.round(value / step) * step
}

export type QuoteSourceLine = { section: string | null; code: string; name: string; unit: string; quantity: number; amountVl: number; amountNc: number; amountM: number }
export type QuoteRow = { name: string; unit: string; quantity: number; unitPrice: number; amount: number; cost: number; codes: string[] }
export type QuoteGroupOut = { name: string | null; rows: QuoteRow[]; subtotal: number }
export type CustomerQuote = {
  cost: number
  target: number
  factor: number
  groups: QuoteGroupOut[]
  subtotal: number
  vat: number
  total: number
  rounded: number
  /** Cộng (chưa VAT) trừ mức giá đã chọn: do làm tròn đơn giá */
  diff: number
}

const direct = (l: { amountVl: number; amountNc: number; amountM: number }) => l.amountVl + l.amountNc + l.amountM

/**
 * Lập bảng báo giá. `groups` là các hạng mục (tên null khi chỉ một phạm vi, không cần dòng tiêu đề); `target` là tổng
 * giá chưa VAT đã chọn cho cả phạm vi. Dòng khối lượng bằng 0 hoặc chi phí bằng 0 bị bỏ qua.
 */
export function buildCustomerQuote(
  groups: { name: string | null; lines: QuoteSourceLine[] }[],
  target: number,
  opts: { mode: QuoteMode; step: number; vatRate: number; roundTotal: boolean },
): CustomerQuote {
  const all = groups.flatMap((g) => g.lines).filter((l) => l.quantity > 0 && direct(l) > 0)
  const cost = all.reduce((s, l) => s + direct(l), 0)
  const factor = cost > 0 && target > 0 ? target / cost : 0
  const out: QuoteGroupOut[] = []
  for (const g of groups) {
    const lines = g.lines.filter((l) => l.quantity > 0 && direct(l) > 0)
    if (!lines.length) continue
    let rows: QuoteRow[]
    if (opts.mode === 'SECTION') {
      const bySection = new Map<string, QuoteSourceLine[]>()
      for (const l of lines) {
        const k = l.section?.trim() || 'Công việc khác'
        bySection.set(k, [...(bySection.get(k) ?? []), l])
      }
      rows = [...bySection.entries()].map(([name, ls]) => {
        const c = ls.reduce((s, l) => s + direct(l), 0)
        const unitPrice = roundToStep(c * factor, opts.step)
        return { name, unit: 'trọn gói', quantity: 1, unitPrice, amount: unitPrice, cost: c, codes: [...new Set(ls.map((l) => l.code))] }
      })
    } else {
      rows = lines.map((l) => {
        const u = customerUnit(l.unit)
        const q = roundQuantity(roundQuantity(l.quantity) * u.factor)
        const c = direct(l)
        const unitPrice = roundToStep((c / q) * factor, opts.step)
        return { name: l.name, unit: u.unit, quantity: q, unitPrice, amount: roundVnd(q * unitPrice), cost: c, codes: [l.code] }
      })
    }
    out.push({ name: g.name, rows, subtotal: rows.reduce((s, r) => s + r.amount, 0) })
  }
  const subtotal = out.reduce((s, g) => s + g.subtotal, 0)
  const vat = roundVnd((subtotal * opts.vatRate) / 100)
  const total = subtotal + vat
  return { cost, target, factor, groups: out, subtotal, vat, total, rounded: opts.roundTotal ? roundToStep(total, 1000) : total, diff: subtotal - target }
}
