import type { EstimateView } from './estimate-view'
import { groupByItem } from '@/lib/rules/estimate-pricing'
import { buildCustomerQuote, defaultQuoteNotes, parseQuoteDoc, QUOTE_BASIS_LABEL, type QuoteDoc } from '@/lib/rules/estimate-quote'

/** Phạm vi báo giá: cả công trình hoặc một hạng mục (id) */
export const QUOTE_SCOPE_ALL = 'ALL'

/**
 * Báo giá gửi khách của một dự toán theo phạm vi (cả công trình hoặc một hạng mục), dùng chung cho màn hình và file Word.
 * Mức giá chưa VAT lấy theo thông số đã lưu (giá khuyến nghị, sàn, cao, dự toán Nhà nước hoặc nhập tay).
 */
export function customerQuoteFor(v: EstimateView, scopeParam: string | null | undefined) {
  const { e, company } = v
  const doc = parseQuoteDoc(e.quoteDoc)
  const scopes = v.items.filter((g) => g.id && g.lines.length).map((g) => ({ id: g.id as string, name: g.name }))
  const item = scopeParam && scopeParam !== QUOTE_SCOPE_ALL ? (v.items.find((g) => g.id === scopeParam && g.lines.length) ?? null) : null
  const scopeKey = item?.id ?? QUOTE_SCOPE_ALL
  const pricing = item ? item.pricing : v.pricing
  const totals = item ? item.totals : v.totals
  const noRates = e.overheadRate === 0 && e.profitRate === 0

  let target: number | null = null
  let error: string | null = null
  if (doc.basis === 'RECOMMENDED') target = pricing?.recommended?.price ?? null
  else if (doc.basis === 'FLOOR') target = pricing?.floor?.price ?? null
  else if (doc.basis === 'HIGH') target = pricing?.scenarios.find((s) => s.key === 'HIGH')?.analysis.price ?? null
  else if (doc.basis === 'STATE') target = noRates ? null : totals.beforeVat
  else target = doc.manual[scopeKey] ?? null
  if (!totals.direct) error = 'Phạm vi báo giá chưa có công tác hoặc chưa có giá.'
  else if (target === null) {
    error =
      doc.basis === 'STATE'
        ? 'Chưa chọn tỷ lệ chi phí theo TT 36 (mục 6 Tổng hợp kinh phí) nên chưa có dự toán Nhà nước chưa VAT.'
        : doc.basis === 'MANUAL'
          ? 'Chưa nhập tổng giá chưa VAT cho phạm vi này.'
          : `Chưa tính được "${QUOTE_BASIS_LABEL[doc.basis]}": xem mục 7 Giá bán, lãi lỗ (mảng kinh doanh, biên lợi nhuận).`
  }

  const groups = item
    ? [{ name: null, lines: item.lines }]
    : (() => {
        const gs = groupByItem(e.items, v.lines).filter((g) => g.lines.length)
        return gs.length > 1 || e.items.length ? gs.map((g) => ({ name: g.name, lines: g.lines })) : gs.map((g) => ({ name: null, lines: g.lines }))
      })()
  const quote = target !== null && !error ? buildCustomerQuote(groups, target, { mode: doc.mode, step: doc.step, vatRate: e.vatRate, roundTotal: doc.roundTotal }) : null
  const check = quote ? v.priceFor(totals.direct, noRates ? undefined : totals.beforeVat, quote.subtotal) : null
  const verdict = check?.scenarios.find((s) => s.key === 'TEST') ?? null

  const project = doc.project ?? e.projectName ?? e.title
  const header: QuoteDoc = {
    ...doc,
    subtitle: doc.subtitle ?? (item ? `(Hạng mục: ${item.name})` : null),
    recipient: doc.recipient ?? 'Quý Khách hàng',
    project,
    location: doc.location ?? e.location,
    number: doc.number ?? `...../${e.year}/BG-VDR`,
    intro:
      doc.intro ??
      `${company.name} trân trọng cảm ơn Quý Khách hàng đã quan tâm và tạo điều kiện cho chúng tôi tham gia báo giá. Căn cứ nhu cầu của Quý Khách hàng tại ${project}${item ? `, hạng mục ${item.name}` : ''}, chúng tôi xin gửi báo giá như sau:`,
    notes: doc.notes ?? defaultQuoteNotes(company.quoteValidDays),
    contactName: doc.contactName,
    contactPhone: doc.contactPhone ?? company.phone,
  }
  return { doc, header, scopes, item, scopeKey, target, error, quote, verdict, floor: pricing?.floor ?? null, totals, noRates }
}

export type CustomerQuoteView = ReturnType<typeof customerQuoteFor>
