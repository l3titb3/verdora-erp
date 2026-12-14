import Link from 'next/link'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { contractScope } from '@/lib/permissions'
import { Badge, Card, EmptyState, PageHeader, Table, Td, Th } from '@/components/ui'
import { CONTRACT_STATUS_LABEL } from '@/lib/labels'
import { contractStatusTone } from '@/lib/tones'
import { formatDate, instantToDateOnly, todayVN } from '@/lib/rules/dates'
import { getCompany } from '@/lib/settings'
import { belowSurvivalStandard, currentStep, isStepOverdue, nextWarrantyCheck, PROJECT_STEPS, warrantyCheckOverdue } from '@/lib/rules/project'

export const metadata = { title: 'Tiến độ công trình' }

/** Danh sách công trình đang thực hiện, đang bảo hành theo QT-KT-01 */
export default async function ProjectsPage() {
  const user = await requireUser()
  const today = todayVN()
  const company = await getCompany()
  const rows = await prisma.contract.findMany({
    where: { AND: [contractScope(user), { projectCode: { not: null } }, { status: { in: ['DA_KY', 'HOAN_THANH'] } }] },
    orderBy: { projectCode: 'asc' },
    include: {
      customer: { select: { name: true } },
      projectSteps: true,
      progressReports: { orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], take: 1 },
      warrantyChecks: { orderBy: { checkDate: 'desc' } },
    },
  })
  const items = rows.map((c) => {
    const dates = { codeDate: c.approvedAt ? instantToDateOnly(c.approvedAt) : null, startDate: c.startDate, acceptedDate: c.completedAt ? instantToDateOnly(c.completedAt) : null }
    const lateSteps = PROJECT_STEPS.filter((s) => isStepOverdue(s.step, dates, c.projectSteps, today, company)).map((s) => s.step)
    const checkDates = c.warrantyChecks.map((w) => w.checkDate)
    const last = c.warrantyChecks[0]
    return {
      c,
      step: currentStep(c.projectSteps),
      percent: c.progressReports[0]?.percent ?? 0,
      lateSteps,
      nextCheck: nextWarrantyCheck(dates.acceptedDate, c.warrantyDays, checkDates, company),
      checkLate: warrantyCheckOverdue(dates.acceptedDate, c.warrantyDays, checkDates, today, company),
      lowSurvival: !!last && belowSurvivalStandard(last.survivalRate, company),
      lastRate: last?.survivalRate ?? null,
    }
  })
  const alerts = items.filter((i) => i.lateSteps.length || i.checkLate || i.lowSurvival).length

  return (
    <>
      <PageHeader
        title="Tiến độ công trình"
        description={`Công trình, dịch vụ có mã công trình đang thực hiện hoặc đang bảo hành (QT-KT-01). Kiểm tra bảo hành ${company.warrantyCheckDays} ngày/lần, tỷ lệ cây sống tối thiểu ${company.minSurvivalRate}%.`}
      />
      <Card title={`${items.length} công trình`} badge={alerts ? <Badge tone="red">{alerts} công trình cần xử lý</Badge> : undefined}>
        {items.length ? (
          <Table>
            <thead>
              <tr><Th>Mã công trình</Th><Th>Công trình, khách hàng</Th><Th>Trạng thái</Th><Th className="text-right">Hoàn thành</Th><Th>Bước đang làm</Th><Th>Kiểm tra bảo hành</Th><Th>Cần xử lý</Th></tr>
            </thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.c.id} className="border-t border-line align-top">
                  <Td><Link href={`/hop-dong/${i.c.id}`} className="font-semibold text-brand hover:underline">{i.c.projectCode}</Link></Td>
                  <Td>{i.c.title}<div className="text-xs text-muted">{i.c.customer.name}</div></Td>
                  <Td><Badge tone={contractStatusTone(i.c.status)}>{CONTRACT_STATUS_LABEL[i.c.status]}</Badge></Td>
                  <Td className="num text-right">{i.percent}%</Td>
                  <Td className="text-sm">{i.step ? `${i.step}. ${PROJECT_STEPS[i.step - 1].content.split(';')[0]}` : 'Đã xong 10 bước'}</Td>
                  <Td className="text-sm">
                    {i.nextCheck ? formatDate(i.nextCheck) : '-'}
                    {i.lastRate !== null && <div className="text-xs text-muted">Lần gần nhất: {i.lastRate}%</div>}
                  </Td>
                  <Td className="space-y-1 text-sm">
                    {i.lateSteps.length > 0 && <Badge tone="red">Quá hạn bước {i.lateSteps.join(', ')}</Badge>}
                    {i.checkLate && <Badge tone="red">Quá hạn kiểm tra bảo hành</Badge>}
                    {i.lowSurvival && <Badge tone="red">Tỷ lệ sống dưới {company.minSurvivalRate}%</Badge>}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <EmptyState title="Chưa có công trình">Công trình xuất hiện ở đây khi hợp đồng có mã công trình được ký.</EmptyState>
        )}
      </Card>
    </>
  )
}
