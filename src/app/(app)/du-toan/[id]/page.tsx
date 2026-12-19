import Link from 'next/link'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { getCompany } from '@/lib/settings'
import { visibleEstimate } from '@/lib/queries/access'
import { estimateFormOptions, estimateNumberLabel, loadEstimate, summarizeEstimate } from '@/lib/queries/estimate'
import { Badge, Card, DescList, Notice, PageHeader, Table, Td, Th, buttonClass } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Checkbox, Field, Input, Select, Textarea } from '@/components/form'
import { EstimateFields } from '@/components/estimate-fields'
import { TransportFields } from '@/components/transport-fields'
import { parseTransport } from '@/lib/rules/transport'
import { History } from '@/components/history'
import { formatDate, formatDateTime } from '@/lib/rules/dates'
import { formatPercent, formatVnd } from '@/lib/rules/money'
import { CAMP_CATEGORIES, KIND_LABEL, WORK_CATEGORIES } from '@/lib/rules/estimate'
import { ESTIMATE_STATUS_LABEL, ESTIMATE_STATUS_TONE } from '@/lib/labels'
import {
  addNormLine,
  addQuoteLine,
  addTransportLine,
  approveEstimate,
  createQuoteFromEstimate,
  deleteLine,
  importLines,
  linkEstimate,
  newVersion,
  pushToBudget,
  returnEstimate,
  saveRates,
  submitEstimate,
  updateEstimate,
  updateLine,
} from '../actions'

export const metadata = { title: 'Dự toán' }

const qtyFmt = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 4 })

export default async function EstimatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireUser()
  const base = await visibleEstimate(user, id)
  const [e, company] = await Promise.all([loadEstimate(id), getCompany()])
  const { totals, lines, materials, warnings } = summarizeEstimate(e, company.estimatePriceStaleMonths)
  const canEdit = e.status === 'NHAP' && can.estimate(user) && can.editEstimate(user, base)
  const canLink = (e.status === 'CHO_DUYET' || e.status === 'DA_DUYET') && can.estimate(user) && can.editEstimate(user, base)
  const linkedContract = e.contract ?? (e.quoteId ? await prisma.contract.findFirst({ where: { quoteId: e.quoteId, status: { not: 'HUY' } }, select: { id: true, number: true, title: true, projectCode: true } }) : null)
  const budget = linkedContract ? await prisma.projectBudget.findUnique({ where: { contractId: linkedContract.id }, select: { estimateId: true } }) : null
  const linkOpts = canLink ? await estimateFormOptions(user) : null
  const [opts, norms, quoteItems] = canEdit
    ? await Promise.all([
        estimateFormOptions(user),
        prisma.norm.findMany({ where: { status: 'DA_DUYET' }, orderBy: [{ normSet: { code: 'asc' } }, { code: 'asc' }], select: { id: true, code: true, name: true, unit: true, normSet: { select: { code: true } } } }),
        prisma.priceItem.findMany({
          where: { priceTable: { kind: 'BAO_GIA', status: 'DA_DUYET' } },
          orderBy: [{ priceTable: { effectiveDate: 'desc' } }, { resource: { name: 'asc' } }],
          select: { id: true, price: true, resource: { select: { code: true, name: true, unit: true } }, priceTable: { select: { supplier: true, quoteDate: true, validUntil: true, isTest: true } } },
        }),
      ])
    : [null, [], []]
  const vlMaterials = materials.filter((m) => m.kind === 'VL')
  const transportTotal = lines.filter((l) => l.kind === 'VAN_CHUYEN').reduce((s, l) => s + l.amountVl, 0)
  const overheadLabel = e.overheadBase === 'NC' ? 'Chi phí chung (% chi phí nhân công)' : 'Chi phí chung (% chi phí trực tiếp)'

  return (
    <>
      <PageHeader
        title={`Dự toán ${estimateNumberLabel(e)}`}
        back={{ href: '/du-toan', label: 'Dự toán' }}
        description={e.title}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={ESTIMATE_STATUS_TONE[e.status] ?? 'gray'}>{ESTIMATE_STATUS_LABEL[e.status] ?? e.status}</Badge>
            <Link href={`/in/du-toan-chi-tiet/${id}`} className={buttonClass('secondary', 'sm')} target="_blank">In dự toán</Link>
            <a href={`/du-toan/${id}/xuat`} className={buttonClass('secondary', 'sm')}>Xuất Excel</a>
            <a href={`/du-toan/${id}/word`} className={buttonClass('secondary', 'sm')}>Xuất Word</a>
          </div>
        }
      />

      {warnings.length > 0 && (
        <div className="mb-4">
          <Notice tone="amber">
            <ul className="list-disc space-y-1 pl-5">
              {warnings.map((w) => <li key={w}>{w}</li>)}
            </ul>
          </Notice>
        </div>
      )}
      {e.next && (
        <div className="mb-4"><Notice tone="indigo">Đã có phiên bản mới: <Link className="font-semibold underline" href={`/du-toan/${e.next.id}`}>{estimateNumberLabel(e.next)}</Link>.</Notice></div>
      )}

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card title="Thông tin chung">
            {canEdit && opts ? (
              <ActionForm action={updateEstimate.bind(null, id)} submitLabel="Lưu thông tin chung" size="sm">
                <EstimateFields d={e} {...opts} />
              </ActionForm>
            ) : (
              <DescList
                items={[
                  ['Công trình', e.title],
                  ['Hạng mục', e.item ?? '-'],
                  ['Địa điểm', e.location ?? '-'],
                  ['Khu vực', e.region ?? '-'],
                  ['Ngày lập', formatDate(e.estimateDate)],
                  ['Cơ hội', e.opportunity ? <Link key="o" className="text-brand hover:underline" href={`/co-hoi/${e.opportunity.id}`}>{e.opportunity.title}</Link> : '-'],
                  ['Hợp đồng', e.contract ? <Link key="c" className="text-brand hover:underline" href={`/hop-dong/${e.contract.id}`}>{e.contract.number}</Link> : '-'],
                  ['Bảng giá nhân công', e.laborTable?.name ?? '-'],
                  ['Bảng giá ca máy', e.machineTable?.name ?? '-'],
                  ['Bảng giá vật liệu', e.materialTable?.name ?? '-'],
                  ['Ghi chú', e.note ?? '-'],
                ]}
              />
            )}
          </Card>

          <Card title={`Công tác (${e.lines.length})`}>
            {lines.length ? (
              <Table>
                <thead>
                  <tr>
                    <Th>STT</Th><Th>Mã hiệu</Th><Th>Nội dung công việc</Th><Th>ĐVT</Th><Th className="text-right">Khối lượng</Th>
                    <Th className="text-right">Đơn giá VL</Th><Th className="text-right">Đơn giá NC</Th><Th className="text-right">Đơn giá máy</Th><Th className="text-right">Thành tiền</Th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l, i) => (
                    <tr key={l.id} className="border-t border-line align-top">
                      <Td className="text-sm">{i + 1}</Td>
                      <Td className="text-sm">{l.code}</Td>
                      <Td>
                        {l.section && <div className="text-xs font-semibold uppercase text-muted">{l.section}</div>}
                        <div className="text-sm">{l.name}</div>
                        {l.quantityNote && <div className="text-xs text-muted">Diễn giải KL: {l.quantityNote}</div>}
                        {(l.kVl !== 1 || l.kNc !== 1 || l.kM !== 1) && <div className="text-xs text-orange-700">Hệ số VL {l.kVl}, NC {l.kNc}, máy {l.kM}: {l.adjustReason}</div>}
                        {l.kind === 'VAN_CHUYEN' && <div className="text-xs text-muted">Cước vận chuyển, tính vào chi phí vật liệu</div>}
                        {l.source && <div className="text-xs text-muted">{l.kind === 'VAN_CHUYEN' ? 'Nguồn đơn giá cước' : 'Nguồn giá'}: {l.source}</div>}
                        {l.norm && <div className="text-xs text-muted">{l.norm.normSet.code}{l.norm.normSet.referenceOnly ? ' (tham khảo)' : ''}</div>}
                        <details className="mt-1">
                          <summary className="cursor-pointer text-xs text-brand">Hao phí, đơn giá{canEdit ? ', sửa dòng' : ''}</summary>
                          <table className="mt-2 w-full text-xs">
                            <thead><tr className="text-muted"><th className="text-left">Mã</th><th className="text-left">Thành phần</th><th>ĐVT</th><th className="text-right">Hao phí</th><th className="text-right">Đơn giá</th></tr></thead>
                            <tbody>
                              {l.comps.map((c) => (
                                <tr key={c.code}>
                                  <td>{c.code}</td><td>{KIND_LABEL[c.kind]}: {c.name}</td><td className="text-center">{c.unit}</td><td className="text-right">{qtyFmt(c.qty)}</td>
                                  <td className={c.price === null && c.unit.trim() !== '%' ? 'text-right font-semibold text-red-700' : 'text-right'}>{c.unit.trim() === '%' ? '-' : c.price === null ? 'Chưa có giá' : formatVnd(c.price)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          {canEdit && l.kind === 'VAN_CHUYEN' && (
                            <div className="mt-3 space-y-2 rounded-lg border border-line p-3">
                              <ActionForm action={updateLine.bind(null, l.id)} submitLabel="Lưu dòng cước" size="sm">
                                <TransportFields
                                  materials={vlMaterials}
                                  value={(() => {
                                    const params = parseTransport(l.transport)
                                    return params ? { params, unit: l.unit, quantity: l.quantity, quantityNote: l.quantityNote, source: l.source, section: l.section } : undefined
                                  })()}
                                />
                              </ActionForm>
                              <ActionForm action={deleteLine.bind(null, l.id)} submitLabel="Xóa dòng" variant="ghost" size="sm" confirm="Xóa dòng này?" inline />
                            </div>
                          )}
                          {canEdit && l.kind !== 'VAN_CHUYEN' && (
                            <div className="mt-3 space-y-2 rounded-lg border border-line p-3">
                              <ActionForm action={updateLine.bind(null, l.id)} submitLabel="Lưu dòng" size="sm">
                                <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                                  <Field label="Khối lượng"><Input name="quantity" defaultValue={String(l.quantity).replace('.', ',')} inputMode="decimal" /></Field>
                                  <Field label="Nhóm, hạng mục"><Input name="section" defaultValue={l.section ?? ''} /></Field>
                                  <Field label="Diễn giải khối lượng" className="col-span-2"><Input name="quantityNote" defaultValue={l.quantityNote ?? ''} /></Field>
                                  {l.kind === 'DINH_MUC' && (
                                    <>
                                      <Field label="Hệ số VL"><Input name="kVl" defaultValue={String(l.kVl).replace('.', ',')} inputMode="decimal" /></Field>
                                      <Field label="Hệ số NC"><Input name="kNc" defaultValue={String(l.kNc).replace('.', ',')} inputMode="decimal" /></Field>
                                      <Field label="Hệ số máy"><Input name="kM" defaultValue={String(l.kM).replace('.', ',')} inputMode="decimal" /></Field>
                                      <Field label="Căn cứ điều chỉnh"><Input name="adjustReason" defaultValue={l.adjustReason ?? ''} /></Field>
                                    </>
                                  )}
                                </div>
                              </ActionForm>
                              <ActionForm action={deleteLine.bind(null, l.id)} submitLabel="Xóa dòng" variant="ghost" size="sm" confirm="Xóa dòng này?" inline />
                            </div>
                          )}
                        </details>
                      </Td>
                      <Td className="text-sm">{l.unit}</Td>
                      <Td className="num text-right">{qtyFmt(l.quantity)}</Td>
                      <Td className="num text-right">{formatVnd(l.unitVl)}</Td>
                      <Td className="num text-right">{formatVnd(l.unitNc)}</Td>
                      <Td className="num text-right">{formatVnd(l.unitM)}</Td>
                      <Td className="num text-right font-medium">{formatVnd(l.amountVl + l.amountNc + l.amountM)}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : (
              <p className="text-sm text-muted">Chưa có công tác.</p>
            )}
          </Card>

          {canEdit && (
            <div className="grid gap-4 lg:grid-cols-2">
              <Card title="Thêm công tác theo mã định mức">
                {norms.length ? (
                  <ActionForm action={addNormLine.bind(null, id)} submitLabel="Thêm công tác" size="sm">
                    <Field label="Mã định mức (đã duyệt)" required>
                      <Select name="normId" placeholder="Chọn mã" options={norms.map((n) => ({ value: n.id, label: `${n.code} - ${n.name} (${n.unit}) · ${n.normSet.code}` }))} />
                    </Field>
                    <div className="grid grid-cols-2 gap-2">
                      <Field label="Khối lượng" required><Input name="quantity" inputMode="decimal" /></Field>
                      <Field label="Nhóm, hạng mục"><Input name="section" /></Field>
                    </div>
                    <Field label="Diễn giải khối lượng"><Input name="quantityNote" /></Field>
                    <details>
                      <summary className="cursor-pointer text-sm text-brand">Hệ số điều chỉnh (mặc định 1)</summary>
                      <div className="mt-2 grid grid-cols-3 gap-2">
                        <Field label="Hệ số VL"><Input name="kVl" defaultValue="1" inputMode="decimal" /></Field>
                        <Field label="Hệ số NC"><Input name="kNc" defaultValue="1" inputMode="decimal" /></Field>
                        <Field label="Hệ số máy"><Input name="kM" defaultValue="1" inputMode="decimal" /></Field>
                      </div>
                      <Field label="Căn cứ điều chỉnh"><Input name="adjustReason" /></Field>
                    </details>
                  </ActionForm>
                ) : (
                  <p className="text-sm text-muted">Chưa có mã định mức đã duyệt. Nhập tại <Link className="text-brand underline" href="/du-toan/danh-muc?tab=dinh-muc">Định mức, bảng giá</Link>.</p>
                )}
              </Card>
              <Card title="Thêm theo báo giá nhà cung cấp">
                {quoteItems.length ? (
                  <ActionForm action={addQuoteLine.bind(null, id)} submitLabel="Thêm dòng báo giá" size="sm">
                    <Field label="Hạng mục báo giá (đã duyệt)" required hint="Cây, cỏ, vật tư chưa có trong định mức; giá chưa VAT">
                      <Select
                        name="priceItemId"
                        placeholder="Chọn hạng mục"
                        options={quoteItems.map((p) => ({
                          value: p.id,
                          label: `${p.resource.name} (${p.resource.unit}) · ${formatVnd(p.price)} đ · ${p.priceTable.supplier ?? ''}${p.priceTable.validUntil && p.priceTable.validUntil < e.estimateDate ? ' · QUÁ HẠN' : ''}${p.priceTable.isTest ? ' · THỬ NGHIỆM' : ''}`,
                        }))}
                      />
                    </Field>
                    <div className="grid grid-cols-2 gap-2">
                      <Field label="Khối lượng" required><Input name="quantity" inputMode="decimal" /></Field>
                      <Field label="Nhóm, hạng mục"><Input name="section" /></Field>
                    </div>
                    <Field label="Diễn giải khối lượng"><Input name="quantityNote" /></Field>
                  </ActionForm>
                ) : (
                  <p className="text-sm text-muted">Chưa có báo giá nhà cung cấp đã duyệt. Nhập tại <Link className="text-brand underline" href="/du-toan/danh-muc?tab=bang-gia">Định mức, bảng giá</Link> (loại bảng: báo giá nhà cung cấp), Giám đốc duyệt rồi chọn tại đây.</p>
                )}
              </Card>
              <div className="lg:col-span-2">
                <Card title="Thêm cước vận chuyển vật liệu đến hiện trường">
                  <ActionForm action={addTransportLine.bind(null, id)} submitLabel="Thêm dòng cước" size="sm">
                    <p className="text-sm text-muted">
                      Loại xe, cự ly, đơn giá cước biến động theo thị trường nên người lập nhập tay từng lần, ghi rõ nguồn. Đơn giá cước = đơn giá trọn gói, hoặc đơn giá theo km x cự ly,
                      hoặc giá ca xe / (tải trọng x số chuyến mỗi ca); cộng bốc xếp nếu có; làm tròn đến đồng. Thành tiền cộng vào chi phí vật liệu (giá vật liệu đến hiện trường).
                    </p>
                    <TransportFields materials={vlMaterials} />
                  </ActionForm>
                </Card>
              </div>
              <div className="lg:col-span-2">
                <Card title="Nhập khối lượng từ Excel">
                  <ActionForm action={importLines.bind(null, id)} submitLabel="Nhập khối lượng" size="sm">
                    <p className="text-sm text-muted">
                      Tệp cần một dòng tiêu đề có cột <b>Mã hiệu</b> và <b>Khối lượng</b>; có thể thêm cột Hạng mục, Nội dung, Đơn vị, Diễn giải. Dòng không mã (tên nhóm) được lấy làm hạng mục.
                      Mã ghép với định mức đã duyệt hoặc mã tài nguyên trong báo giá đã duyệt còn hiệu lực; dòng mã &quot;BG&quot; tìm theo đúng tên hạng mục báo giá.
                      Có cột Đơn vị thì phải trùng đơn vị định mức. Có một dòng lỗi thì không nhập dòng nào. <a className="text-brand underline" href="/du-toan/mau-nhap-khoi-luong">Tải tệp mẫu</a>
                    </p>
                    <div className="grid gap-2 md:grid-cols-2">
                      <Field label="Tệp Excel (.xlsx, tối đa 4 MB, đọc trang tính đầu tiên)"><Input type="file" name="file" accept=".xlsx" /></Field>
                      <Field label="Hoặc dán bảng từ Excel (gồm dòng tiêu đề)"><Textarea name="rows" rows={3} /></Field>
                    </div>
                  </ActionForm>
                </Card>
              </div>
            </div>
          )}

          <Card title="Tổng hợp dự toán chi phí xây dựng (Bảng 3.8 Phụ lục III TT 36/2026/TT-BXD)">
            <Table>
              <thead><tr><Th>Khoản mục</Th><Th>Cách tính</Th><Th className="text-right">Giá trị (đồng)</Th></tr></thead>
              <tbody>
                <tr className="border-t border-line"><Td>Chi phí vật liệu (VL)</Td><Td className="text-sm text-muted">Cộng các dòng{transportTotal > 0 ? `, gồm cước vận chuyển ${formatVnd(transportTotal)}` : ''}</Td><Td className="num text-right">{formatVnd(totals.vl)}</Td></tr>
                <tr className="border-t border-line"><Td>Chi phí nhân công (NC)</Td><Td className="text-sm text-muted">Cộng các dòng</Td><Td className="num text-right">{formatVnd(totals.nc)}</Td></tr>
                <tr className="border-t border-line"><Td>Chi phí máy thi công (M)</Td><Td className="text-sm text-muted">Cộng các dòng</Td><Td className="num text-right">{formatVnd(totals.m)}</Td></tr>
                <tr className="border-t border-line font-semibold"><Td>Chi phí trực tiếp (T)</Td><Td className="text-sm text-muted">VL + NC + M</Td><Td className="num text-right">{formatVnd(totals.direct)}</Td></tr>
                <tr className="border-t border-line"><Td>Chi phí chung (C)</Td><Td className="text-sm text-muted">{e.overheadBase === 'NC' ? 'NC' : 'T'} x {formatPercent(e.overheadRate, 2)}</Td><Td className="num text-right">{formatVnd(totals.overhead)}</Td></tr>
                <tr className="border-t border-line"><Td>Chi phí một số công việc không xác định được khối lượng từ thiết kế (TT)</Td><Td className="text-sm text-muted">T x {formatPercent(e.undefinedRate, 2)}</Td><Td className="num text-right">{formatVnd(totals.undefinedWork)}</Td></tr>
                <tr className="border-t border-line font-semibold"><Td>Chi phí gián tiếp (GT)</Td><Td className="text-sm text-muted">C + TT</Td><Td className="num text-right">{formatVnd(totals.indirect)}</Td></tr>
                <tr className="border-t border-line"><Td>Thu nhập chịu thuế tính trước (TL)</Td><Td className="text-sm text-muted">(T + GT) x {formatPercent(e.profitRate, 2)}</Td><Td className="num text-right">{formatVnd(totals.profit)}</Td></tr>
                <tr className="border-t border-line font-semibold"><Td>Chi phí xây dựng trước thuế (GXDTT)</Td><Td className="text-sm text-muted">T + GT + TL</Td><Td className="num text-right">{formatVnd(totals.beforeVat)}</Td></tr>
                <tr className="border-t border-line"><Td>Thuế giá trị gia tăng (GTGT)</Td><Td className="text-sm text-muted">GXDTT x {formatPercent(e.vatRate, 0)}</Td><Td className="num text-right">{formatVnd(totals.vat)}</Td></tr>
                <tr className="border-t border-line font-semibold"><Td>Chi phí xây dựng sau thuế (GXD)</Td><Td className="text-sm text-muted">GXDTT + GTGT</Td><Td className="num text-right">{formatVnd(totals.afterVat)}</Td></tr>
                <tr className="border-t border-line"><Td>Chi phí nhà tạm để ở và điều hành thi công (LT)</Td><Td className="text-sm text-muted">GXDTT x {formatPercent(e.campRate, 2)} x (1 + GTGT)</Td><Td className="num text-right">{formatVnd(totals.camp)}</Td></tr>
                <tr className="border-t-2 border-ink font-bold"><Td>TỔNG CỘNG</Td><Td className="text-sm text-muted">GXD + LT</Td><Td className="num text-right">{formatVnd(totals.total)}</Td></tr>
              </tbody>
            </Table>
            <p className="mt-2 text-xs text-muted">Khoản nhà tạm: bản công bố của Phụ lục III ghi &quot;GXDTT x Tỷ lệ x TGTGT&quot;; phần mềm tính GXDTT x tỷ lệ x (1 + thuế suất GTGT). Kế toán đối chiếu bản gốc trước khi dùng khoản này.</p>
          </Card>

          <Card title={`Tổng hợp vật tư, nhân công, máy (${materials.length})`}>
            <details>
              <summary className="cursor-pointer text-sm text-brand">Xem bảng tổng hợp</summary>
              <Table>
                <thead><tr><Th>Loại</Th><Th>Mã</Th><Th>Tên</Th><Th>ĐVT</Th><Th className="text-right">Khối lượng</Th><Th className="text-right">Đơn giá</Th><Th className="text-right">Thành tiền</Th></tr></thead>
                <tbody>
                  {materials.map((m) => (
                    <tr key={`${m.kind}${m.code}${m.price}`} className="border-t border-line">
                      <Td className="text-sm">{KIND_LABEL[m.kind]}</Td><Td className="text-sm">{m.code}</Td><Td className="text-sm">{m.name}</Td><Td className="text-sm">{m.unit}</Td>
                      <Td className="num text-right">{qtyFmt(m.quantity)}</Td><Td className="num text-right">{m.price === null ? 'Chưa có giá' : formatVnd(m.price)}</Td><Td className="num text-right">{formatVnd(m.amount)}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              <p className="mt-2 text-xs text-muted">Không gồm thành phần tính theo % (vật liệu khác, máy khác); cộng bảng này có thể lệch vài đồng so với tổng các dòng do làm tròn từng dòng.</p>
            </details>
          </Card>
        </div>

        <div className="space-y-4">
          <Card title="Tỷ lệ chi phí">
            <DescList
              items={[
                ['Loại công trình', e.workCategory ?? 'Chưa chọn'],
                [overheadLabel, formatPercent(e.overheadRate, 2)],
                ['Công việc không xác định được KL', formatPercent(e.undefinedRate, 2)],
                ['Thu nhập chịu thuế tính trước', formatPercent(e.profitRate, 2)],
                ['Nhà tạm', formatPercent(e.campRate, 2)],
                ['Căn cứ', e.rateNote ?? '-'],
              ]}
            />
            {canEdit && (
              <div className="mt-4 space-y-4 border-t border-line pt-4">
                <ActionForm action={saveRates.bind(null, id)} submitLabel="Tra theo TT 36/2026" size="sm">
                  <input type="hidden" name="mode" value="tra" />
                  <Field label="Loại công trình (Bảng 3.3, 3.5, 3.6)" required>
                    <Select name="workCategory" defaultValue={e.workCategory ?? ''} placeholder="Chọn" options={WORK_CATEGORIES.map((c) => ({ value: c, label: c }))} />
                  </Field>
                  <Field label="Chi phí chung tính trên">
                    <Select name="overheadBase" defaultValue={e.overheadBase} options={[{ value: 'T', label: 'Chi phí trực tiếp (Bảng 3.3)' }, { value: 'NC', label: 'Chi phí nhân công, thi công hoàn toàn thủ công (Bảng 3.4)' }]} />
                  </Field>
                  <Field label="Nhà tạm (Bảng 3.7)">
                    <Select name="campCategory" defaultValue={e.campCategory ?? ''} placeholder="Không tính" options={CAMP_CATEGORIES.map((c) => ({ value: c, label: c }))} />
                  </Field>
                  <Field label="Quy mô tra bảng (tỷ đồng)" hint="Bảng 3.3, 3.7: chi phí xây dựng trước thuế của công trình; Bảng 3.4: chi phí nhân công. Để trống: lấy số của dự toán này.">
                    <Input name="scaleBillion" defaultValue={e.scaleBillion != null ? String(e.scaleBillion).replace('.', ',') : ''} inputMode="decimal" />
                  </Field>
                  <Checkbox name="includeUndefined" label="Tính chi phí công việc không xác định được khối lượng (Bảng 3.5)" defaultChecked={e.undefinedRate > 0} />
                </ActionForm>
                <details>
                  <summary className="cursor-pointer text-sm text-brand">Nhập tỷ lệ tay</summary>
                  <ActionForm action={saveRates.bind(null, id)} submitLabel="Lưu tỷ lệ" size="sm" className="mt-2 space-y-3">
                    <input type="hidden" name="mode" value="nhap" />
                    <input type="hidden" name="workCategory" value={e.workCategory ?? ''} />
                    <Field label="Chi phí chung tính trên">
                      <Select name="overheadBase" defaultValue={e.overheadBase} options={[{ value: 'T', label: 'Chi phí trực tiếp' }, { value: 'NC', label: 'Chi phí nhân công' }]} />
                    </Field>
                    <div className="grid grid-cols-2 gap-2">
                      <Field label="Chi phí chung (%)"><Input name="overheadRate" defaultValue={String(e.overheadRate).replace('.', ',')} inputMode="decimal" /></Field>
                      <Field label="Không xác định KL (%)"><Input name="undefinedRate" defaultValue={String(e.undefinedRate).replace('.', ',')} inputMode="decimal" /></Field>
                      <Field label="Thu nhập chịu thuế (%)"><Input name="profitRate" defaultValue={String(e.profitRate).replace('.', ',')} inputMode="decimal" /></Field>
                      <Field label="Nhà tạm (%)"><Input name="campRate" defaultValue={String(e.campRate).replace('.', ',')} inputMode="decimal" /></Field>
                    </div>
                    <Field label="Căn cứ" required><Textarea name="rateNote" rows={2} defaultValue={e.rateNote ?? ''} /></Field>
                  </ActionForm>
                </details>
              </div>
            )}
          </Card>

          <Card title="Phê duyệt">
            <DescList
              items={[
                ['Người lập', `${e.createdBy.name}`],
                ['Người duyệt', e.approvedBy ? `${e.approvedBy.name}, ${formatDateTime(e.approvedAt)}` : '-'],
                ['Phiên bản trước', e.previous ? <Link key="p" className="text-brand hover:underline" href={`/du-toan/${e.previous.id}`}>{estimateNumberLabel(e.previous)}</Link> : '-'],
              ]}
            />
            <div className="mt-3 space-y-3">
              {canEdit && <ActionForm action={submitEstimate.bind(null, id)} submitLabel="Trình Giám đốc duyệt" />}
              {e.status === 'CHO_DUYET' && can.approveEstimate(user) && (
                <>
                  <ActionForm action={approveEstimate.bind(null, id)} submitLabel="Duyệt dự toán" />
                  <ActionForm action={returnEstimate.bind(null, id)} submitLabel="Trả lại" variant="danger" size="sm">
                    <Field label="Lý do trả lại"><Textarea name="reason" rows={2} /></Field>
                  </ActionForm>
                </>
              )}
              {e.status === 'DA_DUYET' && !e.next && can.estimate(user) && can.editEstimate(user, base) && (
                <ActionForm action={newVersion.bind(null, id)} submitLabel="Tạo phiên bản mới để sửa" variant="secondary" size="sm" />
              )}
            </div>
          </Card>

          {canLink && linkOpts && (
            <Card title="Liên kết cơ hội, hợp đồng">
              <ActionForm action={linkEstimate.bind(null, id)} submitLabel="Lưu liên kết" size="sm" variant="secondary">
                <p className="text-xs text-muted">Không làm thay đổi chi phí nên sửa được cả khi dự toán đã duyệt.</p>
                <Field label="Cơ hội bán hàng"><Select name="opportunityId" defaultValue={e.opportunityId ?? ''} placeholder="Không gắn" options={linkOpts.opportunities.map((o) => ({ value: o.id, label: o.label }))} /></Field>
                <Field label="Hợp đồng"><Select name="contractId" defaultValue={e.contractId ?? ''} placeholder="Không gắn" options={linkOpts.contracts.map((o) => ({ value: o.id, label: o.label }))} /></Field>
              </ActionForm>
            </Card>
          )}

          {e.status === 'DA_DUYET' && (
            <Card title="Dùng dự toán">
              <div className="space-y-3 text-sm">
                {e.quoteId ? (
                  <p>Đã lập báo giá: <Link className="font-semibold text-brand hover:underline" href={`/bao-gia/${e.quoteId}`}>xem báo giá</Link></p>
                ) : can.sell(user) ? (
                  e.opportunityId ? (
                    <ActionForm action={createQuoteFromEstimate.bind(null, id)} submitLabel="Lập báo giá nháp" variant="secondary" size="sm" confirm="Lập báo giá nháp từ dự toán này?" />
                  ) : (
                    <p className="text-muted">Gắn cơ hội bán hàng để lập báo giá.</p>
                  )
                ) : null}
                {linkedContract ? (
                  <>
                    <ActionForm action={pushToBudget.bind(null, id)} submitLabel={`Đổ chi phí vào dự toán công trình ${linkedContract.number}`} variant="secondary" size="sm" confirm="Ghi đè vật liệu, nhân công, máy của dự toán công trình bằng số của dự toán này? Giám đốc duyệt lại tại hợp đồng." />
                    {budget?.estimateId === id && linkedContract.projectCode && (
                      <p><Link className="font-semibold text-brand hover:underline" href={`/cong-trinh/${linkedContract.id}/so-sanh`}>So sánh dự toán với chi phí thực tế</Link></p>
                    )}
                  </>
                ) : (
                  <p className="text-muted">Gắn hợp đồng để đổ chi phí trực tiếp vào dự toán công trình.</p>
                )}
                <p><Link className="text-brand hover:underline" href={`/du-toan/${id}/bu-gia`}>Tính bù chênh lệch giá vật liệu</Link></p>
              </div>
            </Card>
          )}

          <Card title="Lịch sử">
            <History entity="Estimate" entityId={id} />
          </Card>
        </div>
      </div>
    </>
  )
}
