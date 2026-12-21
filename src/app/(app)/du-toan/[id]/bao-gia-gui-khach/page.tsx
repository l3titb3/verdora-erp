import Link from 'next/link'
import { estimateView } from '@/lib/queries/estimate-view'
import { customerQuoteFor, QUOTE_SCOPE_ALL } from '@/lib/queries/estimate-quote'
import { Badge, Card, Notice, Table, Td, Th, buttonClass } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Checkbox, Field, FormGrid, Input, Select, Textarea } from '@/components/form'
import { ScreenTitle } from '@/components/estimate-screen'
import { formatPercent, formatVnd, vndInWords } from '@/lib/rules/money'
import { QUOTE_BASES, QUOTE_BASIS_LABEL, QUOTE_MODES, QUOTE_MODE_LABEL } from '@/lib/rules/estimate-quote'
import { saveQuoteDoc } from '../../actions'

export const metadata = { title: 'Báo giá gửi khách' }

const q4 = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 4 })

/**
 * 9B. Báo giá gửi khách theo bố cục báo giá Nút giao Ngọc Hội, Suối Dầu (Ken yêu cầu 21/12/2026): chọn cả công trình
 * hoặc từng hạng mục, mức giá chưa VAT, cách trình bày; xem trước rồi tải Word.
 */
export default async function CustomerQuotePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ hm?: string }> }) {
  const { id } = await params
  const { hm } = await searchParams
  const v = await estimateView(id)
  const { e, canEditSales, usesTestTable, warnings } = v
  const cq = customerQuoteFor(v, hm)
  const { header: h, quote, doc } = cq
  const scopeHref = (s: string) => `/du-toan/${id}/bao-gia-gui-khach${s === QUOTE_SCOPE_ALL ? '' : `?hm=${s}`}`
  const wordHref = `/du-toan/${id}/bao-gia-gui-khach/word${cq.scopeKey === QUOTE_SCOPE_ALL ? '' : `?hm=${cq.scopeKey}`}`
  const unapproved = warnings.filter((w) => w.startsWith('Mã định mức chưa duyệt'))
  let stt = 0

  return (
    <>
      <ScreenTitle
        no="9B"
        title="Báo giá gửi khách"
        description="Báo giá hoàn chỉnh theo mẫu công ty (bố cục báo giá Nút giao Ngọc Hội): bảng hạng mục, đơn giá, thành tiền, thuế GTGT, bằng chữ, ghi chú, khối ký. Đơn giá bán chia đều mức giá đã chọn theo chi phí trực tiếp từng dòng."
        actions={quote ? <a href={wordHref} className={buttonClass('primary', 'sm')}>Tải Word báo giá</a> : null}
      />

      {cq.scopes.length > 0 && (
        <nav className="flex flex-wrap gap-2" aria-label="Phạm vi báo giá">
          {[{ id: QUOTE_SCOPE_ALL, name: 'Cả công trình' }, ...cq.scopes].map((s) => (
            <Link key={s.id} href={scopeHref(s.id)} aria-current={cq.scopeKey === s.id ? 'page' : undefined} className={`rounded-full border px-3 py-1 text-sm ${cq.scopeKey === s.id ? 'border-brand bg-brand text-white' : 'border-line text-ink hover:border-brand'}`}>
              {s.id === QUOTE_SCOPE_ALL ? s.name : `Hạng mục: ${s.name}`}
            </Link>
          ))}
        </nav>
      )}

      {e.status !== 'DA_DUYET' && <Notice tone="amber">Dự toán chưa được Giám đốc duyệt: file Word in dòng "BẢN NHÁP", không gửi khách.</Notice>}
      {usesTestTable && <Notice tone="red">Dự toán dùng bảng giá thử nghiệm: file Word in dòng cảnh báo, không gửi khách.</Notice>}
      {unapproved.length > 0 && <Notice tone="amber">{unapproved.join(' ')}</Notice>}
      {cq.error && <Notice tone="red">{cq.error}</Notice>}

      <div className="grid gap-4 2xl:grid-cols-3">
        <div className="min-w-0 space-y-4 2xl:col-span-2">
          {quote && (
            <Card
              title="Xem trước báo giá"
              badge={cq.verdict ? <Badge tone={cq.verdict.verdict.tone}>{cq.verdict.verdict.label}</Badge> : null}
            >
              <div className="mb-3 space-y-1 text-sm">
                <p className="text-center text-lg font-bold">BÁO GIÁ</p>
                {h.subtitle && <p className="text-center italic">{h.subtitle}</p>}
                <p className="text-center">Số: {h.number}</p>
                <p>Kính gửi: <b>{h.recipient}</b></p>
                <p>Dự án: {h.project}</p>
                {h.location && <p>Địa điểm thực hiện: {h.location}</p>}
                <p className="text-muted">{h.intro}</p>
              </div>
              <Table>
                <thead>
                  <tr><Th>STT</Th><Th>Hạng mục</Th><Th>ĐVT</Th><Th className="text-right">Khối lượng</Th><Th className="text-right">Đơn giá (đồng)</Th><Th className="text-right">Thành tiền (đồng)</Th></tr>
                </thead>
                <tbody>
                  {quote.groups.map((g, gi) => [
                    g.name ? (
                      <tr key={`g${gi}`} className="border-t border-line bg-zinc-50 font-semibold">
                        <Td>{String.fromCharCode(65 + gi)}</Td><Td colSpan={4}>{g.name}</Td><Td className="num text-right">{formatVnd(g.subtotal)}</Td>
                      </tr>
                    ) : null,
                    ...g.rows.map((r, ri) => (
                      <tr key={`r${gi}-${ri}`} className="border-t border-line align-top">
                        <Td className="text-sm">{++stt}</Td>
                        <Td className="text-sm">{r.name}<div className="text-xs text-muted">{r.codes.join(', ')} · giá vốn {formatVnd(r.cost)}</div></Td>
                        <Td className="text-sm">{r.unit}</Td>
                        <Td className="num text-right">{q4(r.quantity)}</Td>
                        <Td className="num text-right">{formatVnd(r.unitPrice)}</Td>
                        <Td className="num text-right">{formatVnd(r.amount)}</Td>
                      </tr>
                    )),
                  ])}
                  <tr className="border-t border-line font-semibold"><Td colSpan={5}>Cộng (chưa thuế GTGT)</Td><Td className="num text-right">{formatVnd(quote.subtotal)}</Td></tr>
                  <tr className="border-t border-line"><Td colSpan={5}>Thuế GTGT {formatPercent(e.vatRate, 0)}</Td><Td className="num text-right">{formatVnd(quote.vat)}</Td></tr>
                  <tr className="border-t border-line font-semibold"><Td colSpan={5}>Tổng cộng (đã bao gồm thuế GTGT)</Td><Td className="num text-right">{formatVnd(quote.total)}</Td></tr>
                  {doc.roundTotal && <tr className="border-t border-line font-semibold"><Td colSpan={5}>Làm tròn</Td><Td className="num text-right">{formatVnd(quote.rounded)}</Td></tr>}
                </tbody>
              </Table>
              <p className="mt-2 text-sm italic">Bằng chữ: {vndInWords(quote.rounded)}{doc.roundTotal ? ' (số đã làm tròn)' : ''}.</p>
              <div className="mt-3 text-sm">
                <p className="font-semibold">Ghi chú:</p>
                <ul className="list-disc pl-5">{(h.notes ?? '').split(/\r?\n/).filter((x) => x.trim()).map((n) => <li key={n}>{n.replace(/^[-•]\s*/, '')}</li>)}</ul>
              </div>
            </Card>
          )}
        </div>

        <div className="space-y-4">
          <Card title="Đối chiếu giá">
            <dl className="space-y-1 text-sm">
              <div className="flex justify-between gap-2"><dt>Giá vốn (T) của phạm vi</dt><dd className="num">{formatVnd(cq.totals.direct)}</dd></div>
              <div className="flex justify-between gap-2"><dt>Mức giá đã chọn (chưa VAT)</dt><dd className="num">{cq.target !== null ? formatVnd(cq.target) : '-'}</dd></div>
              <div className="flex justify-between gap-2"><dt>Cộng các dòng báo giá</dt><dd className="num">{quote ? formatVnd(quote.subtotal) : '-'}</dd></div>
              {quote && <div className="flex justify-between gap-2 text-muted"><dt>Lệch do làm tròn đơn giá</dt><dd className="num">{formatVnd(quote.diff)}</dd></div>}
              {quote && <div className="flex justify-between gap-2"><dt>Hệ số giá bán / giá vốn</dt><dd className="num">{quote.factor.toLocaleString('vi-VN', { maximumFractionDigits: 4 })}</dd></div>}
              <div className="flex justify-between gap-2"><dt>Giá sàn theo quy chế</dt><dd className="num">{cq.floor ? formatVnd(cq.floor.price) : 'Không có'}</dd></div>
              {!cq.noRates && <div className="flex justify-between gap-2"><dt>Dự toán Nhà nước chưa VAT</dt><dd className="num">{formatVnd(cq.totals.beforeVat)}</dd></div>}
              {cq.verdict && <div className="flex justify-between gap-2"><dt>Lợi nhuận đóng góp</dt><dd className={`num ${cq.verdict.analysis.contribution < 0 ? 'font-semibold text-red-700' : ''}`}>{formatVnd(cq.verdict.analysis.contribution)} ({formatPercent(cq.verdict.analysis.contributionMargin, 1)})</dd></div>}
            </dl>
            {cq.verdict && cq.verdict.verdict.key !== 'DAT' && <p className="mt-2 text-sm text-red-700">Giá báo khách {cq.verdict.verdict.label.toLowerCase()}: xem mục 7 Giá bán, lãi lỗ trước khi gửi.</p>}
          </Card>

          {canEditSales ? (
            <Card title="Thông số báo giá">
              <ActionForm action={saveQuoteDoc.bind(null, id, cq.scopeKey)} submitLabel="Lưu và xem trước" size="sm">
                <p className="text-xs text-muted">Không làm thay đổi dự toán nên sửa được cả khi dự toán đã duyệt. Để trống ô chữ thì dùng nội dung mặc định.</p>
                <Field label="Mức giá chưa VAT"><Select name="basis" defaultValue={doc.basis} options={QUOTE_BASES.map((b) => ({ value: b, label: QUOTE_BASIS_LABEL[b] }))} /></Field>
                <Field label={`Tổng giá nhập tay (${cq.item ? `hạng mục ${cq.item.name}` : 'cả công trình'})`} hint="Chỉ dùng khi chọn Nhập tay">
                  <Input name="manualAmount" inputMode="decimal" defaultValue={doc.manual[cq.scopeKey] ? formatVnd(doc.manual[cq.scopeKey]) : ''} />
                </Field>
                <Field label="Cách trình bày"><Select name="mode" defaultValue={doc.mode} options={QUOTE_MODES.map((m) => ({ value: m, label: QUOTE_MODE_LABEL[m] }))} /></Field>
                <Field label="Làm tròn đơn giá"><Select name="step" defaultValue={String(doc.step)} options={[{ value: '1', label: 'Đến đồng' }, { value: '100', label: 'Đến trăm đồng' }, { value: '1000', label: 'Đến nghìn đồng' }]} /></Field>
                <Checkbox name="roundTotal" defaultChecked={doc.roundTotal} label="Có dòng Làm tròn tổng cộng đến nghìn đồng" />
                <FormGrid>
                  <Field label="Số báo giá"><Input name="number" defaultValue={doc.number ?? ''} placeholder={h.number ?? ''} /></Field>
                  <Field label="Dòng dưới tiêu đề"><Input name="subtitle" defaultValue={doc.subtitle ?? ''} placeholder={h.subtitle ?? '(Cung cấp, trồng cây xanh)'} /></Field>
                  <Field label="Kính gửi"><Input name="recipient" defaultValue={doc.recipient ?? ''} placeholder={h.recipient ?? ''} /></Field>
                  <Field label="Dự án"><Input name="project" defaultValue={doc.project ?? ''} placeholder={h.project ?? ''} /></Field>
                  <Field label="Địa điểm thực hiện" className="sm:col-span-2"><Input name="location" defaultValue={doc.location ?? ''} placeholder={h.location ?? ''} /></Field>
                  <Field label="Người liên hệ"><Input name="contactName" defaultValue={doc.contactName ?? ''} /></Field>
                  <Field label="Điện thoại"><Input name="contactPhone" defaultValue={doc.contactPhone ?? ''} placeholder={h.contactPhone ?? ''} /></Field>
                </FormGrid>
                <Field label="Đoạn mở đầu"><Textarea name="intro" rows={3} defaultValue={doc.intro ?? ''} placeholder={h.intro ?? ''} /></Field>
                <Field label="Ghi chú (mỗi dòng một ý)"><Textarea name="notes" rows={7} defaultValue={doc.notes ?? h.notes ?? ''} /></Field>
              </ActionForm>
            </Card>
          ) : (
            <Notice tone="indigo">Chỉ người lập dự toán hoặc Giám đốc sửa được thông số báo giá.</Notice>
          )}
        </div>
      </div>
    </>
  )
}
