import Link from 'next/link'
import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { Badge, Card, EmptyState, Notice, PageHeader, Table, Td, Th } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Field, Input } from '@/components/form'
import { formatDateTime, todayVN } from '@/lib/rules/dates'
import { ATTENDANCE_CODES, ATTENDANCE_LABEL, monthKey, parseMonth } from '@/lib/rules/attendance'
import { monthRange, monthTimesheet, timesheetClosed, yearRange } from '@/lib/queries/attendance'
import { closeMonth, fillMonth, reopenMonth } from './actions'
import { TimeTabs } from './tabs'

export const metadata = { title: 'Chấm công' }

function n(v: number) {
  return v ? v.toLocaleString('vi-VN') : '-'
}

/** Bảng chấm công tháng (Mẫu BM-NS-15; 02.4 Điều 11.3: chốt công trước ngày 02 tháng sau) */
export default async function TimesheetPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser()
  if (!can.viewHr(user)) redirect('/')
  const sp = await searchParams
  const today = todayVN()
  const p = parseMonth(sp.thang) ?? { year: today.getUTCFullYear(), month: today.getUTCMonth() + 1 }
  const key = monthKey(p.year, p.month)
  const r = monthRange(p.year, p.month)
  const [sheet, closed, holidayCount, pendingLeave, pendingOt] = await Promise.all([
    monthTimesheet(p.year, p.month),
    timesheetClosed(p.year, p.month),
    prisma.holiday.count({ where: { date: yearRange(p.year) } }),
    prisma.leaveRequest.count({ where: { status: 'CHO_DUYET', fromDate: { lt: r.lt }, toDate: { gte: r.gte } } }),
    prisma.overtime.count({ where: { status: 'CHO_DUYET', date: r } }),
  ])
  const manage = can.manageHr(user) && !closed
  const missing = sheet.rows.reduce((s, x) => s + x.summary.missing, 0)
  return (
    <>
      <PageHeader
        title="Chấm công, nghỉ phép, làm thêm giờ"
        description="Phòng Hành chính - Kế toán chấm công theo ký hiệu Mẫu BM-NS-15; đơn nghỉ (BM-NS-08) và phiếu làm thêm giờ (BM-NS-09) do Giám đốc duyệt. Giám đốc chốt công tháng trước ngày 02 tháng sau để lập bảng lương."
      />
      <TimeTabs active="/cham-cong" year={p.year} month={p.month} />
      {holidayCount === 0 && (
        <div className="mb-4">
          <Notice tone="red">
            Chưa nhập ngày nghỉ lễ, tết năm {p.year}. Nhập tại <Link href={`/cham-cong/ngay-le?thang=${key}`} className="underline">Ngày nghỉ lễ, tết</Link> theo thông báo của Nhà nước trước khi chấm công (Nội quy Điều 6.2: 11 ngày/năm).
          </Notice>
        </div>
      )}
      <div className="mb-4">
        <Notice tone="indigo">
          Ký hiệu: {ATTENDANCE_CODES.map((c) => `${c} - ${ATTENDANCE_LABEL[c]}`).join('; ')}. Ngày làm việc theo lịch: Thứ Hai đến Thứ Bảy, trừ ngày lễ, tết. Làm việc Chủ nhật, ngày lễ ghi phiếu làm thêm giờ.
        </Notice>
      </div>
      <Card
        title={`Bảng công tháng ${String(p.month).padStart(2, '0')}/${p.year}`}
        badge={closed ? <Badge tone="green">Đã chốt {formatDateTime(closed.closedAt)} - {closed.closedBy?.name}</Badge> : <Badge tone="amber">Đang mở</Badge>}
        actions={manage ? <ActionForm action={fillMonth.bind(null, key)} submitLabel="Điền công theo lịch" size="sm" variant="secondary" inline /> : undefined}
      >
        {sheet.rows.length ? (
          <Table>
            <thead>
              <tr>
                <Th>Nhân viên</Th>
                <Th className="text-right">Ngày theo lịch</Th>
                <Th className="text-right">Công làm việc</Th>
                <Th className="text-right">Phép năm</Th>
                <Th className="text-right">Lễ, tết</Th>
                <Th className="text-right">Việc riêng có lương</Th>
                <Th className="text-right">Không lương, vắng</Th>
                <Th className="text-right">Ốm</Th>
                <Th className="text-right">Ngừng việc</Th>
                <Th className="text-right">Công trình &gt; 10 km</Th>
                <Th className="text-right">Làm thêm (giờ)</Th>
                <Th className="text-right">Chưa chấm</Th>
              </tr>
            </thead>
            <tbody>
              {sheet.rows.map(({ e, summary: s, overtime: o }) => (
                <tr key={e.id} className="border-t border-line align-top">
                  <Td>
                    <Link href={`/cham-cong/${e.id}?thang=${key}`} className="font-semibold text-brand hover:underline">{e.fullName}</Link>
                    <div className="text-xs text-muted">{e.code} · {e.position.name}</div>
                  </Td>
                  <Td className="num text-right">{s.scheduled}</Td>
                  <Td className="num text-right">{n(s.worked)}</Td>
                  <Td className="num text-right">{n(s.annualLeave)}</Td>
                  <Td className="num text-right">{n(s.holiday)}</Td>
                  <Td className="num text-right">{n(s.personal)}</Td>
                  <Td className="num text-right">{n(s.unpaid)}</Td>
                  <Td className="num text-right">{n(s.sick)}</Td>
                  <Td className="num text-right">{n(s.stopped)}</Td>
                  <Td className="num text-right">{n(s.farSite)}</Td>
                  <Td className="num text-right">
                    {n(o.total)}
                    {o.total > 0 && (
                      <div className="text-xs text-muted">
                        {[o.dayNormal && `thường ${o.dayNormal}`, o.dayRest && `nghỉ tuần ${o.dayRest}`, o.dayHoliday && `lễ ${o.dayHoliday}`, o.night && `đêm ${o.night}`].filter(Boolean).join(', ')}
                      </div>
                    )}
                  </Td>
                  <Td className={s.missing ? 'num text-right font-semibold text-red-700' : 'num text-right'}>{n(s.missing)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <EmptyState title="Chưa có nhân viên trong tháng">Lập hồ sơ nhân viên tại mục Nhân sự.</EmptyState>
        )}
      </Card>
      {can.approveTime(user) && (
        <Card title="Chốt công tháng" className="mt-6">
          {closed ? (
            <ActionForm action={reopenMonth.bind(null, key)} submitLabel="Mở lại công tháng" size="sm" variant="danger" confirm="Mở lại công tháng đã chốt?">
              <Field label="Lý do mở lại" required><Input name="reason" required /></Field>
            </ActionForm>
          ) : (
            <>
              <p className="mb-3 text-sm text-muted">
                Điều kiện: không còn ngày chưa chấm ({missing}), không còn đơn nghỉ ({pendingLeave}) và phiếu làm thêm giờ ({pendingOt}) chờ duyệt trong tháng. Sau khi chốt, bảng công, đơn nghỉ, phiếu làm thêm của tháng không sửa được.
              </p>
              <ActionForm action={closeMonth.bind(null, key)} submitLabel="Chốt công tháng" size="sm" confirm="Chốt công tháng này?" />
            </>
          )}
        </Card>
      )}
    </>
  )
}
