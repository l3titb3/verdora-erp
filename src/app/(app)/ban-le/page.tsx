import Link from 'next/link'
import type { Prisma } from '@prisma/client'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can, retailScope } from '@/lib/permissions'
import { getCompany } from '@/lib/settings'
import { Badge, ButtonLink, Card, EmptyState, Notice, PageHeader, Table, Td, Th } from '@/components/ui'
import { Input } from '@/components/form'
import { RETAIL_CHANNEL_LABEL } from '@/lib/labels'
import { formatDate } from '@/lib/rules/dates'
import { formatVnd } from '@/lib/rules/money'

export const metadata = { title: 'Bán lẻ' }

/** Đơn bán lẻ, Phiếu bảo hành cây, phản ánh bảo hành (QC-KD-02) */
export default async function RetailPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser()
  const sp = await searchParams
  const q = sp.q?.trim()
  const filters: Prisma.RetailOrderWhereInput[] = [retailScope(user)]
  if (q) filters.push({ OR: [{ customerName: { contains: q, mode: 'insensitive' } }, { phone: { contains: q } }, { number: { contains: q } }] })
  if (sp.loc === 'hoa-don') filters.push({ invoiceNo: null })
  if (sp.loc === 'bao-hanh') filters.push({ claims: { some: { status: { in: ['CHO_KIEM_TRA', 'CHO_DUYET'] } } } })
  const [company, orders, noInvoice, openClaims] = await Promise.all([
    getCompany(),
    prisma.retailOrder.findMany({
      where: { AND: filters },
      orderBy: [{ deliveryDate: 'desc' }, { seq: 'desc' }],
      take: 200,
      include: { seller: { select: { name: true } }, claims: { where: { status: { in: ['CHO_KIEM_TRA', 'CHO_DUYET'] } }, select: { status: true } } },
    }),
    prisma.retailOrder.count({ where: { AND: [retailScope(user), { invoiceNo: null }] } }),
    prisma.retailClaim.count({ where: { status: { in: ['CHO_KIEM_TRA', 'CHO_DUYET'] }, order: retailScope(user) } }),
  ])

  return (
    <>
      <PageHeader
        title="Bán lẻ"
        description="Bán cây, chậu, vật tư cho khách cá nhân, hộ gia đình tại vườn và online (Chính sách QC-KD-02). Không đổi trả vì lý do của khách hàng; bảo hành cây theo Điều 6."
        actions={can.sellRetail(user) ? <ButtonLink href="/ban-le/moi">+ Bán lẻ</ButtonLink> : undefined}
      />
      <div className="mb-4 space-y-2">
        <Notice tone="indigo">
          Bảo hành: cây bóng mát, cây cảnh lớn {company.retailWarrantyLargeDays} ngày; cây bụi, cây trang trí, cây để bàn, thảm cỏ {company.retailWarrantySmallDays} ngày; hoa, cây Tết theo mùa không bảo hành sống lâu dài.
          Lỗi giao hàng: khách báo trong 48 giờ, giao bù hoặc hoàn tiền.
        </Notice>
      </div>
      <form className="mb-4 flex flex-wrap items-center gap-2" action="/ban-le">
        <Input name="q" defaultValue={q ?? ''} placeholder="Tìm tên khách, số điện thoại, số phiếu" aria-label="Tìm đơn bán lẻ" className="max-w-sm" />
        <Link href="/ban-le" className="text-sm text-muted hover:text-brand">Tất cả</Link>
        <Link href="/ban-le?loc=hoa-don" className="text-sm text-muted hover:text-brand">Chưa ghi hóa đơn ({noInvoice})</Link>
        <Link href="/ban-le?loc=bao-hanh" className="text-sm text-muted hover:text-brand">Phản ánh đang xử lý ({openClaims})</Link>
      </form>
      <Card title={`${orders.length} đơn`}>
        {orders.length ? (
          <Table>
            <thead>
              <tr><Th>Số phiếu</Th><Th>Ngày giao</Th><Th>Khách hàng</Th><Th>Kênh</Th><Th className="text-right">Tổng thanh toán</Th><Th>Hóa đơn</Th><Th>Người bán</Th><Th>Phản ánh</Th></tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id} className="border-t border-line">
                  <Td><Link href={`/ban-le/${o.id}`} className="font-semibold text-brand hover:underline">{o.number}</Link></Td>
                  <Td>{formatDate(o.deliveryDate)}</Td>
                  <Td>{o.customerName}<div className="text-xs text-muted">{o.phone}</div></Td>
                  <Td className="text-sm">{RETAIL_CHANNEL_LABEL[o.channel]}</Td>
                  <Td className="num text-right">{formatVnd(o.total)}</Td>
                  <Td>{o.invoiceNo ?? <Badge tone="amber">Chưa ghi</Badge>}</Td>
                  <Td className="text-sm">{o.seller.name}</Td>
                  <Td>{o.claims.length ? <Badge tone="orange">{o.claims.length} đang xử lý</Badge> : ''}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <EmptyState title="Chưa có đơn bán lẻ">Đơn xuất hiện ở đây sau khi lập tại "+ Bán lẻ".</EmptyState>
        )}
      </Card>
    </>
  )
}
