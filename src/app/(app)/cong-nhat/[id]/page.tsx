import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { Badge, ButtonLink, Card, DescList, Notice, PageHeader, Table, Td, Th } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Field, FormGrid, Input, Select } from '@/components/form'
import { formatDate, formatDateTime, toInputDate, todayVN } from '@/lib/rules/dates'
import { formatVnd } from '@/lib/rules/money'
import { CASUAL_KIND_LABEL, PAY_METHOD_LABEL, PAY_METHODS, type CasualKind, type PayMethod } from '@/lib/rules/casual'
import { CASUAL_STATUS, getCasualPolicy, loadCasualPayment, openProjects } from '@/lib/queries/casual'
import { PaymentFields } from '../payment-fields'
import { approveCasualPayment, deleteCasualPayment, markCasualPaid, reopenCasualPayment, updateCasualPayment } from '../actions'

export const metadata = { title: 'Phiếu thanh toán tiền công' }

export default async function CasualPaymentPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser()
  if (!can.viewHr(user)) redirect('/')
  const { id } = await params
  const p = await loadCasualPayment(id)
  if (!p) notFound()
  const status = CASUAL_STATUS[p.status]
  const editable = p.status === 'NHAP' && can.manageHr(user)
  const [workers, projects, policy] = editable
    ? await Promise.all([
        prisma.casualWorker.findMany({ where: { OR: [{ active: true }, { id: p.workerId }] }, orderBy: { fullName: 'asc' }, select: { id: true, fullName: true } }),
        openProjects(),
        getCasualPolicy(),
      ])
    : [[], [], null]
  const project = p.contract ? <Link href={`/hop-dong/${p.contract.id}`} className="text-brand hover:underline">{p.contract.projectCode} - {p.contract.title}</Link> : 'Không gắn công trình'
  const workLine =
    p.kind === 'CONG_NHAT'
      ? `${(p.days ?? 0).toLocaleString('vi-VN')} ngày công x ${formatVnd(p.dayRate)} đồng`
      : `${(p.quantity ?? 0).toLocaleString('vi-VN')} ${p.unit ?? ''} x ${formatVnd(p.unitPrice)} đồng`
  return (
    <>
      <PageHeader
        title={`Phiếu thanh toán ${p.ref}`}
        back={{ href: '/cong-nhat', label: 'Công nhật, khoán' }}
        actions={<ButtonLink href={`/in/cong-nhat/${p.id}`} variant="secondary">In bảng thanh toán</ButtonLink>}
      />
      <Card title={p.worker.fullName} badge={<Badge tone={status?.tone}>{status?.label ?? p.status}</Badge>} className="mb-6">
        <DescList
          items={[
            ['Hình thức', CASUAL_KIND_LABEL[p.kind as CasualKind] ?? p.kind],
            ['Công trình', project],
            ['Công việc', p.description],
            ['Thời gian', `${formatDate(p.fromDate)} - ${formatDate(p.toDate)}`],
            ['Khối lượng', workLine],
            ['Bản cam kết thuế', p.commitment ? `Đã nộp cho năm ${p.toDate.getUTCFullYear()}: không khấu trừ` : 'Chưa nộp'],
            ['Thuộc dự toán', p.contractId ? (p.inBudget ? 'Có' : 'Không (chi ngoài dự toán)') : '-'],
            ['Người lập', `${p.createdBy.name}, ${formatDateTime(p.createdAt)}`],
            ...(p.approvedAt ? ([['Giám đốc duyệt', `${p.approvedBy?.name}, ${formatDateTime(p.approvedAt)}`]] as Array<[string, string]>) : []),
            ...(p.paidAt ? ([['Đã chi', `${formatDate(p.paidAt)}, ${PAY_METHOD_LABEL[p.payMethod as PayMethod] ?? p.payMethod}${p.payNote ? ` (${p.payNote})` : ''}; ${p.paidBy?.name ?? ''}`]] as Array<[string, string]>) : []),
            ...(p.note ? ([['Ghi chú', p.note]] as Array<[string, string]>) : []),
          ]}
        />
        <div className="mt-4">
          <Table>
            <tbody>
              <tr className="border-t border-line"><Td>Tiền công</Td><Td className="num text-right">{formatVnd(p.gross)}</Td></tr>
              {p.kind === 'CONG_NHAT' && (
                <tr className="border-t border-line"><Td>Khoản trả thêm tương đương mức đóng BHXH, BHYT, BHTN ({p.insurancePct.toLocaleString('vi-VN')}%, khoản 3 Điều 168 BLLĐ)</Td><Td className="num text-right">{formatVnd(p.insurance)}</Td></tr>
              )}
              <tr className="border-t border-line"><Td>Thu nhập chịu thuế của lần chi trả</Td><Td className="num text-right">{formatVnd(p.taxable)}</Td></tr>
              <tr className="border-t border-line"><Td>Thuế TNCN khấu trừ{p.taxPct ? ` (${p.taxPct.toLocaleString('vi-VN')}%)` : ''}</Td><Td className="num text-right">{formatVnd(p.pit)}</Td></tr>
              <tr className="border-t border-line font-semibold"><Td>Thực nhận</Td><Td className="num text-right">{formatVnd(p.net)}</Td></tr>
              <tr className="border-t border-line text-sm text-muted"><Td>Chi phí nhân công của Công ty (tiền công + khoản trả thêm)</Td><Td className="num text-right">{formatVnd(p.gross + p.insurance)}</Td></tr>
            </tbody>
          </Table>
        </div>
        {p.warnings.length > 0 && (
          <div className="mt-4 space-y-2">
            {p.warnings.map((w) => <Notice key={w}>{w}</Notice>)}
          </div>
        )}
      </Card>

      <div className="mb-6 flex flex-wrap gap-3">
        {p.status === 'NHAP' && can.approvePayroll(user) && (
          <ActionForm action={approveCasualPayment.bind(null, p.id)} submitLabel="Duyệt phiếu" confirm={`Duyệt phiếu ${p.ref}, thực nhận ${formatVnd(p.net)} đồng?`} />
        )}
        {editable && <ActionForm action={deleteCasualPayment.bind(null, p.id)} submitLabel="Xóa phiếu" variant="danger" confirm={`Xóa phiếu ${p.ref}?`} />}
      </div>

      {p.status === 'DA_DUYET' && can.manageHr(user) && (
        <Card title="Ghi nhận đã chi" className="mb-6">
          <ActionForm action={markCasualPaid.bind(null, p.id)} submitLabel="Ghi nhận đã chi">
            <FormGrid>
              <Field label="Ngày chi" required><Input name="paidAt" type="date" defaultValue={toInputDate(todayVN())} required /></Field>
              <Field label="Hình thức chi" required><Select name="payMethod" defaultValue="CHUYEN_KHOAN" options={PAY_METHODS.map((m) => ({ value: m, label: PAY_METHOD_LABEL[m] }))} /></Field>
              <Field label="Ghi chú chi" hint="Bắt buộc ghi lý do khi trả tiền mặt"><Input name="payNote" /></Field>
            </FormGrid>
          </ActionForm>
        </Card>
      )}
      {p.status === 'DA_DUYET' && can.approvePayroll(user) && (
        <Card title="Mở lại phiếu" className="mb-6">
          <ActionForm action={reopenCasualPayment.bind(null, p.id)} submitLabel="Mở lại phiếu" variant="danger">
            <p className="text-sm text-muted">Xóa khoản chi phí nhân công đã ghi vào công trình; phiếu trở về chờ duyệt để sửa.</p>
            <Field label="Lý do" required><Input name="reason" required /></Field>
          </ActionForm>
        </Card>
      )}
      {editable && policy && (
        <Card title="Sửa phiếu">
          <ActionForm action={updateCasualPayment.bind(null, p.id)} submitLabel="Lưu phiếu" key={p.updatedAt.toISOString()}>
            <PaymentFields workers={workers} projects={projects} policy={policy} p={p} />
          </ActionForm>
        </Card>
      )}
    </>
  )
}
