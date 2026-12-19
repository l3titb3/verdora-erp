import Link from 'next/link'
import type { Prisma } from '@prisma/client'
import type { SessionUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can, estimateScope } from '@/lib/permissions'
import { Badge, Card, Table, Td, Th, buttonClass } from '@/components/ui'
import { estimateTotals } from '@/lib/rules/estimate'
import { formatDate } from '@/lib/rules/dates'
import { formatPercent, formatVnd } from '@/lib/rules/money'
import { ESTIMATE_STATUS_LABEL, ESTIMATE_STATUS_TONE } from '@/lib/labels'

/** Tổng hợp dự toán gọn (không tải chi tiết hao phí) */
async function listEstimates(user: SessionUser, where: Prisma.EstimateWhereInput) {
  const rows = await prisma.estimate.findMany({
    where: { AND: [where, estimateScope(user)] },
    orderBy: [{ year: 'desc' }, { seq: 'desc' }, { version: 'desc' }],
    include: { lines: { select: { amountVl: true, amountNc: true, amountM: true } } },
  })
  return rows.map((e) => ({
    e,
    totals: estimateTotals(e.lines, { overheadBase: e.overheadBase === 'NC' ? 'NC' : 'T', overheadRate: e.overheadRate, undefinedRate: e.undefinedRate, profitRate: e.profitRate, campRate: e.campRate, vatRate: e.vatRate }),
  }))
}

const label = (e: { number: string; version: number }) => (e.version > 1 ? `${e.number} (lần ${e.version})` : e.number)

/** Thẻ "Dự toán theo định mức" trên trang hợp đồng, cơ hội (giai đoạn 2: liên kết dự toán - báo giá - hợp đồng) */
export async function EstimateLinksCard({ user, where, newHref }: { user: SessionUser; where: Prisma.EstimateWhereInput; newHref?: string }) {
  const items = await listEstimates(user, where)
  if (!items.length && !can.estimate(user)) return null
  return (
    <Card title="Dự toán theo định mức" badge={newHref && can.estimate(user) ? <Link className={buttonClass('secondary', 'sm')} href={newHref}>Lập dự toán định mức</Link> : undefined}>
      {items.length ? (
        <Table>
          <thead>
            <tr><Th>Số</Th><Th>Ngày lập</Th><Th>Trạng thái</Th><Th className="text-right">Chi phí trực tiếp</Th><Th className="text-right">Tổng cộng (GXD + LT)</Th></tr>
          </thead>
          <tbody>
            {items.map(({ e, totals }) => (
              <tr key={e.id} className="border-t border-line">
                <Td><Link className="font-semibold text-brand hover:underline" href={`/du-toan/${e.id}`}>{label(e)}</Link><div className="text-xs text-muted">{e.title}</div></Td>
                <Td>{formatDate(e.estimateDate)}</Td>
                <Td><Badge tone={ESTIMATE_STATUS_TONE[e.status] ?? 'gray'}>{ESTIMATE_STATUS_LABEL[e.status] ?? e.status}</Badge></Td>
                <Td className="num text-right">{formatVnd(totals.direct)}</Td>
                <Td className="num text-right">{formatVnd(totals.total)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : (
        <p className="text-sm text-muted">Chưa có dự toán theo định mức.</p>
      )}
    </Card>
  )
}

/** Báo giá lập từ dự toán: so giá bán với chi phí theo định mức */
export async function QuoteEstimateCard({ user, quoteId, subtotal }: { user: SessionUser; quoteId: string; subtotal: number }) {
  const [item] = await listEstimates(user, { quoteId })
  if (!item) return null
  const { e, totals } = item
  const diff = subtotal - totals.beforeVat
  return (
    <Card title="Lập từ dự toán theo định mức">
      <p className="mb-2 text-sm">
        Dự toán <Link className="font-semibold text-brand hover:underline" href={`/du-toan/${e.id}`}>{label(e)}</Link> ({ESTIMATE_STATUS_LABEL[e.status] ?? e.status}).
      </p>
      <Table>
        <tbody>
          <tr className="border-t border-line"><Td>Giá bán trên báo giá (chưa VAT)</Td><Td className="num text-right">{formatVnd(subtotal)}</Td></tr>
          <tr className="border-t border-line"><Td>Chi phí trực tiếp theo định mức (T)</Td><Td className="num text-right">{formatVnd(totals.direct)}</Td></tr>
          <tr className="border-t border-line"><Td>Chi phí xây dựng trước thuế theo định mức (GXDTT)</Td><Td className="num text-right">{formatVnd(totals.beforeVat)}</Td></tr>
          <tr className="border-t border-line font-semibold">
            <Td>Giá bán so với GXDTT</Td>
            <Td className="num text-right">{formatVnd(diff)}{totals.beforeVat > 0 ? ` (${formatPercent((diff / totals.beforeVat) * 100, 1)})` : ''}</Td>
          </tr>
        </tbody>
      </Table>
      <p className="mt-2 text-xs text-muted">Giá bán thấp hơn GXDTT nghĩa là chào thấp hơn mức chi phí, thu nhập chịu thuế tính trước theo định mức Nhà nước.</p>
    </Card>
  )
}
