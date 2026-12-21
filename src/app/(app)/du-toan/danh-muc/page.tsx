import Link from 'next/link'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { Badge, Card, EmptyState, Notice, PageHeader, Table, Td, Th } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Checkbox, Field, FormGrid, Input, Select, Textarea } from '@/components/form'
import { formatDate } from '@/lib/rules/dates'
import { cn } from '@/lib/cn'
import { COST_RATE_KIND_LABEL, PRICE_TABLE_KIND_LABEL, RESOURCE_KIND_LABEL, VERIFY_LABEL } from '@/lib/labels'
import { approveDraftNorms, approveDraftPriceTables, createNorm, createPriceTable, loadSeedCatalog, saveLegalBasis, saveResources, updateCostRate } from './actions'
import { SEED_NORMS, SEED_PLANT_QUOTE, SEED_RESOURCES } from '@/lib/catalog/doc-da-trang-1111'

export const metadata = { title: 'Định mức, bảng giá' }

const TABS = [
  ['van-ban', 'Văn bản căn cứ'],
  ['tai-nguyen', 'Tài nguyên'],
  ['dinh-muc', 'Định mức'],
  ['bang-gia', 'Bảng giá'],
  ['ty-le', 'Tỷ lệ chi phí'],
] as const

const STATUS = (s: string) => (s === 'DA_DUYET' ? <Badge tone="green">Đã duyệt</Badge> : <Badge tone="gray">Nháp</Badge>)

export default async function CatalogPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser()
  const sp = await searchParams
  const tab = TABS.some(([k]) => k === sp.tab) ? (sp.tab as string) : 'van-ban'
  const edit = can.manageNorms(user)
  const approve = can.approveEstimate(user)
  const q = sp.q?.trim()

  return (
    <>
      <PageHeader
        title="Định mức, bảng giá, tỷ lệ chi phí"
        back={{ href: '/du-toan', label: 'Dự toán' }}
        description="Dữ liệu đầu vào của module dự toán. Giám đốc, PGĐ Kỹ thuật - Thi công nhập; Giám đốc duyệt. Chỉ dữ liệu đã duyệt mới dùng được trong dự toán."
      />
      <nav className="mb-4 flex flex-wrap gap-2">
        {TABS.map(([k, label]) => (
          <Link key={k} href={`/du-toan/danh-muc?tab=${k}`} className={cn('rounded-full border px-3 py-1 text-sm', tab === k ? 'border-brand bg-brand text-white' : 'border-line text-ink hover:border-brand')}>
            {label}
          </Link>
        ))}
      </nav>
      {tab === 'van-ban' && <LegalTab edit={edit} />}
      {tab === 'tai-nguyen' && <ResourceTab edit={edit} q={q} />}
      {tab === 'dinh-muc' && <NormTab edit={edit} approve={approve} q={q} />}
      {tab === 'bang-gia' && <PriceTab edit={edit} approve={approve} />}
      {tab === 'ty-le' && <RateTab edit={edit} />}
    </>
  )
}

async function LegalTab({ edit }: { edit: boolean }) {
  const rows = await prisma.legalBasis.findMany({ orderBy: [{ effectiveDate: { sort: 'desc', nulls: 'last' } }, { code: 'asc' }] })
  return (
    <div className="space-y-4">
      <Notice tone="indigo">Mức xác minh: A đã đọc bản ký số trên Cổng thông tin Chính phủ hoặc bản gốc; B theo nguồn thứ cấp; C chưa xác minh. Dự toán dùng bảng giá, định mức theo văn bản mức B, C sẽ có cảnh báo.</Notice>
      <Card title={`${rows.length} văn bản`}>
        <Table>
          <thead><tr><Th>Số hiệu</Th><Th>Trích yếu</Th><Th>Ngày ban hành</Th><Th>Hiệu lực</Th><Th>Xác minh</Th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-line align-top">
                <Td className="font-medium">{r.url ? <a href={r.url} target="_blank" rel="noreferrer" className="text-brand hover:underline">{r.code}</a> : r.code}</Td>
                <Td className="text-sm">{r.title}{r.issuer ? ` (${r.issuer})` : ''}{r.note && <div className="text-xs text-muted">{r.note}</div>}
                  {edit && (
                    <details className="mt-1">
                      <summary className="cursor-pointer text-xs text-brand">Sửa</summary>
                      <ActionForm action={saveLegalBasis.bind(null, r.id)} submitLabel="Lưu" size="sm" className="mt-2 space-y-2">
                        <LegalFields d={r} />
                      </ActionForm>
                    </details>
                  )}
                </Td>
                <Td className="text-sm">{formatDate(r.issuedDate)}</Td>
                <Td className="text-sm">{formatDate(r.effectiveDate)}{r.expiredDate && <div className="text-xs text-muted">hết hiệu lực {formatDate(r.expiredDate)}</div>}</Td>
                <Td><Badge tone={r.verify === 'A' ? 'green' : r.verify === 'B' ? 'amber' : 'red'}>{VERIFY_LABEL[r.verify]}</Badge></Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
      {edit && (
        <Card title="Thêm văn bản">
          <ActionForm action={saveLegalBasis.bind(null, null)} submitLabel="Thêm văn bản" size="sm">
            <LegalFields />
          </ActionForm>
        </Card>
      )}
    </div>
  )
}

function LegalFields({ d }: { d?: { code: string; title: string; issuer: string | null; issuedDate: Date | null; effectiveDate: Date | null; expiredDate: Date | null; url: string | null; verify: string; note: string | null } }) {
  const iso = (x: Date | null | undefined) => (x ? x.toISOString().slice(0, 10) : '')
  return (
    <FormGrid>
      <Field label="Số hiệu" required><Input name="code" defaultValue={d?.code ?? ''} /></Field>
      <Field label="Cơ quan ban hành"><Input name="issuer" defaultValue={d?.issuer ?? ''} /></Field>
      <Field label="Trích yếu" required className="sm:col-span-2"><Input name="title" defaultValue={d?.title ?? ''} /></Field>
      <Field label="Ngày ban hành"><Input type="date" name="issuedDate" defaultValue={iso(d?.issuedDate)} /></Field>
      <Field label="Ngày hiệu lực"><Input type="date" name="effectiveDate" defaultValue={iso(d?.effectiveDate)} /></Field>
      <Field label="Ngày hết hiệu lực"><Input type="date" name="expiredDate" defaultValue={iso(d?.expiredDate)} /></Field>
      <Field label="Mức xác minh" required><Select name="verify" defaultValue={d?.verify ?? 'C'} options={Object.entries(VERIFY_LABEL).map(([value, label]) => ({ value, label }))} /></Field>
      <Field label="Đường dẫn bản gốc" className="sm:col-span-2"><Input name="url" defaultValue={d?.url ?? ''} /></Field>
      <Field label="Ghi chú" className="sm:col-span-2"><Input name="note" defaultValue={d?.note ?? ''} /></Field>
    </FormGrid>
  )
}

async function ResourceTab({ edit, q }: { edit: boolean; q?: string }) {
  const rows = await prisma.costResource.findMany({
    where: q ? { OR: [{ code: { contains: q, mode: 'insensitive' } }, { name: { contains: q, mode: 'insensitive' } }] } : {},
    orderBy: [{ kind: 'asc' }, { code: 'asc' }],
    take: 500,
  })
  return (
    <div className="space-y-4">
      {edit && (
        <Card title="Nhập tài nguyên">
          <ActionForm action={saveResources} submitLabel="Lưu tài nguyên" size="sm">
            <Field label="Mỗi dòng: mã | tên | đơn vị | loại (VL, NC, MAY)" hint='Dán từ Excel (cột cách nhau bằng tab) hoặc gõ dấu |. Vật liệu khác, máy khác ghi đơn vị "%". Mã đã có thì cập nhật tên, đơn vị.'>
              <Textarea name="rows" rows={6} placeholder={'N1307 | Nhân công bậc 3,0/7 - Nhóm 1 | công | NC\nZ999 | Vật liệu khác | % | VL'} />
            </Field>
          </ActionForm>
        </Card>
      )}
      <form className="flex gap-2" action="/du-toan/danh-muc">
        <input type="hidden" name="tab" value="tai-nguyen" />
        <Input name="q" defaultValue={q ?? ''} placeholder="Tìm mã, tên tài nguyên" className="max-w-sm" aria-label="Tìm tài nguyên" />
      </form>
      <Card title={`${rows.length} tài nguyên`}>
        {rows.length ? (
          <Table>
            <thead><tr><Th>Mã</Th><Th>Tên</Th><Th>ĐVT</Th><Th>Loại</Th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-line"><Td className="text-sm">{r.code}</Td><Td className="text-sm">{r.name}</Td><Td className="text-sm">{r.unit}</Td><Td className="text-sm">{RESOURCE_KIND_LABEL[r.kind]}</Td></tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <EmptyState title="Chưa có tài nguyên">Nhập theo bảng giá công bố của Sở Xây dựng và phụ lục định mức.</EmptyState>
        )}
      </Card>
    </div>
  )
}

async function NormTab({ edit, approve, q }: { edit: boolean; approve: boolean; q?: string }) {
  const [sets, norms] = await Promise.all([
    prisma.normSet.findMany({ orderBy: { code: 'asc' }, include: { legalBasis: { select: { code: true } } } }),
    prisma.norm.findMany({
      where: q ? { OR: [{ code: { contains: q, mode: 'insensitive' } }, { name: { contains: q, mode: 'insensitive' } }] } : {},
      orderBy: [{ normSet: { code: 'asc' } }, { code: 'asc' }],
      take: 500,
      include: { normSet: { select: { code: true, referenceOnly: true } }, _count: { select: { components: true } } },
    }),
  ])
  const drafts = approve ? await prisma.norm.count({ where: { status: 'NHAP', components: { some: {} } } }) : 0
  return (
    <div className="space-y-4">
      <Notice>
        Hao phí phải khớp phụ lục định mức gốc (TT 38/2026/TT-BXD, QĐ 38/QĐ-BXD). Danh mục nạp sẵn từ file 11.11 là số đơn vị tư vấn đã dùng, nạp ở trạng thái nháp: Giám đốc đối chiếu bản gốc rồi duyệt; định mức đã duyệt bị khóa.
      </Notice>
      {edit && <SeedCard />}
      {approve && (
        <Notice tone={drafts ? 'amber' : 'green'}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{drafts ? `${drafts} mã định mức nháp đang chờ duyệt. Dự toán chỉ dùng được mã đã duyệt.` : 'Không còn mã định mức nháp chờ duyệt.'}</span>
            <ActionForm action={approveDraftNorms} submitLabel="Duyệt tất cả mã nháp" size="sm" variant="secondary" inline confirm={`Duyệt ${drafts} mã định mức nháp? Chỉ duyệt khi đã đối chiếu hao phí với phụ lục gốc. Định mức đã duyệt bị khóa.`} />
          </div>
        </Notice>
      )}
      <Card title="Bộ định mức">
        <ul className="space-y-1 text-sm">
          {sets.map((s) => (
            <li key={s.id}><b>{s.code}</b>: {s.name} (căn cứ {s.legalBasis.code}){s.referenceOnly && <Badge tone="orange" className="ml-2">Tham khảo</Badge>}</li>
          ))}
        </ul>
      </Card>
      <form className="flex gap-2" action="/du-toan/danh-muc">
        <input type="hidden" name="tab" value="dinh-muc" />
        <Input name="q" defaultValue={q ?? ''} placeholder="Tìm mã hiệu, tên công tác" className="max-w-sm" aria-label="Tìm định mức" />
      </form>
      <Card title={`${norms.length} mã định mức`}>
        {norms.length ? (
          <Table>
            <thead><tr><Th>Mã hiệu</Th><Th>Tên công tác</Th><Th>ĐVT</Th><Th>Bộ</Th><Th className="text-right">Số hao phí</Th><Th>Trạng thái</Th></tr></thead>
            <tbody>
              {norms.map((n) => (
                <tr key={n.id} className="border-t border-line">
                  <Td><Link href={`/du-toan/danh-muc/dinh-muc/${n.id}`} className="font-semibold text-brand hover:underline">{n.code}</Link></Td>
                  <Td className="text-sm">{n.name}</Td><Td className="text-sm">{n.unit}</Td><Td className="text-sm">{n.normSet.code}</Td>
                  <Td className="num text-right">{n._count.components}</Td><Td>{STATUS(n.status)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <EmptyState title="Chưa có mã định mức">Thêm mã định mức ở form bên dưới.</EmptyState>
        )}
      </Card>
      {edit && (
        <Card title="Thêm mã định mức">
          <ActionForm action={createNorm} submitLabel="Lưu định mức" size="sm">
            <FormGrid>
              <Field label="Bộ định mức" required><Select name="normSetId" placeholder="Chọn" options={sets.map((s) => ({ value: s.id, label: `${s.code} - ${s.name}` }))} /></Field>
              <Field label="Mã hiệu" required><Input name="code" placeholder="AB.25123" /></Field>
              <Field label="Tên công tác" required className="sm:col-span-2"><Input name="name" /></Field>
              <Field label="Đơn vị định mức" required><Input name="unit" placeholder="100m3" /></Field>
              <Field label="Ghi chú (trang, chương phụ lục)"><Input name="note" /></Field>
              <Field label="Hao phí: mỗi dòng mã tài nguyên | hao phí" required className="sm:col-span-2" hint='Mã phải có ở thẻ Tài nguyên. Dấu phẩy thập phân được chấp nhận. Thành phần "%" ghi tỷ lệ, ví dụ Z999 | 1.'>
                <Textarea name="components" rows={6} placeholder={'N1307 | 0,41\nM0101 | 0,123\nM999 | 2'} />
              </Field>
            </FormGrid>
          </ActionForm>
        </Card>
      )}
    </div>
  )
}

async function PriceTab({ edit, approve }: { edit: boolean; approve: boolean }) {
  const [tables, bases] = await Promise.all([
    prisma.priceTable.findMany({ orderBy: [{ kind: 'asc' }, { effectiveDate: 'desc' }], include: { legalBasis: { select: { code: true } }, _count: { select: { items: true } } } }),
    prisma.legalBasis.findMany({ orderBy: { code: 'asc' }, select: { id: true, code: true, title: true } }),
  ])
  const drafts = approve ? tables.filter((t) => t.status === 'NHAP' && t._count.items > 0).length : 0
  return (
    <div className="space-y-4">
      {approve && (
        <Notice tone={drafts ? 'amber' : 'green'}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{drafts ? `${drafts} bảng giá nháp đang chờ duyệt. Dự toán chỉ dùng được bảng đã duyệt.` : 'Không còn bảng giá nháp chờ duyệt.'}</span>
            <ActionForm action={approveDraftPriceTables} submitLabel="Duyệt tất cả bảng nháp" size="sm" variant="secondary" inline confirm={`Duyệt ${drafts} bảng giá nháp? Bảng đã duyệt bị khóa; giá thay đổi thì lập bảng mới.`} />
          </div>
        </Notice>
      )}
      <Notice tone="indigo">
        Giá lưu chưa VAT. Bảng đã duyệt bị khóa; khi Sở Xây dựng công bố giá tháng mới hoặc nhà cung cấp báo giá lại thì lập bảng mới. Bảng thử nghiệm (ví dụ số liệu file 11.11 Dốc Đá Trắng) chỉ để kiểm tra phần mềm; dự toán dùng bảng này in dòng cảnh báo.
      </Notice>
      <Card title={`${tables.length} bảng giá`}>
        {tables.length ? (
          <Table>
            <thead><tr><Th>Tên bảng</Th><Th>Loại</Th><Th>Căn cứ / nhà cung cấp</Th><Th>Áp dụng</Th><Th className="text-right">Số dòng</Th><Th>Trạng thái</Th></tr></thead>
            <tbody>
              {tables.map((t) => (
                <tr key={t.id} className="border-t border-line align-top">
                  <Td><Link href={`/du-toan/danh-muc/bang-gia/${t.id}`} className="font-semibold text-brand hover:underline">{t.name}</Link>{t.isTest && <Badge tone="red" className="ml-2">Thử nghiệm</Badge>}</Td>
                  <Td className="text-sm">{PRICE_TABLE_KIND_LABEL[t.kind]}{t.region ? ` · ${t.region}` : ''}</Td>
                  <Td className="text-sm">{t.legalBasis?.code ?? t.supplier ?? '-'}</Td>
                  <Td className="text-sm">{formatDate(t.effectiveDate)}{t.validUntil && <div className="text-xs text-muted">đến {formatDate(t.validUntil)}</div>}</Td>
                  <Td className="num text-right">{t._count.items}</Td>
                  <Td>{STATUS(t.status)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <EmptyState title="Chưa có bảng giá">Lập bảng giá ở form bên dưới.</EmptyState>
        )}
      </Card>
      {edit && (
        <Card title="Lập bảng giá">
          <ActionForm action={createPriceTable} submitLabel="Lập bảng giá" size="sm">
            <FormGrid>
              <Field label="Tên bảng" required className="sm:col-span-2"><Input name="name" placeholder="Giá vật liệu Khánh Hòa tháng 10/2026" /></Field>
              <Field label="Loại" required><Select name="kind" placeholder="Chọn" options={Object.entries(PRICE_TABLE_KIND_LABEL).map(([value, label]) => ({ value, label }))} /></Field>
              <Field label="Khu vực" hint="Nhân công, ca máy: KV2, KV3, KV4"><Input name="region" /></Field>
              <Field label="Văn bản công bố" hint="Bắt buộc với nhân công, ca máy, vật liệu"><Select name="legalBasisId" placeholder="Không có" options={bases.map((b) => ({ value: b.id, label: `${b.code} - ${b.title}` }))} /></Field>
              <Field label="Ngày áp dụng" required><Input type="date" name="effectiveDate" /></Field>
              <Field label="Nhà cung cấp" hint="Bắt buộc với báo giá"><Input name="supplier" /></Field>
              <Field label="Số báo giá"><Input name="quoteRef" /></Field>
              <Field label="Ngày báo giá"><Input type="date" name="quoteDate" /></Field>
              <Field label="Hiệu lực đến"><Input type="date" name="validUntil" /></Field>
              <Field label="Giá đã gồm" className="sm:col-span-2" hint="Vận chuyển, trồng, chăm sóc, bảo hành..."><Input name="includes" /></Field>
              <Field label="Ghi chú" className="sm:col-span-2"><Input name="note" /></Field>
              <Checkbox name="isTest" label="Bảng giá thử nghiệm (chỉ để kiểm tra phần mềm)" />
            </FormGrid>
          </ActionForm>
        </Card>
      )}
    </div>
  )
}

/** Nạp sẵn danh mục từ file 11.11 Dốc Đá Trắng: người dùng không cần nhớ mã định mức */
async function SeedCard() {
  const codes = SEED_NORMS.map((n) => n.code)
  const have = await prisma.norm.count({ where: { code: { in: codes } } })
  return (
    <Card title="Nạp sẵn danh mục mẫu (không cần nhớ mã)">
      <p className="text-sm">
        Nạp một lần {SEED_NORMS.length} mã định mức kèm hao phí (đào hố, phá đá, xúc và vận chuyển đất đá, bê tông, ván khuôn, cốt thép, gia công lắp dựng khung giàn, sơn), {SEED_RESOURCES.length} tài nguyên, bảng giá nhân công, ca máy, vật liệu và báo giá {SEED_PLANT_QUOTE.items.length} loại cây, cỏ, cọc chống từ hồ sơ dự toán KCN Dốc Đá Trắng (file 11.11).
        Sau khi nạp, ô chọn mã ở màn hình Dự toán hạng mục và Mẫu cấu kiện hiện sẵn tên công tác; dán bảng khối lượng chỉ cần đúng mã như file tư vấn.
      </p>
      <p className="mt-2 text-xs text-muted">
        Tất cả ở trạng thái nháp, chưa dùng được cho đến khi Giám đốc duyệt. Hao phí, giá là số đơn vị tư vấn đã dùng, chưa đối chiếu phụ lục gốc TT 38/2026 và công bố giá của Sở Xây dựng; giá vật liệu đã gồm cước đến hiện trường Dốc Đá Trắng.
        Phần đã có thì bỏ qua, không ghi đè. {have ? `Đã có ${have}/${codes.length} mã trong danh mục.` : ''}
      </p>
      <ActionForm action={loadSeedCatalog} submitLabel="Nạp danh mục mẫu" size="sm" className="mt-3">
        <Field label="Ngày áp dụng của giá trong file 11.11" required hint="File không ghi ngày; mặc định ngày 11/11/2026 suy theo tên file, sửa nếu biết ngày đúng">
          <Input type="date" name="effectiveDate" defaultValue="2026-11-11" className="max-w-48" />
        </Field>
      </ActionForm>
    </Card>
  )
}

async function RateTab({ edit }: { edit: boolean }) {
  const rows = await prisma.costRate.findMany({ orderBy: [{ kind: 'asc' }, { category: 'asc' }, { sortOrder: 'asc' }], include: { legalBasis: { select: { code: true } } } })
  const groups = Object.keys(COST_RATE_KIND_LABEL).map((k) => ({ k, rows: rows.filter((r) => r.kind === k) }))
  return (
    <div className="space-y-4">
      <Notice tone="indigo">Tỷ lệ theo Phụ lục III Thông tư 36/2026/TT-BXD (đã đối chiếu bản ký số). Ngưỡng tính theo tỷ đồng: Bảng 3.3, 3.7 theo chi phí xây dựng trước thuế; Bảng 3.4 theo chi phí nhân công. Sửa tỷ lệ chỉ khi Bộ Xây dựng sửa đổi; mọi lần sửa ghi lịch sử.</Notice>
      {groups.map((g) => {
        const cats = [...new Set(g.rows.map((r) => r.category))]
        return (
          <Card key={g.k} title={COST_RATE_KIND_LABEL[g.k]}>
            <Table>
              <thead><tr><Th>Loại công trình</Th>{(g.rows.filter((r) => r.category === cats[0])).map((r) => <Th key={r.id} className="text-right">{r.upToBillion === null ? (g.rows.filter((x) => x.category === cats[0]).length > 1 ? 'Trên' : 'Tỷ lệ') : `≤ ${r.upToBillion}`}</Th>)}</tr></thead>
              <tbody>
                {cats.map((c) => (
                  <tr key={c} className="border-t border-line">
                    <Td className="text-sm">{c}</Td>
                    {g.rows.filter((r) => r.category === c).map((r) => (
                      <Td key={r.id} className="num text-right">
                        {edit ? (
                          <details>
                            <summary className="cursor-pointer">{r.rate.toLocaleString('vi-VN')}%</summary>
                            <ActionForm action={updateCostRate.bind(null, r.id)} submitLabel="Lưu" size="sm" inline>
                              <Input name="rate" defaultValue={String(r.rate).replace('.', ',')} inputMode="decimal" className="w-20" aria-label="Tỷ lệ" />
                            </ActionForm>
                          </details>
                        ) : (
                          `${r.rate.toLocaleString('vi-VN')}%`
                        )}
                      </Td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        )
      })}
    </div>
  )
}
