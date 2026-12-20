import Link from 'next/link'
import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { Badge, Card, EmptyState, Notice, PageHeader, Table, Td, Th } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Checkbox, Field, FormGrid, Input } from '@/components/form'
import { todayVN } from '@/lib/rules/dates'
import { createCasualWorker, updateCasualWorker } from '../actions'

export const metadata = { title: 'Người làm công nhật, khoán' }

/** Danh sách người làm công nhật, khoán việc. Không lưu số căn cước, địa chỉ: hồ sơ giấy do Phòng HCKT giữ. */
export default async function CasualWorkersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser()
  if (!can.viewHr(user)) redirect('/')
  const sp = await searchParams
  const workers = await prisma.casualWorker.findMany({ orderBy: [{ active: 'desc' }, { fullName: 'asc' }], include: { _count: { select: { payments: true } } } })
  const editing = sp.sua ? workers.find((w) => w.id === sp.sua) : undefined
  const edit = can.manageHr(user)
  const year = todayVN().getUTCFullYear()
  const fields = (w?: (typeof workers)[number]) => (
    <>
      <FormGrid>
        <Field label="Họ tên" required><Input name="fullName" defaultValue={w?.fullName ?? ''} required /></Field>
        <Field label="Điện thoại"><Input name="phone" defaultValue={w?.phone ?? ''} /></Field>
        <Field label="Năm đã nộp bản cam kết (không khấu trừ 10%)" hint="Bản cam kết theo mẫu của cơ quan thuế, nộp cho năm chi trả; để trống nếu chưa nộp">
          <Input name="commitmentYear" inputMode="numeric" defaultValue={w?.commitmentYear ?? ''} />
        </Field>
        <Field label="Ghi chú"><Input name="note" defaultValue={w?.note ?? ''} /></Field>
      </FormGrid>
      <div className="flex flex-col gap-2">
        <Checkbox name="hasTaxCode" defaultChecked={w?.hasTaxCode ?? false} label="Đã có mã số thuế cá nhân" />
        {w && <Checkbox name="inactive" defaultChecked={!w.active} label="Ngừng sử dụng" />}
      </div>
    </>
  )
  return (
    <>
      <PageHeader title="Người làm công nhật, khoán" back={{ href: '/cong-nhat', label: 'Công nhật, khoán' }} />
      <div className="mb-4">
        <Notice tone="indigo">
          Phần mềm chỉ lưu họ tên, điện thoại, tình trạng mã số thuế và bản cam kết. Hợp đồng (Mẫu HĐ-NS-01A, HĐ-NS-03), giấy tờ tùy thân, số tài khoản nhận tiền lưu ở hồ sơ Phòng Hành chính - Kế toán.
          Bản cam kết chỉ dùng cho người có mã số thuế, ước tính tổng thu nhập cả năm sau giảm trừ gia cảnh chưa đến mức phải nộp thuế.
        </Notice>
      </div>
      {edit && (
        <Card title={editing ? `Sửa: ${editing.fullName}` : 'Thêm người làm'} className="mb-6">
          {editing ? (
            <ActionForm action={updateCasualWorker.bind(null, editing.id)} submitLabel="Lưu" key={editing.updatedAt.toISOString()}>{fields(editing)}</ActionForm>
          ) : (
            <ActionForm action={createCasualWorker} submitLabel="Thêm người làm">{fields()}</ActionForm>
          )}
        </Card>
      )}
      <Card title={`${workers.length} người`}>
        {workers.length ? (
          <Table>
            <thead><tr><Th>Họ tên</Th><Th>Điện thoại</Th><Th>Mã số thuế</Th><Th>Bản cam kết</Th><Th className="text-right">Số phiếu</Th><Th /></tr></thead>
            <tbody>
              {workers.map((w) => (
                <tr key={w.id} className={w.active ? 'border-t border-line' : 'border-t border-line opacity-60'}>
                  <Td>{w.fullName}{!w.active && <span className="text-xs text-muted"> (ngừng)</span>}</Td>
                  <Td className="text-sm">{w.phone ?? '-'}</Td>
                  <Td className="text-sm">{w.hasTaxCode ? 'Đã có' : <span className="text-amber-700">Chưa có</span>}</Td>
                  <Td className="text-sm">{w.commitmentYear ? <Badge tone={w.commitmentYear === year ? 'green' : 'gray'}>Năm {w.commitmentYear}</Badge> : '-'}</Td>
                  <Td className="num text-right">{w._count.payments}</Td>
                  <Td>{edit && <Link href={`/cong-nhat/nguoi-lam?sua=${w.id}`} className="text-sm text-brand hover:underline">Sửa</Link>}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <EmptyState title="Chưa có người làm" />
        )}
      </Card>
    </>
  )
}
