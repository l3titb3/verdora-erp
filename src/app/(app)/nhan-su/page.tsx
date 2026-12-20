import Link from 'next/link'
import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { Badge, ButtonLink, Card, EmptyState, Notice, PageHeader, Table, Td, Th } from '@/components/ui'
import { formatDate } from '@/lib/rules/dates'
import { formatVnd } from '@/lib/rules/money'
import { LABOR_KIND_LABEL } from '@/lib/rules/labor'
import { employeesWithStatus } from '@/lib/queries/hr'

export const metadata = { title: 'Nhân sự' }

const ALERT_CLASS = { red: 'text-red-700', amber: 'text-amber-700', blue: 'text-blue-700' } as const

/** Danh sách nhân viên, hợp đồng lao động đang hiệu lực và việc cần xử lý (Phòng HCKT theo dõi thời hạn hợp đồng, 02.1) */
export default async function EmployeesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser()
  if (!can.viewHr(user)) redirect('/')
  const sp = await searchParams
  const all = sp.loc === 'tat-ca'
  const rows = await employeesWithStatus({ includeLeft: all })
  const alertCount = rows.filter((r) => r.alerts.some((a) => a.level !== 'blue')).length
  return (
    <>
      <PageHeader
        title="Nhân sự, hợp đồng lao động"
        description="Hồ sơ nhân viên, hợp đồng thử việc, hợp đồng lao động, phụ lục theo bộ mẫu 02.6; lương theo thang lương, bảng lương 02.4. Phòng Hành chính - Kế toán lập, theo dõi thời hạn; người ký phía Công ty ghi nhận đã ký."
        actions={
          <div className="flex gap-2">
            <ButtonLink href="/nhan-su/thang-luong" variant="secondary">Thang lương, chức danh</ButtonLink>
            {can.manageHr(user) && <ButtonLink href="/nhan-su/moi">+ Nhân viên</ButtonLink>}
          </div>
        }
      />
      <div className="mb-4">
        <Notice tone="indigo">
          Hợp đồng xác định thời hạn không quá 36 tháng và chỉ được ký thêm 01 lần; lần thứ ba phải ký hợp đồng không xác định thời hạn (Điều 20 BLLĐ). Hết hạn mà người lao động vẫn làm việc thì trong 30 ngày phải ký hợp đồng mới.
          Công ty thông báo bằng văn bản ít nhất 15 ngày trước khi hợp đồng hết hạn (Điều 45 BLLĐ).
        </Notice>
      </div>
      <div className="mb-4 flex gap-4 text-sm">
        <Link href="/nhan-su" className={all ? 'text-muted hover:text-brand' : 'font-semibold text-brand'}>Đang làm việc</Link>
        <Link href="/nhan-su?loc=tat-ca" className={all ? 'font-semibold text-brand' : 'text-muted hover:text-brand'}>Tất cả, kể cả đã nghỉ</Link>
      </div>
      <Card title={`${rows.length} nhân viên`} badge={alertCount ? <Badge tone="red">{alertCount} cần xử lý</Badge> : undefined}>
        {rows.length ? (
          <Table>
            <thead>
              <tr><Th>Nhân viên</Th><Th>Chức danh</Th><Th>Hợp đồng đang hiệu lực</Th><Th className="text-right">Lương HĐLĐ</Th><Th>Cần xử lý</Th></tr>
            </thead>
            <tbody>
              {rows.map(({ e, current, alerts, left, drafts }) => (
                <tr key={e.id} className={left ? 'border-t border-line align-top opacity-60' : 'border-t border-line align-top'}>
                  <Td>
                    <Link href={`/nhan-su/${e.id}`} className="font-semibold text-brand hover:underline">{e.fullName}</Link>
                    <div className="text-xs text-muted">{e.code} · vào làm {formatDate(e.startDate)}{left ? ` · nghỉ ${formatDate(e.leftDate)}` : ''}</div>
                  </Td>
                  <Td className="text-sm">{e.position.name}</Td>
                  <Td className="text-sm">
                    {current ? (
                      <>
                        {LABOR_KIND_LABEL[current.kind]}
                        <div className="text-xs text-muted">{formatDate(current.startDate)} - {current.endDate ? formatDate(current.endDate) : 'không thời hạn'} · {current.gradeCode} bậc {current.step}</div>
                      </>
                    ) : (
                      '-'
                    )}
                    {drafts > 0 && <div className="text-xs text-amber-700">{drafts} bản nháp chờ ký</div>}
                  </Td>
                  <Td className="num text-right">{current ? formatVnd(current.salary) : '-'}</Td>
                  <Td className="max-w-md text-xs">
                    {alerts.map((a) => <div key={a.text} className={ALERT_CLASS[a.level]}>{a.text}</div>)}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <EmptyState title="Chưa có nhân viên">Lập hồ sơ tại "+ Nhân viên", sau đó soạn hợp đồng thử việc hoặc hợp đồng lao động.</EmptyState>
        )}
      </Card>
    </>
  )
}
