import { notFound } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { Badge, Card, DescList, Notice, PageHeader, Table, Td, Th } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Field, Textarea } from '@/components/form'
import { History } from '@/components/history'
import { formatDate, formatDateTime } from '@/lib/rules/dates'
import { formatVnd } from '@/lib/rules/money'
import { PRICE_TABLE_KIND_LABEL } from '@/lib/labels'
import { approvePriceTable, deletePriceItem, savePriceItems } from '../../actions'

export const metadata = { title: 'Bảng giá' }

export default async function PriceTablePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireUser()
  const t = await prisma.priceTable.findUnique({
    where: { id },
    include: {
      legalBasis: true,
      createdBy: { select: { name: true } },
      approvedBy: { select: { name: true } },
      items: { include: { resource: true }, orderBy: { resource: { code: 'asc' } } },
    },
  })
  if (!t) notFound()
  const locked = t.status === 'DA_DUYET'
  const edit = !locked && can.manageNorms(user)
  return (
    <>
      <PageHeader
        title={t.name}
        back={{ href: '/du-toan/danh-muc?tab=bang-gia', label: 'Bảng giá' }}
        description={`${PRICE_TABLE_KIND_LABEL[t.kind]}${t.region ? ` · ${t.region}` : ''} · áp dụng từ ${formatDate(t.effectiveDate)}`}
        actions={<div className="flex gap-2">{t.isTest && <Badge tone="red">Thử nghiệm</Badge>}{locked ? <Badge tone="green">Đã duyệt</Badge> : <Badge tone="gray">Nháp</Badge>}</div>}
      />
      {t.isTest && <div className="mb-4"><Notice tone="red">Bảng giá thử nghiệm chỉ để kiểm tra phần mềm, không dùng lập dự toán gửi khách hàng hay chủ đầu tư.</Notice></div>}
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card title={`${t.items.length} dòng giá (chưa VAT)`}>
            <Table>
              <thead><tr><Th>Mã</Th><Th>Tên</Th><Th>ĐVT</Th><Th className="text-right">Đơn giá</Th>{edit && <Th />}</tr></thead>
              <tbody>
                {t.items.map((i) => (
                  <tr key={i.id} className="border-t border-line">
                    <Td className="text-sm">{i.resource.code}</Td><Td className="text-sm">{i.resource.name}</Td><Td className="text-sm">{i.resource.unit}</Td><Td className="num text-right">{formatVnd(i.price)}</Td>
                    {edit && <Td><ActionForm action={deletePriceItem.bind(null, i.id)} submitLabel="Xóa" variant="ghost" size="sm" inline /></Td>}
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
          {edit && (
            <Card title="Nhập giá">
              <ActionForm action={savePriceItems.bind(null, id)} submitLabel="Lưu giá" size="sm">
                <Field
                  label={t.kind === 'BAO_GIA' ? 'Mỗi dòng: mã | tên | đơn vị | giá' : 'Mỗi dòng: mã tài nguyên | giá'}
                  hint={t.kind === 'BAO_GIA' ? 'Mã chưa có sẽ được thêm vào tài nguyên loại vật liệu. Giá chưa VAT, làm tròn đến đồng.' : 'Mã phải có ở thẻ Tài nguyên, đúng loại của bảng. Giá chưa VAT, làm tròn đến đồng. Mã đã có trong bảng thì cập nhật giá.'}
                >
                  <Textarea name="rows" rows={8} placeholder={t.kind === 'BAO_GIA' ? 'CX-XOAI | Cây xoài cao 3-3,5 m, ĐK gốc 8-10 cm | cây | 1.250.000' : 'N1307 | 227.549'} />
                </Field>
              </ActionForm>
            </Card>
          )}
        </div>
        <div className="space-y-4">
          <Card title="Thông tin">
            <DescList
              items={[
                ['Văn bản công bố', t.legalBasis ? `${t.legalBasis.code} (xác minh ${t.legalBasis.verify})` : '-'],
                ['Nhà cung cấp', t.supplier ?? '-'],
                ['Số, ngày báo giá', [t.quoteRef, t.quoteDate ? formatDate(t.quoteDate) : null].filter(Boolean).join(', ') || '-'],
                ['Hiệu lực đến', t.validUntil ? formatDate(t.validUntil) : '-'],
                ['Giá đã gồm', t.includes ?? '-'],
                ['Ghi chú', t.note ?? '-'],
                ['Người lập', t.createdBy.name],
                ['Người duyệt', t.approvedBy ? `${t.approvedBy.name}, ${formatDateTime(t.approvedAt)}` : '-'],
              ]}
            />
            {!locked && can.approveEstimate(user) && (
              <div className="mt-3"><ActionForm action={approvePriceTable.bind(null, id)} submitLabel="Duyệt bảng giá" confirm="Bảng giá đã duyệt sẽ bị khóa. Duyệt?" /></div>
            )}
          </Card>
          <Card title="Lịch sử"><History entity="PriceTable" entityId={id} /></Card>
        </div>
      </div>
    </>
  )
}
