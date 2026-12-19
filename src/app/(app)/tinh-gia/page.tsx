import Link from 'next/link'
import type { Prisma } from '@prisma/client'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can, quickPriceScope } from '@/lib/permissions'
import { getCompany } from '@/lib/settings'
import { Badge, ButtonLink, Card, EmptyState, Notice, PageHeader, Table, Td, Th } from '@/components/ui'
import { Input } from '@/components/form'
import { formatDate } from '@/lib/rules/dates'
import { formatVnd } from '@/lib/rules/money'
import { computeQuickPrice } from '@/lib/queries/quick-price'

export const metadata = { title: 'Tính giá nhanh' }

export default async function QuickPricesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser()
  const sp = await searchParams
  const q = sp.q?.trim()
  const filters: Prisma.QuickPriceWhereInput[] = [quickPriceScope(user)]
  if (q) filters.push({ OR: [{ title: { contains: q, mode: 'insensitive' } }, { number: { contains: q } }, { customerName: { contains: q, mode: 'insensitive' } }, { customer: { name: { contains: q, mode: 'insensitive' } } }] })
  const [company, rows] = await Promise.all([
    getCompany(),
    prisma.quickPrice.findMany({
      where: { AND: filters },
      orderBy: [{ year: 'desc' }, { seq: 'desc' }],
      take: 200,
      include: { segment: true, customer: { select: { name: true } }, quote: { select: { id: true, number: true } }, createdBy: { select: { name: true } }, lines: true },
    }),
  ])
  return (
    <>
      <PageHeader
        title="Tính giá nhanh"
        description="Dành cho người không chuyên lập dự toán: nhập tay chi phí sơ bộ, phần mềm tính giá vốn, giá sàn, giá khuyến nghị (chưa và gồm VAT) theo biên lợi nhuận của từng mảng trong QT-KD-01, kèm cảnh báo. Dự toán chính thức theo định mức Nhà nước lập tại Dự toán theo định mức."
        actions={can.quickPrice(user) ? <ButtonLink href="/tinh-gia/moi">+ Phiếu tính giá</ButtonLink> : undefined}
      />
      <div className="mb-4">
        <Notice tone="indigo">Giá khuyến nghị chỉ là căn cứ tham khảo để lập báo giá. Báo giá lập từ phiếu vẫn qua bước duyệt theo QT-KD-01.</Notice>
      </div>
      <form className="mb-4 flex flex-wrap items-center gap-2" action="/tinh-gia">
        <Input name="q" defaultValue={q ?? ''} placeholder="Tìm số phiếu, công trình, khách hàng" aria-label="Tìm phiếu tính giá" className="max-w-sm" />
      </form>
      <Card title={`${rows.length} phiếu tính giá`}>
        {rows.length ? (
          <Table>
            <thead>
              <tr><Th>Số</Th><Th>Công trình, đơn hàng</Th><Th>Ngày lập</Th><Th className="text-right">Giá vốn</Th><Th className="text-right">Giá khuyến nghị (chưa VAT)</Th><Th>Báo giá</Th><Th>Người lập</Th></tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const r = computeQuickPrice(p, company)
                return (
                  <tr key={p.id} className="border-t border-line align-top">
                    <Td><Link href={`/tinh-gia/${p.id}`} className="font-semibold text-brand hover:underline">{p.number}</Link></Td>
                    <Td>
                      <div className="font-medium">{p.title}</div>
                      <div className="text-xs text-muted">{[p.segment.name, p.customer?.name ?? p.customerName, p.location].filter(Boolean).join(' · ')}</div>
                    </Td>
                    <Td className="text-sm">{formatDate(p.priceDate)}</Td>
                    <Td className="num text-right">{r.cost ? formatVnd(r.cost) : '-'}</Td>
                    <Td className="num text-right">{r.recommended ? formatVnd(r.recommended.price) : <Badge tone="amber">Chưa đủ số liệu</Badge>}</Td>
                    <Td className="text-sm">{p.quote ? <Link href={`/bao-gia/${p.quote.id}`} className="text-brand hover:underline">{p.quote.number}</Link> : '-'}</Td>
                    <Td className="text-sm">{p.createdBy.name}</Td>
                  </tr>
                )
              })}
            </tbody>
          </Table>
        ) : (
          <EmptyState title="Chưa có phiếu tính giá">Bấm "+ Phiếu tính giá", nhập tên công trình và các khoản chi phí sơ bộ.</EmptyState>
        )}
      </Card>
    </>
  )
}
