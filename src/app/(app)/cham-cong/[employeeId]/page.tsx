import { notFound, redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { Card, DescList, Notice, PageHeader, Table, Td, Th } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { formatDate, todayVN } from '@/lib/rules/dates'
import {
  ATTENDANCE_CODES,
  ATTENDANCE_LABEL,
  dateKey,
  employedOn,
  isSunday,
  LEAVE_KIND_LABEL,
  monthDays,
  monthKey,
  OVERTIME_KIND_LABEL,
  parseMonth,
  REQUEST_STATUS_LABEL,
  summarizeMonth,
  type AttendanceCode,
  type LeaveKind,
  type OvertimeKind,
  type RequestStatus,
} from '@/lib/rules/attendance'
import { holidaySet, monthRange, timesheetClosed } from '@/lib/queries/attendance'
import { saveEmployeeMonth } from '../actions'
import { TimeTabs } from '../tabs'

export const metadata = { title: 'Bảng công cá nhân' }

const WEEKDAY = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']

/** Bảng công tháng của một nhân viên: chấm từng ngày */
export default async function EmployeeTimesheetPage({ params, searchParams }: { params: Promise<{ employeeId: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser()
  if (!can.viewHr(user)) redirect('/')
  const { employeeId } = await params
  const sp = await searchParams
  const today = todayVN()
  const p = parseMonth(sp.thang) ?? { year: today.getUTCFullYear(), month: today.getUTCMonth() + 1 }
  const key = monthKey(p.year, p.month)
  const r = monthRange(p.year, p.month)
  const e = await prisma.employee.findUnique({ where: { id: employeeId }, include: { position: true } })
  if (!e) notFound()
  const [holidays, entries, closed, leaves, overtime, holidayList] = await Promise.all([
    holidaySet([p.year]),
    prisma.attendance.findMany({ where: { employeeId, date: r }, include: { leave: true } }),
    timesheetClosed(p.year, p.month),
    prisma.leaveRequest.findMany({ where: { employeeId, fromDate: { lt: r.lt }, toDate: { gte: r.gte } }, orderBy: { fromDate: 'asc' } }),
    prisma.overtime.findMany({ where: { employeeId, date: r }, orderBy: { date: 'asc' } }),
    prisma.holiday.findMany({ where: { date: r } }),
  ])
  const byDay = new Map(entries.map((a) => [dateKey(a.date), a]))
  const holidayName = new Map(holidayList.map((h) => [dateKey(h.date), h.name]))
  const s = summarizeMonth(entries.map((a) => ({ date: a.date, code: a.code as AttendanceCode, farSite: a.farSite })), p.year, p.month, holidays, e.startDate, e.leftDate)
  const editable = can.manageHr(user) && !closed
  const options = ATTENDANCE_CODES.map((c) => ({ value: c, label: `${c} - ${ATTENDANCE_LABEL[c]}` }))
  const rows = monthDays(p.year, p.month).map((d) => {
    const k = dateKey(d)
    const a = byDay.get(k)
    const employed = employedOn(d, e.startDate, e.leftDate)
    return (
      <tr key={k} className={isSunday(d) || holidayName.has(k) ? 'border-t border-line bg-zinc-50' : 'border-t border-line'}>
        <Td className="whitespace-nowrap text-sm">
          {WEEKDAY[d.getUTCDay()]} {formatDate(d)}
          {holidayName.has(k) && <div className="text-xs text-red-700">{holidayName.get(k)}</div>}
        </Td>
        <Td>
          {!employed ? (
            <span className="text-xs text-muted">Ngoài thời gian làm việc</span>
          ) : editable ? (
            <select name={`code-${k}`} defaultValue={a?.code ?? ''} className="w-full rounded-lg border border-line bg-white px-2 py-1 text-sm">
              <option value="">{isSunday(d) ? 'Nghỉ hằng tuần' : 'Chưa chấm'}</option>
              {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          ) : (
            <span className="text-sm">{a ? `${a.code} - ${ATTENDANCE_LABEL[a.code as AttendanceCode]}` : isSunday(d) ? 'Nghỉ hằng tuần' : 'Chưa chấm'}</span>
          )}
        </Td>
        <Td className="text-center">
          {employed && (editable ? <input type="checkbox" name={`far-${k}`} defaultChecked={a?.farSite} className="size-4 accent-brand" aria-label={`Công trình ngoài 10 km ngày ${k}`} /> : a?.farSite ? 'Có' : '')}
        </Td>
        <Td className="text-xs text-muted">{a?.leave ? `Theo đơn ${LEAVE_KIND_LABEL[a.leave.kind as LeaveKind].toLowerCase()}` : ''}</Td>
      </tr>
    )
  })
  const table = (
    <Table>
      <thead>
        <tr><Th>Ngày</Th><Th>Ký hiệu</Th><Th className="text-center">Công trình ngoài 10 km</Th><Th>Ghi chú</Th></tr>
      </thead>
      <tbody>{rows}</tbody>
    </Table>
  )
  return (
    <>
      <PageHeader title={`Bảng công: ${e.fullName}`} description={`${e.code} · ${e.position.name}`} back={{ href: `/cham-cong?thang=${key}`, label: 'Bảng chấm công' }} />
      <TimeTabs active={`/cham-cong/${e.id}`} year={p.year} month={p.month} />
      {closed && <div className="mb-4"><Notice tone="green">Tháng đã chốt công; Giám đốc mở lại tại Bảng chấm công nếu cần sửa.</Notice></div>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card title={`Tháng ${String(p.month).padStart(2, '0')}/${p.year}`}>
            {editable ? (
              <ActionForm action={saveEmployeeMonth.bind(null, e.id, key)} submitLabel="Lưu bảng công">
                {table}
              </ActionForm>
            ) : (
              table
            )}
          </Card>
        </div>
        <div className="space-y-6">
          <Card title="Tổng hợp">
            <DescList
              items={[
                ['Ngày làm việc theo lịch', s.scheduled],
                ['Công làm việc', s.worked],
                ['Nghỉ phép năm', s.annualLeave],
                ['Nghỉ lễ, tết', s.holiday],
                ['Nghỉ việc riêng có lương', s.personal],
                ['Nghỉ không lương, vắng', s.unpaid],
                ['Ốm đau', s.sick],
                ['Ngừng việc (mưa bão)', s.stopped],
                ['Công trình ngoài 10 km', s.farSite],
                ['Chưa chấm', s.missing],
              ]}
            />
          </Card>
          <Card title="Đơn nghỉ trong tháng">
            {leaves.length ? (
              <ul className="space-y-2 text-sm">
                {leaves.map((l) => (
                  <li key={l.id}>
                    {LEAVE_KIND_LABEL[l.kind as LeaveKind]}: {formatDate(l.fromDate)} - {formatDate(l.toDate)} ({l.days} ngày) · {REQUEST_STATUS_LABEL[l.status as RequestStatus]}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">Không có</p>
            )}
          </Card>
          <Card title="Làm thêm giờ trong tháng">
            {overtime.length ? (
              <ul className="space-y-2 text-sm">
                {overtime.map((o) => (
                  <li key={o.id}>
                    {formatDate(o.date)}: {o.hours} giờ {o.night ? 'ban đêm' : 'ban ngày'}, {OVERTIME_KIND_LABEL[o.kind as OvertimeKind].toLowerCase()} · {REQUEST_STATUS_LABEL[o.status as RequestStatus]}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">Không có</p>
            )}
          </Card>
        </div>
      </div>
    </>
  )
}
