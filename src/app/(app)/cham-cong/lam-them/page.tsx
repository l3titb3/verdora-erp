import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { Badge, Card, EmptyState, Notice, PageHeader, Table, Td, Th } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Checkbox, Field, FormGrid, Input, Select } from '@/components/form'
import { formatDate, todayVN } from '@/lib/rules/dates'
import {
  OVERTIME_KIND_LABEL,
  OVERTIME_MONTH_MAX,
  OVERTIME_YEAR_MAX,
  overtimeRatePct,
  parseMonth,
  REQUEST_STATUS_LABEL,
  type OvertimeKind,
  type RequestStatus,
} from '@/lib/rules/attendance'
import { employeesInMonth, monthRange, yearRange } from '@/lib/queries/attendance'
import { cancelOvertime, createOvertime, decideOvertime } from '../actions'
import { TimeTabs } from '../tabs'

export const metadata = { title: 'Làm thêm giờ' }

const STATUS_TONE = { CHO_DUYET: 'amber', DA_DUYET: 'green', TU_CHOI: 'red', HUY: 'gray' } as const

/** Phiếu đề nghị làm thêm giờ (Mẫu BM-NS-09); giới hạn giờ làm thêm (Điều 107 BLLĐ; Nghị định 145/2020 Điều 59; Nội quy Điều 4) */
export default async function OvertimePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser()
  if (!can.viewHr(user)) redirect('/')
  const sp = await searchParams
  const today = todayVN()
  const p = parseMonth(sp.thang) ?? { year: today.getUTCFullYear(), month: today.getUTCMonth() + 1 }
  const r = monthRange(p.year, p.month)
  const [employees, list, yearList, pending] = await Promise.all([
    employeesInMonth(p.year, p.month),
    prisma.overtime.findMany({ where: { date: r }, orderBy: [{ date: 'asc' }], include: { employee: true, decidedBy: { select: { name: true } } } }),
    prisma.overtime.findMany({ where: { date: yearRange(p.year), status: 'DA_DUYET' }, select: { employeeId: true, hours: true, date: true } }),
    prisma.overtime.findMany({ where: { status: 'CHO_DUYET' }, orderBy: { date: 'asc' }, include: { employee: true } }),
  ])
  // Phiếu ban đêm: tỷ lệ phụ thuộc có làm thêm ban ngày cùng ngày đã duyệt hay không
  const dayOt = new Set(list.filter((o) => !o.night && o.status === 'DA_DUYET').map((o) => `${o.employeeId}|${o.date.getTime()}`))
  const totals = employees.map((e) => ({
    e,
    month: yearList.filter((o) => o.employeeId === e.id && o.date >= r.gte && o.date < r.lt).reduce((s, o) => s + o.hours, 0),
    year: yearList.filter((o) => o.employeeId === e.id).reduce((s, o) => s + o.hours, 0),
  }))
  const approver = can.approveTime(user)
  return (
    <>
      <PageHeader title="Làm thêm giờ" description="Trưởng bộ phận đề xuất theo Mẫu BM-NS-09, người lao động đồng ý, Giám đốc duyệt. Phòng Hành chính - Kế toán ghi phiếu; loại ngày (thường, nghỉ hằng tuần, lễ tết) xác định theo lịch và bảng công." />
      <TimeTabs active="/cham-cong/lam-them" year={p.year} month={p.month} />
      <div className="mb-4">
        <Notice tone="indigo">
          Không quá 04 giờ/ngày làm việc bình thường, 12 giờ/ngày nghỉ hằng tuần, lễ, tết; {OVERTIME_MONTH_MAX} giờ/tháng; {OVERTIME_YEAR_MAX} giờ/năm.
          Tiền lương làm thêm tính trên Lương HĐLĐ: ban ngày 150% / 200% / 300%; ban đêm (22h - 6h) 200% (210% nếu đã làm thêm ban ngày cùng ngày) / 270% / 390% (Điều 98 BLLĐ; Nghị định 145/2020 Điều 57; 02.4 Điều 7.8).
        </Notice>
      </div>
      {approver && pending.length > 0 && (
        <Card title={`Chờ Giám đốc duyệt (${pending.length})`} className="mb-6">
          <div className="space-y-4">
            {pending.map((o) => (
              <div key={o.id} className="rounded-xl border border-line p-3">
                <div className="text-sm">
                  <span className="font-semibold">{o.employee.fullName}</span> · {formatDate(o.date)} · {o.hours} giờ {o.night ? 'ban đêm' : 'ban ngày'}{o.timeRange ? ` (${o.timeRange})` : ''} · {OVERTIME_KIND_LABEL[o.kind as OvertimeKind].toLowerCase()}
                  <div className="text-xs text-muted">{o.reason}{o.projectCode ? ` · công trình ${o.projectCode}` : ''}</div>
                </div>
                <div className="mt-2 flex flex-wrap gap-4">
                  <ActionForm action={decideOvertime.bind(null, o.id, true)} submitLabel="Duyệt" size="sm" inline />
                  <ActionForm action={decideOvertime.bind(null, o.id, false)} submitLabel="Không duyệt" size="sm" variant="danger" inline>
                    <Input name="decisionNote" placeholder="Lý do không duyệt" className="w-64" />
                  </ActionForm>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
      {can.manageHr(user) && (
        <Card title="Ghi phiếu làm thêm giờ" className="mb-6">
          <ActionForm action={createOvertime} submitLabel="Ghi phiếu">
            <FormGrid>
              <Field label="Nhân viên" required>
                <Select name="employeeId" required defaultValue="" placeholder="Chọn" options={employees.map((e) => ({ value: e.id, label: `${e.code} - ${e.fullName}` }))} />
              </Field>
              <Field label="Ngày" required><Input name="date" type="date" required /></Field>
              <Field label="Số giờ" required hint="Bội số 0,5 giờ. Ban ngày và ban đêm ghi hai phiếu riêng."><Input name="hours" inputMode="decimal" required /></Field>
              <Field label="Từ giờ - đến giờ"><Input name="timeRange" placeholder="17h30 - 19h30" /></Field>
              <Field label="Lý do" required><Input name="reason" required /></Field>
              <Field label="Mã công trình"><Input name="projectCode" /></Field>
            </FormGrid>
            <div className="flex flex-wrap gap-6">
              <Checkbox name="night" label="Làm thêm vào ban đêm (22h - 6h)" />
              <Checkbox name="agreed" label="Người lao động đã đồng ý (ký trên phiếu)" />
            </div>
          </ActionForm>
        </Card>
      )}
      <Card title={`Phiếu làm thêm tháng ${String(p.month).padStart(2, '0')}/${p.year} (${list.length})`} className="mb-6">
        {list.length ? (
          <Table>
            <thead>
              <tr><Th>Ngày</Th><Th>Nhân viên</Th><Th>Loại ngày</Th><Th className="text-right">Giờ</Th><Th className="text-right">Tỷ lệ</Th><Th>Lý do</Th><Th>Trạng thái</Th><Th></Th></tr>
            </thead>
            <tbody>
              {list.map((o) => (
                <tr key={o.id} className="border-t border-line align-top">
                  <Td className="whitespace-nowrap text-sm">{formatDate(o.date)}{o.timeRange && <div className="text-xs text-muted">{o.timeRange}</div>}</Td>
                  <Td className="text-sm">{o.employee.fullName}</Td>
                  <Td className="text-sm">{OVERTIME_KIND_LABEL[o.kind as OvertimeKind]}{o.night && <div className="text-xs text-muted">Ban đêm</div>}</Td>
                  <Td className="num text-right">{o.hours}</Td>
                  <Td className="num text-right">{overtimeRatePct(o.kind as OvertimeKind, o.night, dayOt.has(`${o.employeeId}|${o.date.getTime()}`))}%</Td>
                  <Td className="text-sm">{o.reason}{o.projectCode && <div className="text-xs text-muted">Công trình {o.projectCode}</div>}</Td>
                  <Td>
                    <Badge tone={STATUS_TONE[o.status as RequestStatus]}>{REQUEST_STATUS_LABEL[o.status as RequestStatus]}</Badge>
                    {o.decidedBy && <div className="text-xs text-muted">{o.decidedBy.name}{o.decisionNote ? `: ${o.decisionNote}` : ''}</div>}
                  </Td>
                  <Td>
                    {((o.status === 'CHO_DUYET' && can.manageHr(user)) || (o.status === 'DA_DUYET' && approver)) && (
                      <ActionForm action={cancelOvertime.bind(null, o.id)} submitLabel="Hủy" size="sm" variant="ghost" confirm="Hủy phiếu làm thêm giờ?" />
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <EmptyState title="Chưa có phiếu làm thêm giờ trong tháng" />
        )}
      </Card>
      <Card title="Giờ làm thêm đã duyệt">
        <Table>
          <thead>
            <tr><Th>Nhân viên</Th><Th className="text-right">Trong tháng (tối đa {OVERTIME_MONTH_MAX})</Th><Th className="text-right">Trong năm {p.year} (tối đa {OVERTIME_YEAR_MAX})</Th></tr>
          </thead>
          <tbody>
            {totals.map((t) => (
              <tr key={t.e.id} className="border-t border-line">
                <Td>{t.e.fullName}</Td>
                <Td className="num text-right">{t.month}</Td>
                <Td className="num text-right">{t.year}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </>
  )
}
