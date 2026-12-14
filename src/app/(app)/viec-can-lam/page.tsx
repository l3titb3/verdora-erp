import Link from 'next/link'
import type { Prisma } from '@prisma/client'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can, customerScope, seesAll } from '@/lib/permissions'
import { employeesWithStatus } from '@/lib/queries/hr'
import { Card, PageHeader } from '@/components/ui'
import { ActivityList } from '@/components/activity-list'
import { addDays, dateOnlyToInstant, todayVN } from '@/lib/rules/dates'
import { cn } from '@/lib/cn'

export const metadata = { title: 'Việc cần làm' }

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ pham_vi?: string }> }) {
  const user = await requireUser()
  const { pham_vi } = await searchParams
  const all = pham_vi === 'tat-ca' && seesAll(user)
  const base: Prisma.ActivityWhereInput = all ? { customer: customerScope(user) } : { assigneeId: user.id }
  const today = todayVN()
  const startToday = dateOnlyToInstant(today)
  const startTomorrow = dateOnlyToInstant(addDays(today, 1))
  const include = { assignee: { select: { name: true } }, customer: { select: { name: true } } } as const

  const [overdue, dueToday, upcoming, done] = await Promise.all([
    prisma.activity.findMany({ where: { ...base, doneAt: null, dueAt: { lt: startToday } }, orderBy: { dueAt: 'asc' }, include }),
    prisma.activity.findMany({ where: { ...base, doneAt: null, dueAt: { gte: startToday, lt: startTomorrow } }, orderBy: { dueAt: 'asc' }, include }),
    prisma.activity.findMany({ where: { ...base, doneAt: null, dueAt: { gte: startTomorrow } }, orderBy: { dueAt: 'asc' }, take: 50, include }),
    prisma.activity.findMany({ where: { ...base, doneAt: { not: null }, dueAt: { not: null } }, orderBy: { doneAt: 'desc' }, take: 15, include }),
  ])
  // Hợp đồng lao động sắp hết hạn, đã hết hạn, hết thử việc: Phòng HCKT theo dõi (02.1)
  const hr = can.manageHr(user) ? (await employeesWithStatus({ includeLeft: false })).filter((r) => r.alerts.some((a) => a.level !== 'blue')) : []
  // Đơn nghỉ, phiếu làm thêm giờ chờ Giám đốc duyệt (Nội quy Điều 4.1; Mẫu BM-NS-08, BM-NS-09)
  const [pendingLeave, pendingOvertime] = can.approveTime(user)
    ? await Promise.all([prisma.leaveRequest.count({ where: { status: 'CHO_DUYET' } }), prisma.overtime.count({ where: { status: 'CHO_DUYET' } })])
    : [0, 0]
  // KPI Công ty chờ Chủ tịch HĐTV xác nhận; bảng lương chờ Giám đốc duyệt (02.4 Điều 7.1, Điều 11.3)
  const kpiToConfirm = user.isChairman ? await prisma.companyKpiMonth.findMany({ where: { confirmedAt: null }, orderBy: { id: 'asc' }, select: { id: true } }) : []
  const payrollToApprove = can.approvePayroll(user) ? await prisma.payroll.findMany({ where: { status: 'NHAP' }, orderBy: { id: 'asc' }, select: { id: true } }) : []
  const mm = (k: string) => `${k.slice(5)}/${k.slice(0, 4)}`
  // Phiếu KPI chờ giao chỉ tiêu, chờ duyệt kết quả: Giám đốc với phiếu nhân viên, Chủ tịch HĐTV với phiếu Giám đốc (02.5 Điều 6a, Điều 12)
  const openSheets = can.approvePayroll(user) || user.isChairman
    ? (await prisma.kpiSheet.findMany({
        where: { status: { in: ['NHAP', 'DA_GIAO'] } },
        select: { month: true, status: true, forDirector: true, items: { select: { actual: true } } },
        orderBy: { month: 'asc' },
      })).filter((s) => can.decideKpi(user, s))
    : []
  const kpiQueue = new Map<string, { assign: number; approve: number }>()
  for (const s of openSheets) {
    const q = kpiQueue.get(s.month) ?? { assign: 0, approve: 0 }
    if (s.status === 'NHAP') q.assign++
    else if (s.items.length && s.items.every((i) => i.actual !== null)) q.approve++
    kpiQueue.set(s.month, q)
  }
  const kpiRows = [...kpiQueue].filter(([, q]) => q.assign + q.approve > 0)
  // Quỹ hiệu quả quý chờ Giám đốc đề xuất, chờ HĐTV phê duyệt (05.1 Điều 9d.1); thưởng đội thi công (05.1 Điều 6) chờ Giám đốc phê duyệt (05.1 Điều 2.4)
  const fundQueue = can.proposeFund(user) || can.approveFund(user)
    ? (await prisma.quarterFund.findMany({ where: { status: { in: ['NHAP', 'DE_XUAT'] } }, orderBy: { id: 'asc' }, select: { id: true, status: true } }))
        .filter((f) => (f.status === 'NHAP' ? can.proposeFund(user) : can.approveFund(user)))
    : []
  const teamBonusQueue = can.proposeFund(user)
    ? await prisma.teamBonus.findMany({
        where: { status: 'NHAP', members: { some: {} }, contract: { completedAt: { not: null } } },
        select: { contractId: true, contract: { select: { projectCode: true, title: true } } },
      })
    : []
  const qq = (k: string) => `Quý ${k.slice(6)}/${k.slice(0, 4)}`
  // Phiếu thanh toán công nhật, khoán chờ Giám đốc duyệt; đã duyệt chờ Phòng HCKT chi (02.4 Điều 7a.3: kỳ trả không quá 15 ngày)
  const casualToApprove = can.approvePayroll(user) ? await prisma.casualPayment.count({ where: { status: 'NHAP' } }) : 0
  const casualToPay = can.manageHr(user) ? await prisma.casualPayment.count({ where: { status: 'DA_DUYET' } }) : 0

  return (
    <>
      <PageHeader
        title="Việc cần làm"
        description="Việc hẹn với khách, việc hệ thống tự tạo theo QT-KD-01 (khảo sát, báo giá, gọi lại, hỏi thăm sau bán, nhắc nợ)."
        actions={
          seesAll(user) && (
            <div className="flex rounded-xl border border-line bg-white p-1 text-sm">
              <Link href="/viec-can-lam" className={cn('rounded-lg px-3 py-1.5', !all && 'bg-brand-soft font-semibold text-brand')}>Của tôi</Link>
              <Link href="/viec-can-lam?pham_vi=tat-ca" className={cn('rounded-lg px-3 py-1.5', all && 'bg-brand-soft font-semibold text-brand')}>Cả công ty</Link>
            </div>
          )
        }
      />
      {pendingLeave + pendingOvertime > 0 && (
        <Card title="Chấm công chờ Giám đốc duyệt" className="mb-6">
          <ul className="space-y-1 text-sm">
            {pendingLeave > 0 && <li><Link href="/cham-cong/nghi-phep" className="font-semibold text-brand hover:underline">{pendingLeave} đơn nghỉ</Link></li>}
            {pendingOvertime > 0 && <li><Link href="/cham-cong/lam-them" className="font-semibold text-brand hover:underline">{pendingOvertime} phiếu làm thêm giờ</Link></li>}
          </ul>
        </Card>
      )}
      {kpiToConfirm.length + payrollToApprove.length > 0 && (
        <Card title="Tiền lương chờ xác nhận, duyệt" className="mb-6">
          <ul className="space-y-1 text-sm">
            {kpiToConfirm.map((k) => <li key={`k${k.id}`}><Link href={`/bang-luong?thang=${k.id}`} className="font-semibold text-brand hover:underline">KPI Công ty tháng {mm(k.id)} chờ Chủ tịch HĐTV xác nhận</Link></li>)}
            {payrollToApprove.map((p) => <li key={`p${p.id}`}><Link href={`/bang-luong?thang=${p.id}`} className="font-semibold text-brand hover:underline">Bảng lương tháng {mm(p.id)} chờ Giám đốc duyệt</Link></li>)}
          </ul>
        </Card>
      )}
      {kpiRows.length > 0 && (
        <Card title="KPI cá nhân chờ giao, chờ duyệt" className="mb-6">
          <ul className="space-y-1 text-sm">
            {kpiRows.map(([month, q]) => (
              <li key={month}>
                <Link href={`/kpi?thang=${month}`} className="font-semibold text-brand hover:underline">
                  Tháng {mm(month)}: {[q.assign && `${q.assign} phiếu chờ giao chỉ tiêu`, q.approve && `${q.approve} phiếu đã nhập đủ kết quả, chờ duyệt`].filter(Boolean).join('; ')}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {casualToApprove + casualToPay > 0 && (
        <Card title="Tiền công nhật, khoán" className="mb-6">
          <ul className="space-y-1 text-sm">
            {casualToApprove > 0 && <li><Link href="/cong-nhat" className="font-semibold text-brand hover:underline">{casualToApprove} phiếu thanh toán chờ Giám đốc duyệt</Link></li>}
            {casualToPay > 0 && <li><Link href="/cong-nhat" className="font-semibold text-brand hover:underline">{casualToPay} phiếu đã duyệt chờ chi</Link></li>}
          </ul>
        </Card>
      )}
      {fundQueue.length + teamBonusQueue.length > 0 && (
        <Card title="Phân bổ lợi nhuận chờ đề xuất, duyệt" className="mb-6">
          <ul className="space-y-1 text-sm">
            {fundQueue.map((f) => (
              <li key={f.id}>
                <Link href={`/quy-hieu-qua?quy=${f.id}`} className="font-semibold text-brand hover:underline">
                  Quỹ hiệu quả {qq(f.id)} {f.status === 'NHAP' ? 'chờ Giám đốc đề xuất trình HĐTV' : 'chờ HĐTV phê duyệt'}
                </Link>
              </li>
            ))}
            {teamBonusQueue.map((t) => (
              <li key={t.contractId}>
                <Link href={`/hop-dong/${t.contractId}`} className="font-semibold text-brand hover:underline">
                  Thưởng đội thi công {t.contract.projectCode ?? t.contract.title} chờ Giám đốc duyệt
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {hr.length > 0 && (
        <Card title={`Hợp đồng lao động cần xử lý (${hr.length})`} className="mb-6">
          <ul className="space-y-2 text-sm">
            {hr.map(({ e, alerts }) => (
              <li key={e.id}>
                <Link href={`/nhan-su/${e.id}`} className="font-semibold text-brand hover:underline">{e.fullName}</Link>
                {alerts.filter((a) => a.level !== 'blue').map((a) => <div key={a.text} className={a.level === 'red' ? 'text-xs text-red-700' : 'text-xs text-amber-700'}>{a.text}</div>)}
              </li>
            ))}
          </ul>
        </Card>
      )}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title={`Quá hạn (${overdue.length})`}>
          <ActivityList items={overdue} showCustomer />
        </Card>
        <Card title={`Hôm nay (${dueToday.length})`}>
          <ActivityList items={dueToday} showCustomer />
        </Card>
        <Card title={`Sắp tới (${upcoming.length})`}>
          <ActivityList items={upcoming} showCustomer />
        </Card>
        <Card title="Vừa hoàn thành">
          <ActivityList items={done} showCustomer />
        </Card>
      </div>
      <p className="mt-4 text-xs text-muted">Thêm việc mới tại trang chi tiết khách hàng hoặc cơ hội, mục &quot;Chăm sóc khách hàng&quot;.</p>
    </>
  )
}
