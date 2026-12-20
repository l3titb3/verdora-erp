import { Fragment } from 'react'
import { ActionForm } from '@/components/action-form'
import { Field, Input, Select } from '@/components/form'
import { Table, Td, Th } from '@/components/ui'
import { TransportFields } from '@/components/transport-fields'
import { parseTransport } from '@/lib/rules/transport'
import { formatVnd } from '@/lib/rules/money'
import { KIND_LABEL } from '@/lib/rules/estimate'
import type { EstimateView } from '@/lib/queries/estimate-view'
import { deleteLine, updateLine } from '@/app/(app)/du-toan/actions'

type Line = EstimateView['lines'][number]

const qtyFmt = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 4 })
const dec = (n: number) => String(n).replace('.', ',')

/** Nhãn căn cứ giá ngắn của một dòng (mẫu giao diện mục 1) */
export function basisTag(l: Pick<Line, 'kind' | 'norm'>) {
  if (l.kind === 'BAO_GIA') return { label: 'Báo giá NCC', className: 'bg-amber-50 text-amber-800' }
  if (l.kind === 'VAN_CHUYEN') return { label: 'Cước nhập tay', className: 'bg-violet-50 text-violet-800' }
  return { label: l.norm?.normSet.referenceOnly ? 'Định mức tham khảo' : 'Đơn giá theo định mức', className: 'bg-sky-50 text-sky-800' }
}

/** Bảng công tác của một hạng mục: nhóm theo nhóm công việc, có diễn giải khối lượng, căn cứ giá, sửa dòng */
export function EstimateLinesTable({
  lines,
  canEdit,
  items,
  materials,
  showComponents = true,
}: {
  lines: Line[]
  canEdit: boolean
  items: { id: string; name: string }[]
  materials: Array<{ code: string; name: string; unit: string; quantity: number }>
  showComponents?: boolean
}) {
  if (!lines.length) return <p className="text-sm text-muted">Chưa có công tác.</p>
  const itemOptions = items.map((i) => ({ value: i.id, label: i.name }))
  let lastSection: string | null | undefined
  return (
    <Table>
      <thead>
        <tr>
          <Th>STT</Th><Th>Mã hiệu</Th><Th className="min-w-72">Nội dung công việc, diễn giải khối lượng</Th><Th>ĐVT</Th><Th className="text-right">Khối lượng</Th>
          <Th className="text-right">Đơn giá VL</Th><Th className="text-right">Đơn giá NC</Th><Th className="text-right">Đơn giá máy</Th><Th className="text-right">Thành tiền</Th>
        </tr>
      </thead>
      <tbody>
        {lines.map((l, i) => {
          const tag = basisTag(l)
          const sectionRow = l.section !== lastSection && l.section
          lastSection = l.section
          return (
            <Fragment key={l.id}>
              {sectionRow && (
                <tr className="border-t border-line bg-emerald-50/60"><Td colSpan={9} className="text-xs font-semibold uppercase text-brand">{l.section}</Td></tr>
              )}
              <tr className="border-t border-line align-top">
                <Td className="text-sm">{i + 1}</Td>
                <Td className="whitespace-nowrap text-sm">
                  <div>{l.code}</div>
                  <span className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[11px] font-semibold ${tag.className}`}>{tag.label}</span>
                </Td>
                <Td className="min-w-72">
                  <div className="text-sm">{l.name}</div>
                  {l.quantityNote && <div className="text-xs text-muted">Diễn giải KL: {l.quantityNote}</div>}
                  {(l.kVl !== 1 || l.kNc !== 1 || l.kM !== 1) && <div className="text-xs text-orange-700">Hệ số VL {l.kVl}, NC {l.kNc}, máy {l.kM}: {l.adjustReason}</div>}
                  {l.kind === 'VAN_CHUYEN' && <div className="text-xs text-muted">Cước vận chuyển, tính vào chi phí vật liệu</div>}
                  <div className="text-xs text-muted">
                    Căn cứ: {l.kind === 'DINH_MUC' ? `${l.norm?.normSet.name ?? 'định mức'} (${l.norm?.normSet.code ?? ''}), giá theo bảng giá đã chọn` : l.source ?? '-'}
                  </div>
                  {showComponents && (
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
                            {itemOptions.length > 0 && (
                              <Field label="Hạng mục"><Select name="itemId" defaultValue={l.itemId ?? ''} placeholder="Phần chung" options={itemOptions} /></Field>
                            )}
                            <TransportFields
                              materials={materials}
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
                              <Field label="Khối lượng"><Input name="quantity" defaultValue={dec(l.quantity)} inputMode="decimal" /></Field>
                              <Field label="Nhóm công việc"><Input name="section" defaultValue={l.section ?? ''} /></Field>
                              <Field label="Diễn giải khối lượng" className="col-span-2"><Input name="quantityNote" defaultValue={l.quantityNote ?? ''} /></Field>
                              {itemOptions.length > 0 && (
                                <Field label="Hạng mục" className="col-span-2"><Select name="itemId" defaultValue={l.itemId ?? ''} placeholder="Phần chung" options={itemOptions} /></Field>
                              )}
                              {l.kind === 'DINH_MUC' && (
                                <>
                                  <Field label="Hệ số VL"><Input name="kVl" defaultValue={dec(l.kVl)} inputMode="decimal" /></Field>
                                  <Field label="Hệ số NC"><Input name="kNc" defaultValue={dec(l.kNc)} inputMode="decimal" /></Field>
                                  <Field label="Hệ số máy"><Input name="kM" defaultValue={dec(l.kM)} inputMode="decimal" /></Field>
                                  <Field label="Căn cứ điều chỉnh"><Input name="adjustReason" defaultValue={l.adjustReason ?? ''} /></Field>
                                </>
                              )}
                            </div>
                          </ActionForm>
                          <ActionForm action={deleteLine.bind(null, l.id)} submitLabel="Xóa dòng" variant="ghost" size="sm" confirm="Xóa dòng này?" inline />
                        </div>
                      )}
                    </details>
                  )}
                </Td>
                <Td className="text-sm">{l.unit}</Td>
                <Td className="num text-right">{qtyFmt(l.quantity)}</Td>
                <Td className="num text-right">{formatVnd(l.unitVl)}</Td>
                <Td className="num text-right">{formatVnd(l.unitNc)}</Td>
                <Td className="num text-right">{formatVnd(l.unitM)}</Td>
                <Td className="num text-right font-medium">{formatVnd(l.amountVl + l.amountNc + l.amountM)}</Td>
              </tr>
            </Fragment>
          )
        })}
      </tbody>
    </Table>
  )
}
