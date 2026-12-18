import { notFound } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { Badge, Card, DescList, Notice, PageHeader, Table, Td, Th } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Field, FormGrid, Input, Textarea } from '@/components/form'
import { History } from '@/components/history'
import { formatDateTime } from '@/lib/rules/dates'
import { RESOURCE_KIND_LABEL } from '@/lib/labels'
import { approveNorm, deleteNorm, updateNorm } from '../../actions'

export const metadata = { title: 'Định mức' }

export default async function NormPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireUser()
  const n = await prisma.norm.findUnique({
    where: { id },
    include: {
      normSet: { include: { legalBasis: true } },
      components: { orderBy: { sortOrder: 'asc' }, include: { resource: true } },
      enteredBy: { select: { name: true } },
      approvedBy: { select: { name: true } },
      _count: { select: { lines: true } },
    },
  })
  if (!n) notFound()
  const locked = n.status === 'DA_DUYET'
  const edit = !locked && can.manageNorms(user)
  const fmt = (x: number) => x.toLocaleString('vi-VN', { maximumFractionDigits: 6 })
  return (
    <>
      <PageHeader title={`${n.code} - ${n.name}`} back={{ href: '/du-toan/danh-muc?tab=dinh-muc', label: 'Định mức' }} description={`${n.normSet.name} (căn cứ ${n.normSet.legalBasis.code})`} actions={locked ? <Badge tone="green">Đã duyệt</Badge> : <Badge tone="gray">Nháp</Badge>} />
      {n.normSet.referenceOnly && <div className="mb-4"><Notice>Định mức tham khảo: tỉnh chưa ban hành định mức riêng. Dự toán dùng mã này ghi chú rõ trên bản in.</Notice></div>}
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card title={`Hao phí cho 1 ${n.unit}`}>
            <Table>
              <thead><tr><Th>Loại</Th><Th>Mã</Th><Th>Thành phần hao phí</Th><Th>ĐVT</Th><Th className="text-right">Hao phí</Th></tr></thead>
              <tbody>
                {n.components.map((c) => (
                  <tr key={c.id} className="border-t border-line"><Td className="text-sm">{RESOURCE_KIND_LABEL[c.resource.kind]}</Td><Td className="text-sm">{c.resource.code}</Td><Td className="text-sm">{c.resource.name}</Td><Td className="text-sm">{c.resource.unit}</Td><Td className="num text-right">{fmt(c.quantity)}</Td></tr>
                ))}
              </tbody>
            </Table>
          </Card>
          {edit && (
            <Card title="Sửa định mức">
              <ActionForm action={updateNorm.bind(null, id)} submitLabel="Lưu" size="sm">
                <FormGrid>
                  <Field label="Tên công tác" required className="sm:col-span-2"><Input name="name" defaultValue={n.name} /></Field>
                  <Field label="Đơn vị" required><Input name="unit" defaultValue={n.unit} /></Field>
                  <Field label="Ghi chú"><Input name="note" defaultValue={n.note ?? ''} /></Field>
                  <Field label="Hao phí: mỗi dòng mã | hao phí" required className="sm:col-span-2">
                    <Textarea name="components" rows={8} defaultValue={n.components.map((c) => `${c.resource.code} | ${String(c.quantity).replace('.', ',')}`).join('\n')} />
                  </Field>
                </FormGrid>
              </ActionForm>
            </Card>
          )}
        </div>
        <div className="space-y-4">
          <Card title="Kiểm soát">
            <DescList items={[['Người nhập', n.enteredBy.name], ['Người duyệt', n.approvedBy ? `${n.approvedBy.name}, ${formatDateTime(n.approvedAt)}` : '-'], ['Ghi chú', n.note ?? '-'], ['Dùng trong dự toán', `${n._count.lines} dòng`]]} />
            <div className="mt-3 space-y-2">
              {!locked && can.approveEstimate(user) && <ActionForm action={approveNorm.bind(null, id)} submitLabel="Duyệt (đã đối chiếu phụ lục gốc)" confirm="Xác nhận đã đối chiếu hao phí với phụ lục định mức gốc?" />}
              {edit && n._count.lines === 0 && <ActionForm action={deleteNorm.bind(null, id)} submitLabel="Xóa định mức nháp" variant="ghost" size="sm" confirm="Xóa định mức này?" />}
            </div>
          </Card>
          <Card title="Lịch sử"><History entity="Norm" entityId={id} /></Card>
        </div>
      </div>
    </>
  )
}
