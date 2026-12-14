import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { visibleRetailOrder } from '@/lib/queries/access'
import { Badge, buttonClass, Card, Notice, PageHeader, Table, Td, Th } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Field, FormGrid, Input, Select, Textarea } from '@/components/form'
import { PAYMENT_METHOD_LABEL, RETAIL_CHANNEL_LABEL, RETAIL_CLAIM_KIND_LABEL, RETAIL_CLAIM_RESULT_LABEL, RETAIL_CLAIM_STATUS_LABEL } from '@/lib/labels'
import { formatDate, formatDateTime, instantToDateOnly, todayVN } from '@/lib/rules/dates'
import { formatVnd } from '@/lib/rules/money'
import { claimDeadlines, deliveryClaimDeadline, warrantyUntil, WARRANTY_GROUP_LABEL } from '@/lib/rules/retail'
import { addRetailClaim, concludeRetailClaim, decideRetailClaim, setRetailInvoice } from '../actions'

export const metadata = { title: 'Đơn bán lẻ' }

const STATUS_TONE = { CHO_KIEM_TRA: 'orange', CHO_DUYET: 'orange', DA_XU_LY: 'green', TU_CHOI: 'gray' } as const

function nowInputVN(): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value]),
  )
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`
}

export default async function RetailOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser()
  const { id } = await params
  await visibleRetailOrder(user, id)
  const o = await prisma.retailOrder.findUnique({
    where: { id },
    include: {
      lines: { orderBy: { sortOrder: 'asc' } },
      seller: { select: { name: true } },
      claims: { orderBy: { reportedAt: 'desc' }, include: { createdBy: { select: { name: true } }, decidedBy: { select: { name: true } } } },
    },
  })
  if (!o) notFound()
  const today = todayVN()
  const seller = can.sellRetail(user)
  const director = can.approveRetailClaim(user)
  const lineName = (lineId: string | null) => o.lines.find((l) => l.id === lineId)?.name ?? 'Cả đơn'

  return (
    <>
      <PageHeader
        title={`Phiếu bảo hành ${o.number}`}
        back={{ href: '/ban-le', label: 'Bán lẻ' }}
        description={`${o.customerName} · ${o.phone} · ${RETAIL_CHANNEL_LABEL[o.channel]} · giao ${formatDate(o.deliveryDate)}`}
        actions={<Link href={`/in/phieu-bao-hanh/${o.id}`} className={buttonClass('secondary')} target="_blank">In Phiếu bảo hành</Link>}
      />
      <div className="space-y-6">
        {!o.invoiceNo && <Notice tone="amber">Chưa ghi số hóa đơn điện tử. Mỗi lần bán đều lập hóa đơn, kể cả khi khách không lấy hóa đơn (QC-KD-02 Điều 2.3).</Notice>}
        <Card title="Cây, sản phẩm và bảo hành">
          <Table>
            <thead>
              <tr><Th>Tên cây, sản phẩm - quy cách</Th><Th className="text-right">Số lượng</Th><Th className="text-right">Đơn giá</Th><Th className="text-right">Thành tiền</Th><Th>Thời hạn bảo hành</Th><Th>Bảo hành đến ngày</Th></tr>
            </thead>
            <tbody>
              {o.lines.map((l) => {
                const until = warrantyUntil(o.deliveryDate, l.warrantyDays)
                return (
                  <tr key={l.id} className="border-t border-line">
                    <Td>{l.name}{l.spec ? <div className="text-xs text-muted">{l.spec}</div> : null}</Td>
                    <Td className="num text-right">{l.quantity.toLocaleString('vi-VN')} {l.unit}</Td>
                    <Td className="num text-right">{formatVnd(l.unitPrice)}</Td>
                    <Td className="num text-right">{formatVnd(l.amount)}</Td>
                    <Td className="text-sm">{l.warrantyDays ? `${l.warrantyDays} ngày` : l.warrantyGroup === 'CHAU_VAT_TU' ? 'Theo nhà sản xuất' : 'Không bảo hành sống lâu dài'}<div className="text-xs text-muted">{WARRANTY_GROUP_LABEL[l.warrantyGroup]}</div></Td>
                    <Td className="text-sm">{until ? <>{formatDate(until)}{until < today && <Badge tone="gray" className="ml-2">Hết hạn</Badge>}</> : '-'}</Td>
                  </tr>
                )
              })}
              <tr className="border-t border-line"><Td>Cộng tiền hàng chưa VAT</Td><Td /><Td /><Td className="num text-right">{formatVnd(o.subtotal)}</Td><Td /><Td /></tr>
              <tr className="border-t border-line"><Td>Thuế GTGT {o.vatRate}%</Td><Td /><Td /><Td className="num text-right">{formatVnd(o.vatAmount)}</Td><Td /><Td /></tr>
              <tr className="border-t border-line font-semibold"><Td>Tổng thanh toán</Td><Td /><Td /><Td className="num text-right">{formatVnd(o.total)}</Td><Td /><Td /></tr>
            </tbody>
          </Table>
          <dl className="mt-4 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
            <div><dt className="inline text-muted">Thanh toán: </dt><dd className="inline">{PAYMENT_METHOD_LABEL[o.paymentMethod]}</dd></div>
            <div><dt className="inline text-muted">Số hóa đơn: </dt><dd className="inline">{o.invoiceNo ?? 'Chưa ghi'}</dd></div>
            <div><dt className="inline text-muted">Người bán: </dt><dd className="inline">{o.seller.name}</dd></div>
            <div><dt className="inline text-muted">Địa chỉ: </dt><dd className="inline">{o.address ?? '-'}</dd></div>
            <div><dt className="inline text-muted">Nhận khuyến mại: </dt><dd className="inline">{o.marketingConsent ? 'Đồng ý' : 'Không'}</dd></div>
            <div><dt className="inline text-muted">Hạn báo lỗi giao hàng: </dt><dd className="inline">{formatDateTime(deliveryClaimDeadline(o.deliveryDate))}</dd></div>
          </dl>
          {can.setRetailInvoice(user, o) && (
            <details className="mt-3">
              <summary className="cursor-pointer text-sm font-semibold text-brand">{o.invoiceNo ? 'Sửa số hóa đơn' : 'Ghi số hóa đơn'}</summary>
              <ActionForm action={setRetailInvoice.bind(null, o.id)} submitLabel="Lưu số hóa đơn" size="sm" className="mt-2" inline>
                <Input name="invoiceNo" aria-label="Số hóa đơn điện tử" defaultValue={o.invoiceNo ?? ''} required />
              </ActionForm>
            </details>
          )}
        </Card>

        <Card title="Phản ánh lỗi giao hàng, yêu cầu bảo hành">
          <div className="space-y-4">
            <p className="text-sm text-muted">Phản hồi khách trong 24 giờ làm việc; kết luận kiểm tra trong 03 ngày làm việc (Điều 7). Thay cây trong 05 ngày làm việc (Điều 6.2); hoàn tiền trong 07 ngày làm việc (Điều 5.2). Hoàn tiền, xử lý ngoài Chính sách do Giám đốc duyệt (Điều 8.2).</p>
            {o.claims.length === 0 && <p className="text-sm text-muted">Chưa có phản ánh.</p>}
            {o.claims.map((c) => {
              const reported = instantToDateOnly(c.reportedAt)
              const due = claimDeadlines(reported)
              const late = c.status === 'CHO_KIEM_TRA' && today > due.conclude
              return (
                <div key={c.id} className="rounded-xl border border-line p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="text-sm">{RETAIL_CLAIM_KIND_LABEL[c.kind]}</strong>
                    <span className="text-sm text-muted">· {lineName(c.lineId)} · khách báo {formatDateTime(c.reportedAt)}</span>
                    <Badge tone={STATUS_TONE[c.status]}>{RETAIL_CLAIM_STATUS_LABEL[c.status]}</Badge>
                    {c.outsidePolicy && <Badge tone="red">Ngoài Chính sách</Badge>}
                    {late && <Badge tone="red">Quá hạn kết luận {formatDate(due.conclude)}</Badge>}
                  </div>
                  <p className="mt-2 text-sm">{c.description}</p>
                  {c.evidence && <p className="text-xs text-muted">Ảnh, video: {c.evidence}</p>}
                  {c.result && (
                    <p className="mt-2 text-sm">
                      Kết luận: {RETAIL_CLAIM_RESULT_LABEL[c.result]}. Nguyên nhân: {c.cause}.
                      {c.replacedQty > 0 && ` Số cây: ${c.replacedQty.toLocaleString('vi-VN')}.`}
                      {c.value > 0 && ` Giá trị: ${formatVnd(c.value)} đồng.`}
                      {c.decidedBy && ` Giám đốc duyệt: ${c.decidedBy.name}.`}
                      {c.result === 'THAY_CAY' && c.status !== 'TU_CHOI' && ` Hạn thay cây ${formatDate(due.replace)}.`}
                      {c.result === 'HOAN_TIEN' && c.status === 'DA_XU_LY' && ` Hạn hoàn tiền ${formatDate(due.refund)}; kế toán lập hóa đơn điều chỉnh hoặc thay thế.`}
                    </p>
                  )}
                  {seller && c.status === 'CHO_KIEM_TRA' && (
                    <details className="mt-3">
                      <summary className="cursor-pointer text-sm font-semibold text-brand">Ghi kết luận xử lý</summary>
                      <ActionForm action={concludeRetailClaim.bind(null, c.id)} submitLabel="Lưu kết luận" size="sm" className="mt-2">
                        <FormGrid>
                          <Field label="Cách xử lý" required>
                            <Select
                              name="result"
                              required
                              placeholder="Chọn"
                              options={(c.kind === 'LOI_GIAO' ? (['GIAO_BU', 'HOAN_TIEN', 'KHONG_BAO_HANH'] as const) : (['THAY_CAY', 'HOAN_TIEN', 'KHONG_BAO_HANH'] as const)).map((r) => ({ value: r, label: RETAIL_CLAIM_RESULT_LABEL[r] }))}
                            />
                          </Field>
                          <Field label="Nguyên nhân (kết quả kiểm tra BM-KD-07)" required><Input name="cause" required /></Field>
                          <Field label="Số cây giao bù, thay thế"><Input name="replacedQty" inputMode="decimal" /></Field>
                          <Field label="Giá trị cây thay thế hoặc số tiền hoàn (đồng)"><Input name="value" inputMode="numeric" /></Field>
                        </FormGrid>
                      </ActionForm>
                    </details>
                  )}
                  {director && c.status === 'CHO_DUYET' && (
                    <div className="mt-3 flex gap-2">
                      <ActionForm action={decideRetailClaim.bind(null, c.id, true)} submitLabel="Duyệt" size="sm" inline />
                      <ActionForm action={decideRetailClaim.bind(null, c.id, false)} submitLabel="Không duyệt" size="sm" variant="ghost" inline />
                    </div>
                  )}
                </div>
              )
            })}
            {seller && (
              <details>
                <summary className="cursor-pointer text-sm font-semibold text-brand">+ Tiếp nhận phản ánh, yêu cầu bảo hành</summary>
                <ActionForm action={addRetailClaim.bind(null, o.id)} submitLabel="Lưu phiếu yêu cầu" size="sm" className="mt-2">
                  <FormGrid>
                    <Field label="Loại" required><Select name="kind" required placeholder="Chọn" options={Object.entries(RETAIL_CLAIM_KIND_LABEL).map(([value, label]) => ({ value, label }))} /></Field>
                    <Field label="Cây, sản phẩm"><Select name="lineId" placeholder="Cả đơn" options={o.lines.map((l) => ({ value: l.id, label: l.name }))} /></Field>
                    <Field label="Thời điểm khách báo" required><Input name="reportedAt" type="datetime-local" defaultValue={nowInputVN()} required /></Field>
                    <Field label="Ảnh, video (đường dẫn)"><Input name="evidence" /></Field>
                  </FormGrid>
                  <Field label="Nội dung phản ánh, tình trạng cây" required><Textarea name="description" rows={2} required /></Field>
                </ActionForm>
              </details>
            )}
          </div>
        </Card>
      </div>
    </>
  )
}
