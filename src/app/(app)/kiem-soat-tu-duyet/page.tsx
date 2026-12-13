import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { Card, EmptyState, PageHeader, Table, Td, Th } from '@/components/ui'
import { Input } from '@/components/form'
import { formatVnd } from '@/lib/rules/money'
import { dateOnlyToInstant, formatDate, formatDateTime, startOfMonth, todayVN } from '@/lib/rules/dates'
import { selfApprovalMonth } from '@/lib/rules/self-approval'
import { CONTRACT_TYPE_SHORT, SIGNER_LABEL } from '@/lib/labels'

export const metadata = { title: 'Kiểm soát tự lập, tự duyệt' }

/**
 * Giai đoạn chưa bổ nhiệm PGĐ (NQ 01/2026/NQ-HĐTV Điều 3a), Giám đốc vừa lập vừa duyệt báo giá, hợp đồng dưới hạn mức.
 * Quyết định của Giám đốc ngày 13/12/2026: giữ cơ chế này, có danh sách hằng tháng để Chủ tịch HĐTV xem.
 * Khoản chi do Giám đốc đề xuất hoặc có lợi ích của Giám đốc vẫn do Chủ tịch HĐTV phê duyệt (Quy chế tài chính Điều 8).
 */
export default async function SelfApprovalPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser()
  if (!can.viewSelfApproval(user)) notFound()
  const sp = await searchParams
  const { from, to, value } = selfApprovalMonth(sp.thang, startOfMonth(todayVN()))
  const range = { gte: dateOnlyToInstant(from), lt: dateOnlyToInstant(to) }

  const [quotes, contracts] = await Promise.all([
    prisma.quote.findMany({
      where: { approvedAt: range, approvedById: { not: null } },
      orderBy: { approvedAt: 'asc' },
      include: { customer: { select: { name: true } }, createdBy: { select: { id: true, name: true } }, approvedBy: { select: { id: true, name: true } } },
    }),
    prisma.contract.findMany({
      where: { approvedAt: range, approvedById: { not: null } },
      orderBy: { approvedAt: 'asc' },
      include: { customer: { select: { name: true } }, approvedBy: { select: { id: true, name: true } } },
    }),
  ])
  const selfQuotes = quotes.filter((q) => q.createdById === q.approvedById)
  const selfContracts = contracts.filter((c) => c.createdById === c.approvedById)
  const sum = (xs: Array<{ total: number }>) => xs.reduce((s, x) => s + x.total, 0)

  return (
    <>
      <PageHeader
        title="Kiểm soát tự lập, tự duyệt"
        description="Báo giá, hợp đồng do cùng một người lập và phê duyệt trong tháng. Danh sách gửi Chủ tịch HĐTV xem hằng tháng (chưa bổ nhiệm PGĐ, Giám đốc trực tiếp lập và duyệt)."
      />
      <Card>
        <form method="get" className="flex flex-wrap items-end gap-3">
          <label className="text-sm">
            <span className="mb-1 block font-semibold">Tháng</span>
            <Input name="thang" type="month" defaultValue={value} />
          </label>
          <button className="rounded-xl border border-line bg-white px-4 py-2 text-sm font-semibold hover:bg-zinc-50">Xem</button>
          <Link href={`/in/tu-duyet/${value}`} target="_blank" className="rounded-xl border border-line bg-white px-4 py-2 text-sm font-semibold hover:bg-zinc-50">In danh sách</Link>
        </form>
        <p className="mt-3 text-sm text-muted">
          Tháng {value.slice(5)}/{value.slice(0, 4)}: {selfQuotes.length}/{quotes.length} báo giá đã duyệt và {selfContracts.length}/{contracts.length} hợp đồng đã ký do người lập tự duyệt.
        </p>
      </Card>

      <Card title={`Báo giá tự lập, tự duyệt (${selfQuotes.length})`} className="mt-6">
        {selfQuotes.length === 0 ? (
          <EmptyState title="Không có báo giá tự duyệt trong tháng" />
        ) : (
          <Table>
            <thead>
              <tr><Th>Số báo giá</Th><Th>Khách hàng</Th><Th>Người lập, duyệt</Th><Th>Thời điểm duyệt</Th><Th className="text-right">Biên sau MG</Th><Th className="text-right">Giá trị gồm VAT</Th></tr>
            </thead>
            <tbody>
              {selfQuotes.map((q) => (
                <tr key={q.id}>
                  <Td><Link href={`/bao-gia/${q.id}`} className="num font-semibold hover:text-brand">{q.number}</Link></Td>
                  <Td>{q.customer.name}</Td>
                  <Td>{q.approvedBy?.name}</Td>
                  <Td className="whitespace-nowrap">{formatDateTime(q.approvedAt)}</Td>
                  <Td className="num text-right">{q.marginAfterBroker}%</Td>
                  <Td className="num text-right">{formatVnd(q.total)}</Td>
                </tr>
              ))}
              <tr className="font-semibold"><Td colSpan={5}>Cộng</Td><Td className="num text-right">{formatVnd(sum(selfQuotes))}</Td></tr>
            </tbody>
          </Table>
        )}
      </Card>

      <Card title={`Hợp đồng tự lập, tự duyệt (${selfContracts.length})`} className="mt-6">
        {selfContracts.length === 0 ? (
          <EmptyState title="Không có hợp đồng tự duyệt trong tháng" />
        ) : (
          <Table>
            <thead>
              <tr><Th>Số hợp đồng</Th><Th>Khách hàng, nội dung</Th><Th>Cấp ký</Th><Th>Ngày ký</Th><Th className="text-right">Giá trị gồm VAT</Th></tr>
            </thead>
            <tbody>
              {selfContracts.map((c) => (
                <tr key={c.id}>
                  <Td><Link href={`/hop-dong/${c.id}`} className="num font-semibold hover:text-brand">{c.number}</Link></Td>
                  <Td>{c.customer.name}<div className="text-xs text-muted">{CONTRACT_TYPE_SHORT[c.type]} · {c.title}</div></Td>
                  <Td>{SIGNER_LABEL[c.signerLevel]}</Td>
                  <Td className="whitespace-nowrap">{formatDate(c.signDate)}</Td>
                  <Td className="num text-right">{formatVnd(c.total)}</Td>
                </tr>
              ))}
              <tr className="font-semibold"><Td colSpan={4}>Cộng</Td><Td className="num text-right">{formatVnd(sum(selfContracts))}</Td></tr>
            </tbody>
          </Table>
        )}
      </Card>
    </>
  )
}
