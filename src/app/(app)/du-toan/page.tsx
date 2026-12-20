import Link from 'next/link'
import type { Prisma } from '@prisma/client'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can, estimateScope } from '@/lib/permissions'
import { Badge, ButtonLink, Card, EmptyState, Notice, PageHeader, Table, Td, Th } from '@/components/ui'
import { Input } from '@/components/form'
import { formatDate } from '@/lib/rules/dates'
import { formatVnd } from '@/lib/rules/money'
import { estimateTotals } from '@/lib/rules/estimate'
import { ESTIMATE_STATUS_LABEL, ESTIMATE_STATUS_TONE } from '@/lib/labels'
import { estimateNumberLabel } from '@/lib/queries/estimate'

export const metadata = { title: 'Dự toán theo định mức' }

export default async function EstimatesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser()
  const sp = await searchParams
  const q = sp.q?.trim()
  const filters: Prisma.EstimateWhereInput[] = [estimateScope(user)]
  if (q) filters.push({ OR: [{ title: { contains: q, mode: 'insensitive' } }, { number: { contains: q } }, { location: { contains: q, mode: 'insensitive' } }] })
  if (sp.loc === 'luu-tru') filters.push({ archivedAt: { not: null } })
  else if (sp.loc !== 'tat-ca') filters.push({ status: { not: 'THAY_THE' } }, { archivedAt: null })
  const rows = await prisma.estimate.findMany({
    where: { AND: filters },
    orderBy: [{ year: 'desc' }, { seq: 'desc' }, { version: 'desc' }],
    take: 200,
    include: {
      createdBy: { select: { name: true } },
      lines: { select: { amountVl: true, amountNc: true, amountM: true } },
      opportunity: { select: { customer: { select: { name: true } } } },
      contract: { select: { number: true } },
    },
  })
  return (
    <>
      <PageHeader
        title="Dự toán theo định mức, đơn giá"
        description="Lập dự toán chi phí xây dựng theo TT 36/2026/TT-BXD (phương pháp, tỷ lệ chi phí), TT 38/2026/TT-BXD (định mức) và bảng giá nhân công, ca máy, vật liệu do Sở Xây dựng Khánh Hòa công bố; cây, cỏ lấy theo báo giá nhà cung cấp."
        actions={
          <div className="flex gap-2">
            <ButtonLink href="/du-toan/danh-muc" variant="secondary">Định mức, bảng giá</ButtonLink>
            {can.estimate(user) && <ButtonLink href="/du-toan/moi">+ Dự toán</ButtonLink>}
          </div>
        }
      />
      <div className="mb-4">
        <Notice tone="indigo">
          Chỉ dùng định mức và bảng giá đã được Giám đốc duyệt. Đơn giá, thành tiền làm tròn đến đồng ở từng dòng; khối lượng 4 chữ số thập phân. Dự toán đã duyệt muốn sửa thì tạo phiên bản mới.
        </Notice>
      </div>
      <form className="mb-4 flex flex-wrap items-center gap-2" action="/du-toan">
        <Input name="q" defaultValue={q ?? ''} placeholder="Tìm số dự toán, tên công trình, địa điểm" aria-label="Tìm dự toán" className="max-w-sm" />
        <Link href="/du-toan" className="text-sm text-muted hover:text-brand">Đang dùng</Link>
        <Link href="/du-toan?loc=luu-tru" className="text-sm text-muted hover:text-brand">Đã lưu trữ</Link>
        <Link href="/du-toan?loc=tat-ca" className="text-sm text-muted hover:text-brand">Tất cả phiên bản</Link>
      </form>
      <Card title={`${rows.length} dự toán`}>
        {rows.length ? (
          <Table>
            <thead>
              <tr><Th>Số</Th><Th>Công trình</Th><Th>Ngày lập</Th><Th className="text-right">Tổng cộng (gồm VAT)</Th><Th>Trạng thái</Th><Th>Người lập</Th></tr>
            </thead>
            <tbody>
              {rows.map((e) => {
                const t = estimateTotals(e.lines, { overheadBase: e.overheadBase === 'NC' ? 'NC' : 'T', overheadRate: e.overheadRate, undefinedRate: e.undefinedRate, profitRate: e.profitRate, campRate: e.campRate, vatRate: e.vatRate })
                return (
                  <tr key={e.id} className="border-t border-line align-top">
                    <Td><Link href={`/du-toan/${e.id}`} className="font-semibold text-brand hover:underline">{estimateNumberLabel(e)}</Link></Td>
                    <Td>
                      <div className="font-medium">{e.title}</div>
                      <div className="text-xs text-muted">{[e.projectName, e.item, e.location, e.opportunity?.customer.name, e.contract ? `HĐ ${e.contract.number}` : null].filter(Boolean).join(' · ')}</div>
                    </Td>
                    <Td className="text-sm">{formatDate(e.estimateDate)}</Td>
                    <Td className="num text-right">{formatVnd(t.total)}</Td>
                    <Td>
                      <Badge tone={ESTIMATE_STATUS_TONE[e.status] ?? 'gray'}>{ESTIMATE_STATUS_LABEL[e.status] ?? e.status}</Badge>
                      {e.archivedAt && <div className="mt-1"><Badge tone="gray">Đã lưu trữ</Badge></div>}
                    </Td>
                    <Td className="text-sm">{e.createdBy.name}</Td>
                  </tr>
                )
              })}
            </tbody>
          </Table>
        ) : (
          <EmptyState title="Chưa có dự toán">Lập dự toán tại "+ Dự toán" sau khi định mức và bảng giá đã được duyệt.</EmptyState>
        )}
      </Card>
    </>
  )
}
