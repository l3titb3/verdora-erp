import Link from 'next/link'
import { requireUser } from '@/lib/auth'
import { projectComparison } from '@/lib/queries/project-comparison'
import { estimateNumberLabel } from '@/lib/queries/estimate'
import { Badge, Card, DescList, Notice, PageHeader, Table, Td, Th, buttonClass } from '@/components/ui'
import { cn } from '@/lib/cn'
import { formatPercent, formatVnd } from '@/lib/rules/money'
import { COST_CATEGORY_LABEL } from '@/lib/rules/settlement'

export const metadata = { title: 'So sánh dự toán với chi phí thực tế' }

const q4 = (n: number | null) => (n === null ? '-' : n.toLocaleString('vi-VN', { maximumFractionDigits: 4 }))
const money = (n: number | null) => (n === null ? '-' : formatVnd(n))
const pct = (n: number | null) => (n === null ? '-' : formatPercent(n, 1))

/** Giai đoạn 3: so sánh dự toán định mức, dự toán công trình với chi phí thực tế; lãi lỗ công trình */
export default async function ProjectComparisonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireUser()
  const { c, company, finance, estimate, totals, categories, lines } = await projectComparison(user, id)
  const header = (
    <PageHeader
      title={`So sánh dự toán với chi phí thực tế${c.projectCode ? ` - ${c.projectCode}` : ''}`}
      back={{ href: `/hop-dong/${id}`, label: `Hợp đồng ${c.number}` }}
      description={`${c.title} · ${c.customer.name}`}
      actions={finance ? <a className={buttonClass('secondary', 'sm')} href={`/cong-trinh/${id}/so-sanh/xuat`}>Xuất Excel</a> : undefined}
    />
  )
  if (!finance || !categories) {
    return (
      <>
        {header}
        <Notice tone="amber">Chỉ so sánh với hợp đồng có mã công trình, đã ký.</Notice>
      </>
    )
  }
  const f = finance
  const profitRow = (label: string, p: number | null, a: number, opts: { bold?: boolean; costLike?: boolean } = {}) => {
    const diff = p === null ? null : a - p
    const bad = diff !== null && (opts.costLike ? diff > 0 : diff < 0)
    return (
      <tr className={cn('border-t border-line', opts.bold && 'font-semibold')}>
        <Td>{label}</Td>
        <Td className="num text-right">{money(p)}</Td>
        <Td className="num text-right">{formatVnd(a)}</Td>
        <Td className={cn('num text-right', bad ? 'text-red-700' : 'text-muted')}>{money(diff)}</Td>
      </tr>
    )
  }

  return (
    <>
      {header}
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card title="Lãi lỗ công trình" badge={f.settled ? <Badge tone="green">Đã quyết toán</Badge> : <Badge tone="orange">Tạm tính, chưa quyết toán</Badge>}>
            <Table>
              <thead><tr><Th>Chỉ tiêu</Th><Th className="text-right">Kế hoạch</Th><Th className="text-right">Thực tế</Th><Th className="text-right">Chênh lệch</Th></tr></thead>
              <tbody>
                {profitRow('Doanh thu thuần, chưa VAT', c.value, c.budget?.settledRevenue ?? c.value)}
                {profitRow('Chi phí trực tiếp', f.budgetSpend, f.actualSpend, { costLike: true })}
                {profitRow('Dự phòng bảo hành 3%', f.plan.reserve, f.actual.reserve, { costLike: true })}
                {profitRow('Chi phí môi giới', c.brokerFee, c.brokerFee, { costLike: true })}
                {profitRow('Lợi nhuận gộp', f.plan.gross, f.actual.gross, { bold: true })}
                {profitRow(`Chi phí chung tạm tính ${formatPercent(company.overheadRate, 0)} doanh thu`, f.plan.overhead, f.actual.overhead, { costLike: true })}
                {profitRow('Lợi nhuận đóng góp (LNĐG)', f.plan.contribution, f.actual.contribution, { bold: true })}
                <tr className="border-t border-line"><Td>Biên LNĐG</Td><Td className="num text-right">{pct(f.plan.margin)}</Td><Td className="num text-right">{pct(f.actual.margin)}</Td><Td /></tr>
              </tbody>
            </Table>
            <p className="mt-2 text-xs text-muted">
              Kế hoạch: {f.budgetSource}. Thực tế: chi phí đã duyệt{f.pendingAmount ? `; còn ${formatVnd(f.pendingAmount)} đồng chờ Giám đốc duyệt chưa tính` : ''}. Cách tính theo Quy chế 05.1 Điều 3, 5 (như thẻ dự toán - quyết toán ở hợp đồng).
              {f.actual.contribution < 0 && <b className="text-red-700"> Công trình đang lỗ theo chi phí thực tế.</b>}
            </p>
          </Card>

          <Card title="So sánh theo khoản mục chi phí trực tiếp">
            <Table>
              <thead>
                <tr><Th>Khoản mục</Th><Th className="text-right">Dự toán định mức</Th><Th className="text-right">Dự toán công trình</Th><Th className="text-right">Thực tế đã duyệt</Th><Th className="text-right">Chênh lệch</Th><Th className="text-right">%</Th></tr>
              </thead>
              <tbody>
                {categories.map((r) => (
                  <tr key={r.category} className="border-t border-line">
                    <Td>{COST_CATEGORY_LABEL[r.category]}</Td>
                    <Td className="num text-right">{money(r.estimate)}</Td>
                    <Td className="num text-right">{money(r.budget)}</Td>
                    <Td className="num text-right">{formatVnd(r.actual)}</Td>
                    <Td className={cn('num text-right', (r.diff ?? 0) > 0 && 'text-red-700')}>{money(r.diff)}</Td>
                    <Td className="num text-right">{pct(r.percent)}</Td>
                  </tr>
                ))}
                <tr className="border-t border-line font-semibold">
                  <Td>Cộng</Td>
                  <Td className="num text-right">{money(totals ? totals.direct : null)}</Td>
                  <Td className="num text-right">{money(c.budget ? f.budgetSpend : null)}</Td>
                  <Td className="num text-right">{formatVnd(f.actualSpend)}</Td>
                  <Td className={cn('num text-right', f.actualSpend - (c.budget ? f.budgetSpend : (totals?.direct ?? 0)) > 0 && 'text-red-700')}>{c.budget || totals ? formatVnd(f.actualSpend - (c.budget ? f.budgetSpend : totals!.direct)) : '-'}</Td>
                  <Td />
                </tr>
              </tbody>
            </Table>
            <p className="mt-2 text-xs text-muted">Chênh lệch = thực tế - dự toán công trình (chưa lập thì so với dự toán định mức); số dương là vượt. Chi phí trực tiếp khác không có trong dự toán định mức.</p>
          </Card>

          <Card title="So sánh theo dòng công tác">
            {lines ? (
              <>
                <Table>
                  <thead>
                    <tr><Th>STT</Th><Th>Mã hiệu</Th><Th>Công tác</Th><Th>ĐVT</Th><Th className="text-right">KL dự toán</Th><Th className="text-right">KL thực tế</Th><Th className="text-right">Dự toán</Th><Th className="text-right">Thực tế</Th><Th className="text-right">Chênh lệch</Th></tr>
                  </thead>
                  <tbody>
                    {lines.rows.map((r, i) => (
                      <tr key={r.id} className="border-t border-line align-top">
                        <Td>{i + 1}</Td>
                        <Td>{r.code}</Td>
                        <Td>{r.name}{r.section && <div className="text-xs text-muted">{r.section}</div>}{r.costsWithoutQuantity > 0 && <div className="text-xs text-amber-700">{r.costsWithoutQuantity} khoản chưa ghi khối lượng</div>}</Td>
                        <Td>{r.unit}</Td>
                        <Td className="num text-right">{q4(r.quantity)}</Td>
                        <Td className={cn('num text-right', r.actualQuantity !== null && r.actualQuantity > r.quantity && 'text-red-700')}>{q4(r.actualQuantity)}</Td>
                        <Td className="num text-right">{formatVnd(r.amount)}</Td>
                        <Td className="num text-right">{r.costCount ? formatVnd(r.actualAmount) : '-'}</Td>
                        <Td className={cn('num text-right', r.costCount > 0 && r.diff > 0 && 'text-red-700')}>{r.costCount ? formatVnd(r.diff) : '-'}</Td>
                      </tr>
                    ))}
                    <tr className="border-t border-line font-semibold"><Td colSpan={7}>Chi phí đã gắn dòng</Td><Td className="num text-right">{formatVnd(lines.tagged)}</Td><Td /></tr>
                    <tr className="border-t border-line"><Td colSpan={7}>Chi phí chưa gắn dòng</Td><Td className="num text-right">{formatVnd(lines.untagged)}</Td><Td /></tr>
                  </tbody>
                </Table>
                <p className="mt-2 text-xs text-muted">Dòng chưa có khoản chi gắn vào thì để trống phần thực tế (không hiểu là chưa chi). Gắn dòng khi ghi chi phí ở thẻ dự toán - quyết toán của hợp đồng.</p>
              </>
            ) : (
              <p className="text-sm text-muted">
                Chưa so sánh được theo dòng: cần đổ dự toán định mức đã duyệt vào dự toán công trình (nút &quot;Đổ chi phí vào dự toán công trình&quot; ở trang dự toán), sau đó gắn dòng khi ghi chi phí.
              </p>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <Card title="Thông tin">
            <DescList
              items={[
                ['Hợp đồng', <Link key="c" className="text-brand hover:underline" href={`/hop-dong/${id}`}>{c.number}</Link>],
                ['Giá trị chưa VAT', `${formatVnd(c.value)} đồng`],
                ['Mảng', c.segment.name],
                ['Dự toán định mức', estimate ? <Link key="e" className="text-brand hover:underline" href={`/du-toan/${estimate.id}`}>{estimateNumberLabel(estimate)}</Link> : 'Chưa có dự toán đã duyệt'],
                ['Đã đổ vào dự toán công trình', c.budget?.estimateId && estimate && c.budget.estimateId === estimate.id ? 'Có' : 'Chưa'],
                ['GXDTT theo định mức', totals ? `${formatVnd(totals.beforeVat)} đồng` : '-'],
                ['Giá trị HĐ so với GXDTT', totals && totals.beforeVat > 0 ? `${formatVnd(c.value - totals.beforeVat)} đồng (${pct(((c.value - totals.beforeVat) / totals.beforeVat) * 100)})` : '-'],
              ]}
            />
          </Card>
        </div>
      </div>
    </>
  )
}
