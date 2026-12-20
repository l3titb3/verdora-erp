import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { Badge, Card, EmptyState, Notice, PageHeader, Table, Td, Th } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Field, FormGrid, Input, Select, Textarea } from '@/components/form'
import { formatDate, todayVN } from '@/lib/rules/dates'
import {
  annualLeaveEntitlement,
  LEAVE_KIND_LABEL,
  LEAVE_KINDS,
  parseMonth,
  PERSONAL_REASON_LABEL,
  PERSONAL_REASONS,
  REQUEST_STATUS_LABEL,
  type LeaveKind,
  type PersonalReason,
  type RequestStatus,
} from '@/lib/rules/attendance'
import { holidaySet, yearRange } from '@/lib/queries/attendance'
import { cancelLeave, createLeave, decideLeave } from '../actions'
import { TimeTabs } from '../tabs'

export const metadata = { title: 'Nghỉ phép' }

const STATUS_TONE = { CHO_DUYET: 'amber', DA_DUYET: 'green', TU_CHOI: 'red', HUY: 'gray' } as const

/** Đơn xin nghỉ phép, nghỉ việc riêng (Mẫu BM-NS-08) và số ngày phép năm (Điều 113, 114 BLLĐ; Nội quy Điều 6) */
export default async function LeavePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser()
  if (!can.viewHr(user)) redirect('/')
  const sp = await searchParams
  const today = todayVN()
  const p = parseMonth(sp.thang) ?? { year: today.getUTCFullYear(), month: today.getUTCMonth() + 1 }
  const yr = yearRange(p.year)
  const [holidays, employees, requests, pending] = await Promise.all([
    holidaySet([p.year]),
    prisma.employee.findMany({ where: { startDate: { lt: yr.lt }, OR: [{ leftDate: null }, { leftDate: { gte: yr.gte } }] }, orderBy: { code: 'asc' } }),
    prisma.leaveRequest.findMany({
      where: { fromDate: yr },
      orderBy: [{ status: 'asc' }, { fromDate: 'desc' }],
      include: { employee: true, decidedBy: { select: { name: true } } },
    }),
    prisma.leaveRequest.findMany({ where: { status: 'CHO_DUYET' }, orderBy: { fromDate: 'asc' }, include: { employee: true } }),
  ])
  const balance = employees.map((e) => {
    const mine = requests.filter((l) => l.employeeId === e.id && l.kind === 'PHEP_NAM')
    const entitled = annualLeaveEntitlement(p.year, e.startDate, e.leftDate, holidays)
    const used = mine.filter((l) => l.status === 'DA_DUYET').reduce((s, l) => s + l.days, 0)
    const pending = mine.filter((l) => l.status === 'CHO_DUYET').reduce((s, l) => s + l.days, 0)
    return { e, entitled, used, pending, remaining: entitled - used - pending }
  })
  const approver = can.approveTime(user)
  return (
    <>
      <PageHeader title="Nghỉ phép, nghỉ việc riêng" description="Phòng Hành chính - Kế toán ghi đơn theo Mẫu BM-NS-08; Giám đốc duyệt. Đơn được duyệt tự ghi ký hiệu nghỉ vào bảng chấm công." />
      <TimeTabs active="/cham-cong/nghi-phep" year={p.year} month={p.month} />
      <div className="mb-4">
        <Notice tone="indigo">
          Phép năm 12 ngày làm việc khi làm đủ 12 tháng; chưa đủ 12 tháng tính theo tỷ lệ số tháng làm việc; đủ 05 năm làm việc được thêm 01 ngày (Điều 113, 114 BLLĐ; Nghị định 145/2020 Điều 66).
          Đăng ký trước ít nhất 03 ngày làm việc; nghỉ từ 03 ngày trở lên đăng ký trước 07 ngày (Nội quy Điều 6.3). Việc riêng có lương: kết hôn 03 ngày, con kết hôn 01 ngày, tang 03 ngày (Điều 115 BLLĐ).
        </Notice>
      </div>
      {approver && pending.length > 0 && (
        <Card title={`Chờ Giám đốc duyệt (${pending.length})`} className="mb-6">
          <div className="space-y-4">
            {pending.map((l) => (
              <div key={l.id} className="rounded-xl border border-line p-3">
                <div className="text-sm">
                  <span className="font-semibold">{l.employee.fullName}</span> · {LEAVE_KIND_LABEL[l.kind as LeaveKind]}
                  {l.reason ? ` (${PERSONAL_REASON_LABEL[l.reason as PersonalReason]})` : ''}: {formatDate(l.fromDate)} - {formatDate(l.toDate)}, {l.days} ngày
                  {l.note && <div className="text-xs text-muted">{l.note}</div>}
                  {l.noticeWarning && <div className="text-xs text-amber-700">{l.noticeWarning}</div>}
                </div>
                <div className="mt-2 flex flex-wrap gap-4">
                  <ActionForm action={decideLeave.bind(null, l.id, true)} submitLabel="Duyệt" size="sm" inline />
                  <ActionForm action={decideLeave.bind(null, l.id, false)} submitLabel="Không duyệt" size="sm" variant="danger" inline>
                    <Input name="decisionNote" placeholder="Lý do không duyệt" className="w-64" />
                  </ActionForm>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
      {can.manageHr(user) && (
        <Card title="Ghi đơn nghỉ" className="mb-6">
          <ActionForm action={createLeave} submitLabel="Ghi đơn">
            <FormGrid>
              <Field label="Nhân viên" required>
                <Select name="employeeId" required defaultValue="" placeholder="Chọn" options={employees.map((e) => ({ value: e.id, label: `${e.code} - ${e.fullName}` }))} />
              </Field>
              <Field label="Loại nghỉ" required>
                <Select name="kind" required defaultValue="" placeholder="Chọn" options={LEAVE_KINDS.map((k) => ({ value: k, label: LEAVE_KIND_LABEL[k] }))} />
              </Field>
              <Field label="Từ ngày" required><Input name="fromDate" type="date" required /></Field>
              <Field label="Đến ngày" hint="Để trống nếu nghỉ 01 ngày. Nghỉ nửa ngày chấm N trên bảng công, không cần đơn."><Input name="toDate" type="date" /></Field>
              <Field label="Lý do nghỉ việc riêng có lương" hint="Chỉ với loại Việc riêng có lương">
                <Select name="reason" defaultValue="" placeholder="Không áp dụng" options={PERSONAL_REASONS.map((r) => ({ value: r, label: PERSONAL_REASON_LABEL[r] }))} />
              </Field>
              <Field label="Lý do, người nhận bàn giao"><Textarea name="note" rows={2} /></Field>
            </FormGrid>
          </ActionForm>
        </Card>
      )}
      <Card title={`Phép năm ${p.year}`} className="mb-6">
        {balance.length ? (
          <Table>
            <thead>
              <tr><Th>Nhân viên</Th><Th className="text-right">Được nghỉ</Th><Th className="text-right">Đã nghỉ</Th><Th className="text-right">Chờ duyệt</Th><Th className="text-right">Còn lại</Th></tr>
            </thead>
            <tbody>
              {balance.map((b) => (
                <tr key={b.e.id} className="border-t border-line">
                  <Td>{b.e.fullName}<div className="text-xs text-muted">{b.e.code} · vào làm {formatDate(b.e.startDate)}</div></Td>
                  <Td className="num text-right">{b.entitled}</Td>
                  <Td className="num text-right">{b.used}</Td>
                  <Td className="num text-right">{b.pending}</Td>
                  <Td className="num text-right font-semibold">{b.remaining}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <EmptyState title="Chưa có nhân viên" />
        )}
      </Card>
      <Card title={`Đơn nghỉ năm ${p.year} (${requests.length})`}>
        {requests.length ? (
          <Table>
            <thead>
              <tr><Th>Nhân viên</Th><Th>Loại</Th><Th>Thời gian</Th><Th className="text-right">Ngày</Th><Th>Trạng thái</Th><Th></Th></tr>
            </thead>
            <tbody>
              {requests.map((l) => (
                <tr key={l.id} className="border-t border-line align-top">
                  <Td>{l.employee.fullName}<div className="text-xs text-muted">{l.employee.code}</div></Td>
                  <Td className="text-sm">
                    {LEAVE_KIND_LABEL[l.kind as LeaveKind]}
                    {l.reason && <div className="text-xs text-muted">{PERSONAL_REASON_LABEL[l.reason as PersonalReason]}</div>}
                  </Td>
                  <Td className="text-sm">{formatDate(l.fromDate)} - {formatDate(l.toDate)}</Td>
                  <Td className="num text-right">{l.days}</Td>
                  <Td>
                    <Badge tone={STATUS_TONE[l.status as RequestStatus]}>{REQUEST_STATUS_LABEL[l.status as RequestStatus]}</Badge>
                    {l.decidedBy && <div className="text-xs text-muted">{l.decidedBy.name}{l.decisionNote ? `: ${l.decisionNote}` : ''}</div>}
                  </Td>
                  <Td>
                    {((l.status === 'CHO_DUYET' && can.manageHr(user)) || (l.status === 'DA_DUYET' && approver)) && (
                      <ActionForm action={cancelLeave.bind(null, l.id)} submitLabel="Hủy đơn" size="sm" variant="ghost" confirm="Hủy đơn nghỉ? Đơn đã duyệt sẽ xóa các ngày nghỉ trên bảng công để chấm lại." />
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <EmptyState title="Chưa có đơn nghỉ trong năm" />
        )}
      </Card>
    </>
  )
}
