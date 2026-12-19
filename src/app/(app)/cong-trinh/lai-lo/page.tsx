import Link from 'next/link'
import { requireUser } from '@/lib/auth'
import { projectProfitList } from '@/lib/queries/project-comparison'
import { Badge, Card, EmptyState, PageHeader, Table, Td, Th, buttonClass } from '@/components/ui'
import { cn } from '@/lib/cn'
import { formatPercent, formatVnd } from '@/lib/rules/money'
import { OVERRUN_REPORT_PERCENT } from '@/lib/rules/settlement'
import { CONTRACT_STATUS_LABEL } from '@/lib/labels'

export const metadata = { title: 'Lãi lỗ công trình' }

/** Giai đoạn 3: lãi lỗ từng công trình (kế hoạch theo dự toán, thực tế theo chi phí đã duyệt) */
export default async function ProjectProfitPage() {
  const user = await requireUser()
  const { company, rows } = await projectProfitList(user)
  const sum = (fn: (r: (typeof rows)[number]) => number) => rows.reduce((s, r) => s + fn(r), 0)
  const losing = rows.filter((r) => r.f.actual.contribution < 0).length
  return (
    <>
      <PageHeader
        title="Lãi lỗ công trình"
        description={`Công trình có mã, đã ký. Kế hoạch theo dự toán công trình (chưa lập thì theo giá vốn báo giá); thực tế theo chi phí đã duyệt; chi phí chung tạm tính ${formatPercent(company.overheadRate, 0)} doanh thu (Quy chế 05.1).`}
        actions={rows.length ? <a className={buttonClass('secondary', 'sm')} href="/cong-trinh/lai-lo/xuat">Xuất Excel</a> : undefined}
      />
      <Card title={`${rows.length} công trình`} badge={losing ? <Badge tone="red">{losing} công trình lỗ theo thực tế</Badge> : undefined}>
        {rows.length ? (
          <Table>
            <thead>
              <tr>
                <Th>Mã công trình</Th><Th>Công trình</Th><Th className="text-right">Doanh thu</Th><Th className="text-right">CP trực tiếp kế hoạch</Th><Th className="text-right">CP trực tiếp thực tế</Th><Th className="text-right">Vượt</Th>
                <Th className="text-right">LNĐG kế hoạch</Th><Th className="text-right">LNĐG thực tế</Th><Th className="text-right">Biên thực tế</Th><Th>Tình trạng</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ c, f }) => (
                <tr key={c.id} className="border-t border-line align-top">
                  <Td><Link className="font-semibold text-brand hover:underline" href={`/cong-trinh/${c.id}/so-sanh`}>{c.projectCode}</Link></Td>
                  <Td>{c.title}<div className="text-xs text-muted">{c.customer.name} · {CONTRACT_STATUS_LABEL[c.status]}</div></Td>
                  <Td className="num text-right">{formatVnd(c.budget?.settledRevenue ?? c.value)}</Td>
                  <Td className="num text-right">{formatVnd(f.budgetSpend)}</Td>
                  <Td className="num text-right">{formatVnd(f.actualSpend)}</Td>
                  <Td className={cn('num text-right', f.overrun !== null && f.overrun >= OVERRUN_REPORT_PERCENT && 'font-semibold text-red-700')}>{f.overrun === null ? '-' : formatPercent(f.overrun, 1)}</Td>
                  <Td className="num text-right">{formatVnd(f.plan.contribution)}</Td>
                  <Td className={cn('num text-right', f.actual.contribution < 0 && 'font-semibold text-red-700')}>{formatVnd(f.actual.contribution)}</Td>
                  <Td className="num text-right">{formatPercent(f.actual.margin, 1)}</Td>
                  <Td className="space-y-1 text-sm">
                    {f.settled ? <Badge tone="green">Đã quyết toán</Badge> : <Badge tone="orange">Tạm tính</Badge>}
                    {f.pendingAmount > 0 && <div className="text-xs text-muted">Chờ duyệt {formatVnd(f.pendingAmount)}</div>}
                  </Td>
                </tr>
              ))}
              <tr className="border-t border-line font-semibold">
                <Td colSpan={2}>Cộng</Td>
                <Td className="num text-right">{formatVnd(sum((r) => r.c.budget?.settledRevenue ?? r.c.value))}</Td>
                <Td className="num text-right">{formatVnd(sum((r) => r.f.budgetSpend))}</Td>
                <Td className="num text-right">{formatVnd(sum((r) => r.f.actualSpend))}</Td>
                <Td />
                <Td className="num text-right">{formatVnd(sum((r) => r.f.plan.contribution))}</Td>
                <Td className="num text-right">{formatVnd(sum((r) => r.f.actual.contribution))}</Td>
                <Td colSpan={2} />
              </tr>
            </tbody>
          </Table>
        ) : (
          <EmptyState title="Chưa có công trình">Công trình xuất hiện ở đây khi hợp đồng có mã công trình được ký.</EmptyState>
        )}
        <p className="mt-2 text-xs text-muted">Vượt = (thực tế - kế hoạch) / kế hoạch chi phí trực tiếp; từ {OVERRUN_REPORT_PERCENT}% phải báo cáo Giám đốc bằng văn bản (QT-KT-01 mục 4). Công trình chưa quyết toán là số tạm tính.</p>
      </Card>
    </>
  )
}
