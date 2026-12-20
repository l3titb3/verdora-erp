import Link from 'next/link'
import { prisma } from '@/lib/db'
import { estimateView } from '@/lib/queries/estimate-view'
import { Badge, Card, Notice, Table, Td, Th, buttonClass } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Field, Input, Select } from '@/components/form'
import { ScreenTitle } from '@/components/estimate-screen'
import { formatVnd } from '@/lib/rules/money'
import { parseNumber } from '@/lib/action'
import { TEMPLATES, expandTemplate, findTemplate } from '@/lib/rules/estimate-templates'
import { applyTemplate } from '../../actions'

export const metadata = { title: 'Mẫu cấu kiện cây xanh' }

const qtyFmt = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 4 })

/** 1B. Mẫu cấu kiện cây xanh: nhập số giàn, số cây, diện tích; phần mềm tự sinh công tác, khối lượng, diễn giải */
export default async function TemplatePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ mau?: string; n?: string; hm?: string }> }) {
  const { id } = await params
  const sp = await searchParams
  const { e, canEdit } = await estimateView(id)
  const t = findTemplate(sp.mau ?? null) ?? TEMPLATES[0]
  const n = sp.n ? parseNumber(sp.n) : null
  const preview = n && n > 0 ? expandTemplate(t, n) : null
  const codes = [...new Set(t.rows.flatMap((r) => (r.type === 'NORM' ? [r.code] : [])))]
  const [norms, quoteItems] = await Promise.all([
    prisma.norm.findMany({ where: { code: { in: codes }, status: 'DA_DUYET' }, select: { code: true, unit: true, name: true } }),
    canEdit
      ? prisma.priceItem.findMany({
          where: { priceTable: { kind: 'BAO_GIA', status: 'DA_DUYET' } },
          orderBy: [{ resource: { name: 'asc' } }],
          select: { id: true, price: true, resource: { select: { name: true, unit: true } }, priceTable: { select: { supplier: true, isTest: true } } },
        })
      : [],
  ])
  const normByCode = new Map(norms.map((x) => [x.code, x]))
  const missing = codes.filter((c) => !normByCode.has(c))
  const quoteOptions = (unit: string) =>
    quoteItems
      .filter((q) => q.resource.unit.replace(/\s+/g, '').toLowerCase() === unit)
      .map((q) => ({ value: q.id, label: `${q.resource.name} (${q.resource.unit}) · ${formatVnd(q.price)} đ · ${q.priceTable.supplier ?? ''}${q.priceTable.isTest ? ' · THỬ NGHIỆM' : ''}` }))
  const plantRow = t.rows.find((r) => r.type === 'PLANT')
  const stakeRow = t.rows.find((r) => r.type === 'STAKE')
  const itemOptions = e.items.map((i) => ({ value: i.id, label: i.name }))

  return (
    <>
      <ScreenTitle
        no="1B"
        title="Mẫu cấu kiện cây xanh"
        description="Người không chuyên dự toán chỉ cần nhập số giàn, số cây hoặc diện tích; phần mềm tự sinh các dòng công tác theo định mức với khối lượng và diễn giải."
      />

      <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-4">
        {TEMPLATES.map((x) => (
          <Link
            key={x.key}
            href={`/du-toan/${id}/mau-cau-kien?mau=${x.key}`}
            aria-current={x.key === t.key ? 'page' : undefined}
            className={`rounded-xl border p-3 text-left ${x.key === t.key ? 'border-2 border-brand bg-emerald-50' : 'border-line bg-white hover:border-brand'}`}
          >
            <div className="font-semibold text-ink">{x.name}</div>
            <div className="mt-1 text-xs text-muted">{x.description}</div>
          </Link>
        ))}
      </div>

      <Card title={`${t.name}: xem trước khối lượng`}>
        <form method="get" className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="mau" value={t.key} />
          <Field label={`${t.inputLabel} (${t.inputUnit})`}><Input name="n" defaultValue={sp.n ?? ''} inputMode="decimal" /></Field>
          <button type="submit" className={buttonClass('secondary', 'sm')}>Xem trước</button>
        </form>
        <p className="mt-2 text-xs text-muted">{t.note}</p>
        {missing.length > 0 && (
          <div className="mt-3">
            <Notice tone="amber">
              Chưa có mã định mức đã duyệt: {missing.join(', ')}. Nhập và duyệt tại <Link className="underline" href="/du-toan/danh-muc?tab=dinh-muc">Định mức, bảng giá</Link> trước khi dùng mẫu này.
            </Notice>
          </div>
        )}
        <div className="mt-3">
          <Table>
            <thead><tr><Th>Mã hiệu</Th><Th>Công tác</Th><Th>ĐVT</Th><Th>Công thức khối lượng</Th><Th className="text-right">Khối lượng</Th><Th>Danh mục</Th></tr></thead>
            <tbody>
              {(preview ?? t.rows.map((row) => ({ row, quantity: null as number | null, note: '' }))).map(({ row, quantity }, i) => {
                const nm = row.type === 'NORM' ? normByCode.get(row.code) : null
                return (
                  <tr key={i} className="border-t border-line">
                    <Td className="text-sm">{row.type === 'NORM' ? row.code : 'BG'}</Td>
                    <Td className="text-sm">{row.purpose}</Td>
                    <Td className="text-sm">{row.unit}</Td>
                    <Td className="text-sm text-muted">{row.formula}</Td>
                    <Td className="num text-right">{quantity === null ? '-' : qtyFmt(quantity)}</Td>
                    <Td className="text-sm">
                      {row.type === 'NORM' ? (
                        nm ? <Badge tone="green">Đã duyệt</Badge> : <Badge tone="red">Chưa có mã</Badge>
                      ) : (
                        <span className="text-muted">Chọn từ báo giá{row.type === 'STAKE' ? ' (không bắt buộc)' : ''}</span>
                      )}
                    </Td>
                  </tr>
                )
              })}
            </tbody>
          </Table>
        </div>
      </Card>

      {canEdit ? (
        <Card title="Thêm vào dự toán">
          <ActionForm action={applyTemplate.bind(null, id)} submitLabel="Sinh công tác theo mẫu" size="sm">
            <input type="hidden" name="template" value={t.key} />
            <div className="grid gap-2 md:grid-cols-2">
              <Field label={`${t.inputLabel} (${t.inputUnit})`} required><Input name="n" defaultValue={sp.n ?? ''} inputMode="decimal" /></Field>
              <Field label="Hạng mục"><Select name="itemId" defaultValue={sp.hm ?? e.items[0]?.id ?? ''} placeholder="Phần chung" options={itemOptions} /></Field>
              {plantRow && t.plantLabel && (
                <Field label={t.plantLabel} required hint={quoteOptions(plantRow.unit).length ? undefined : `Chưa có báo giá đã duyệt đơn vị ${plantRow.unit}`}>
                  <Select name="plantId" placeholder="Chọn" options={quoteOptions(plantRow.unit)} />
                </Field>
              )}
              {stakeRow && t.stakeLabel && (
                <Field label={t.stakeLabel}>
                  <Select name="stakeId" placeholder="Không thêm cọc" options={quoteOptions(stakeRow.unit)} />
                </Field>
              )}
            </div>
            <p className="text-xs text-muted">Thiếu một mã định mức hoặc sai đơn vị thì không thêm dòng nào. Giá định mức lấy theo 3 bảng giá đã chọn của dự toán; dòng cây, cọc lấy giá báo giá đã duyệt.</p>
          </ActionForm>
        </Card>
      ) : (
        <Notice tone="indigo">Dự toán không ở trạng thái nháp hoặc bạn không có quyền sửa: chỉ xem trước khối lượng.</Notice>
      )}
    </>
  )
}
