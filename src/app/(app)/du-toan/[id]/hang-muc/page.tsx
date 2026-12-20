import Link from 'next/link'
import { prisma } from '@/lib/db'
import { estimateView } from '@/lib/queries/estimate-view'
import { Card, Notice } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Field, Input, Select, Textarea } from '@/components/form'
import { ScreenTitle } from '@/components/estimate-screen'
import { EstimateLinesTable } from '@/components/estimate-lines'
import { formatVnd } from '@/lib/rules/money'
import { addItem, addNormLine, addQuoteLine, deleteItem, importLines, updateItem } from '../../actions'

export const metadata = { title: 'Dự toán hạng mục' }

/** 1. Dự toán hạng mục: chọn hạng mục, bảng công tác (mã, diễn giải KL, KL, đơn giá VL-NC-M, căn cứ giá), thêm dòng */
export default async function EstimateItemPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ hm?: string }> }) {
  const { id } = await params
  const { hm } = await searchParams
  const { e, lines, items, materials, canEdit, warnings } = await estimateView(id)
  const realItems = e.items
  const selected = hm === 'tat-ca' ? 'tat-ca' : hm === 'chung' ? 'chung' : (realItems.find((i) => i.id === hm)?.id ?? realItems[0]?.id ?? 'tat-ca')
  const current = selected === 'tat-ca' ? null : items.find((g) => (selected === 'chung' ? g.id === null : g.id === selected)) ?? null
  const shown = selected === 'tat-ca' ? lines : current?.lines ?? []
  const currentItem = realItems.find((i) => i.id === selected) ?? null
  const shownTotal = shown.reduce((s, l) => s + l.amountVl + l.amountNc + l.amountM, 0)
  const [norms, quoteItems] = canEdit
    ? await Promise.all([
        prisma.norm.findMany({ where: { status: 'DA_DUYET' }, orderBy: [{ normSet: { code: 'asc' } }, { code: 'asc' }], select: { id: true, code: true, name: true, unit: true, normSet: { select: { code: true } } } }),
        prisma.priceItem.findMany({
          where: { priceTable: { kind: 'BAO_GIA', status: 'DA_DUYET' } },
          orderBy: [{ priceTable: { effectiveDate: 'desc' } }, { resource: { name: 'asc' } }],
          select: { id: true, price: true, resource: { select: { code: true, name: true, unit: true } }, priceTable: { select: { supplier: true, quoteDate: true, validUntil: true, isTest: true } } },
        }),
      ])
    : [[], []]
  const vlMaterials = materials.filter((m) => m.kind === 'VL')
  const itemOptions = realItems.map((i) => ({ value: i.id, label: i.name }))
  // Form thêm dòng: hạng mục đang mở được chọn sẵn; xem "Tất cả" thì chọn trong danh sách
  const itemField = (
    <Field label="Hạng mục" hint={realItems.length ? undefined : 'Chưa chia hạng mục: dòng thuộc toàn công trình'}>
      <Select name="itemId" defaultValue={currentItem?.id ?? ''} placeholder="Phần chung" options={itemOptions} />
    </Field>
  )
  const tab = (key: string, label: string, count: number) => (
    <Link
      key={key}
      href={`/du-toan/${id}/hang-muc?hm=${key}`}
      aria-current={selected === key ? 'page' : undefined}
      className={`rounded-lg border px-3 py-2 text-sm ${selected === key ? 'border-brand bg-brand font-semibold text-white' : 'border-line bg-white text-ink hover:border-brand'}`}
    >
      {label} <span className={selected === key ? 'text-white/80' : 'text-muted'}>({count})</span>
    </Link>
  )

  return (
    <>
      <ScreenTitle no="1" title="Dự toán hạng mục" description="Chọn hạng mục để xem, thêm công tác. Mỗi dòng có mã hiệu, diễn giải khối lượng, đơn giá vật liệu, nhân công, máy và căn cứ giá." />

      <div className="flex flex-wrap gap-2">
        {items.filter((g) => g.id).map((g) => tab(g.id!, g.name, g.lines.length))}
        {items.some((g) => g.id === null && g.lines.length) && realItems.length > 0 && tab('chung', 'Phần chung', items.find((g) => g.id === null)!.lines.length)}
        {tab('tat-ca', 'Tất cả', lines.length)}
      </div>

      {warnings.length > 0 && (
        <Notice tone="amber">
          <ul className="list-disc space-y-1 pl-5">{warnings.map((w) => <li key={w}>{w}</li>)}</ul>
        </Notice>
      )}

      <Card
        title={`${selected === 'tat-ca' ? 'Tất cả hạng mục' : current?.name ?? 'Hạng mục'}: công tác (${shown.length})`}
        actions={<span className="num text-sm font-semibold">Trực tiếp {formatVnd(shownTotal)} đ</span>}
      >
        <EstimateLinesTable lines={shown} canEdit={canEdit} items={realItems} materials={vlMaterials} />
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
                  <Field label="Nhóm công việc"><Input name="section" /></Field>
                </div>
                {itemField}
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
                  <Field label="Nhóm công việc"><Input name="section" /></Field>
                </div>
                {itemField}
                <Field label="Diễn giải khối lượng"><Input name="quantityNote" /></Field>
              </ActionForm>
            ) : (
              <p className="text-sm text-muted">Chưa có báo giá nhà cung cấp đã duyệt. Nhập tại <Link className="text-brand underline" href="/du-toan/danh-muc?tab=bang-gia">Định mức, bảng giá</Link> (loại bảng: báo giá nhà cung cấp), Giám đốc duyệt rồi chọn tại đây.</p>
            )}
          </Card>
          <div className="lg:col-span-2">
            <Card title="Nhập khối lượng từ Excel">
              <ActionForm action={importLines.bind(null, id)} submitLabel="Nhập khối lượng" size="sm">
                <p className="text-sm text-muted">
                  Tệp cần một dòng tiêu đề có cột <b>Mã hiệu</b> và <b>Khối lượng</b>; có thể thêm cột Hạng mục (lấy làm nhóm công việc), Nội dung, Đơn vị, Diễn giải. Dòng không mã (tên nhóm) được lấy làm nhóm công việc.
                  Mã ghép với định mức đã duyệt hoặc mã tài nguyên trong báo giá đã duyệt còn hiệu lực; dòng mã &quot;BG&quot; tìm theo đúng tên hạng mục báo giá.
                  Có cột Đơn vị thì phải trùng đơn vị định mức. Có một dòng lỗi thì không nhập dòng nào. <a className="text-brand underline" href="/du-toan/mau-nhap-khoi-luong">Tải tệp mẫu</a>
                </p>
                <div className="grid gap-2 md:grid-cols-3">
                  {itemField}
                  <Field label="Tệp Excel (.xlsx, tối đa 4 MB, đọc trang tính đầu tiên)"><Input type="file" name="file" accept=".xlsx" /></Field>
                  <Field label="Hoặc dán bảng từ Excel (gồm dòng tiêu đề)"><Textarea name="rows" rows={3} /></Field>
                </div>
              </ActionForm>
            </Card>
          </div>
          <Card title="Thêm hạng mục">
            <ActionForm action={addItem.bind(null, id)} submitLabel="Thêm hạng mục" size="sm">
              <Field label="Tên hạng mục" required hint="Ví dụ: Tuyến N1 (gồm đảo vòng xoay), Tuyến D2"><Input name="name" /></Field>
              <Field label="Ghi chú"><Input name="note" /></Field>
            </ActionForm>
          </Card>
          {currentItem && (
            <Card title={`Sửa hạng mục: ${currentItem.name}`}>
              <ActionForm action={updateItem.bind(null, currentItem.id)} submitLabel="Lưu hạng mục" size="sm">
                <div className="grid grid-cols-3 gap-2">
                  <Field label="Tên hạng mục" required className="col-span-2"><Input name="name" defaultValue={currentItem.name} /></Field>
                  <Field label="Thứ tự"><Input name="sortOrder" defaultValue={String(currentItem.sortOrder)} inputMode="numeric" /></Field>
                </div>
                <Field label="Ghi chú"><Input name="note" defaultValue={currentItem.note ?? ''} /></Field>
              </ActionForm>
              <div className="mt-2">
                <ActionForm action={deleteItem.bind(null, currentItem.id)} submitLabel="Xóa hạng mục" variant="ghost" size="sm" confirm="Xóa hạng mục? Các dòng của hạng mục chuyển về phần chung, không bị xóa." inline />
              </div>
            </Card>
          )}
        </div>
      )}
    </>
  )
}
