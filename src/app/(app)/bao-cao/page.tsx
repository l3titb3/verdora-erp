import Link from 'next/link'
import { requireUser } from '@/lib/auth'
import { buildReport } from '@/lib/queries/report'
import { reportTitle } from '@/lib/report-format'
import { formatDate, todayVN } from '@/lib/rules/dates'
import { formatPercent, formatVnd } from '@/lib/rules/money'
import { parsePeriod, shiftPeriod, type ReportKind } from '@/lib/rules/report-period'
import type { XlsxCell, XlsxStyle } from '@/lib/xlsx'
import { buttonClass, Card, PageHeader, Table, Td, Th } from '@/components/ui'
import { cn } from '@/lib/cn'

export const metadata = { title: 'Báo cáo tuần, tháng' }

function show(v: XlsxCell, style: XlsxStyle): string {
  if (v === null || v === undefined || v === '') return style === 'text' ? '' : '-'
  if (typeof v !== 'number') return v
  if (style === 'percent') return formatPercent(v)
  if (style === 'int') return new Intl.NumberFormat('vi-VN').format(v)
  return formatVnd(v)
}

/** Báo cáo tuần (giao ban thứ Hai) và báo cáo tháng (trước ngày 03 tháng sau) theo 01.1, 01.2 */
export default async function ReportPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser()
  const sp = await searchParams
  const kind: ReportKind = sp.loai === 'thang' ? 'thang' : 'tuan'
  const today = todayVN()
  const period = parsePeriod(kind, sp.ky, today)
  const report = await buildReport(user, period)
  const prev = shiftPeriod(period, -1)
  const next = shiftPeriod(period, 1)
  const href = (k: ReportKind, key?: string) => `/bao-cao?loai=${k}${key ? `&ky=${key}` : ''}`

  return (
    <>
      <PageHeader
        title="Báo cáo tuần, tháng"
        description="Doanh số, khách hàng tiềm năng, công nợ, tiến độ công trình (01.2 Quy chế tổ chức và hoạt động). Báo cáo tuần dùng cho giao ban 07h00 thứ Hai; báo cáo tháng nộp trước ngày 03 tháng sau (01.1)."
        actions={
          <a href={`/bao-cao/xuat?loai=${kind}&ky=${period.key}`} className={cn(buttonClass('primary'), 'whitespace-nowrap')} download>
            Tải Excel
          </a>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {(['tuan', 'thang'] as const).map((k) => (
          <Link key={k} href={href(k)} className={cn(buttonClass(k === kind ? 'primary' : 'secondary', 'sm'))}>
            {k === 'tuan' ? 'Báo cáo tuần' : 'Báo cáo tháng'}
          </Link>
        ))}
        <span className="mx-2 h-5 w-px bg-line" />
        <Link href={href(kind, prev.key)} className={buttonClass('ghost', 'sm')}>← {prev.label}</Link>
        <span className="text-sm font-semibold text-ink">{period.label}</span>
        {next.start <= today && <Link href={href(kind, next.key)} className={buttonClass('ghost', 'sm')}>{next.label} →</Link>}
      </div>
      <p className="mb-4 text-sm text-muted">
        {reportTitle(period)} · Hạn báo cáo {formatDate(period.deadline)} · Phạm vi: {report.scope}
        {period.end >= today ? ' · Kỳ chưa kết thúc, số liệu tính đến hôm nay.' : ''}
      </p>
      <div className="space-y-6">
        {report.sheets.map((s) => (
          <Card key={s.name} title={s.title}>
            <div className="space-y-6">
              {s.blocks.map((b) => (
                <div key={b.title}>
                  <h3 className="mb-2 text-sm font-semibold text-ink">{b.title}</h3>
                  {b.rows.length ? (
                    <Table>
                      <thead>
                        <tr>{b.columns.map((c) => <Th key={c.header} className={c.style === 'text' ? '' : 'text-right'}>{c.header}</Th>)}</tr>
                      </thead>
                      <tbody>
                        {b.rows.map((r, i) => (
                          <tr key={i} className="border-t border-line">
                            {b.columns.map((c, j) => <Td key={j} className={c.style === 'text' ? 'text-sm' : 'num text-right'}>{show(r[j], c.style)}</Td>)}
                          </tr>
                        ))}
                        {b.total && (
                          <tr className="border-t border-line bg-page font-semibold">
                            {b.columns.map((c, j) => <Td key={j} className={c.style === 'text' ? '' : 'num text-right'}>{show(b.total![j], c.style)}</Td>)}
                          </tr>
                        )}
                      </tbody>
                    </Table>
                  ) : (
                    <p className="text-sm text-muted">{b.empty ?? 'Không có số liệu.'}</p>
                  )}
                  {b.note && <p className="mt-2 text-xs text-muted">{b.note}</p>}
                </div>
              ))}
            </div>
          </Card>
        ))}
      </div>
    </>
  )
}
