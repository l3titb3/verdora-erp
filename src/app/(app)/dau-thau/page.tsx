import Link from 'next/link'
import type { Prisma, TenderStatus } from '@prisma/client'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can, tenderScope } from '@/lib/permissions'
import { Badge, ButtonLink, Card, EmptyState, Notice, PageHeader, Table, Td, Th } from '@/components/ui'
import { TENDER_STATUS_TONE } from '@/components/tender-fields'
import { Input } from '@/components/form'
import { formatDate, formatDateTime, instantToDateOnly, todayVN } from '@/lib/rules/dates'
import { formatVnd } from '@/lib/rules/money'
import { hoursToClosing, TENDER_METHOD_LABEL, TENDER_STATUS_LABEL, tenderAlerts } from '@/lib/rules/tender'

export const metadata = { title: 'Theo dõi đấu thầu' }

const OPEN: TenderStatus[] = ['THEO_DOI', 'THAM_DU', 'DA_NOP']

function closingText(closingAt: Date | null, now: Date): string {
  const h = hoursToClosing(closingAt, now)
  if (h === null) return ''
  if (h <= 0) return 'Đã đóng thầu'
  if (h < 48) return `Còn ${Math.floor(h)} giờ`
  return `Còn ${Math.floor(h / 24)} ngày`
}

/** Sổ theo dõi gói thầu (QT-KD-02 bước 1) */
export default async function TendersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser()
  const sp = await searchParams
  const q = sp.q?.trim()
  const filters: Prisma.TenderWhereInput[] = [tenderScope(user)]
  if (q) filters.push({ OR: [{ name: { contains: q, mode: 'insensitive' } }, { inviter: { contains: q, mode: 'insensitive' } }, { noticeNo: { contains: q } }] })
  if (sp.loc !== 'tat-ca') filters.push({ status: { in: OPEN } })
  const tenders = await prisma.tender.findMany({
    where: { AND: filters },
    orderBy: [{ closingAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }],
    take: 200,
    include: { segment: { select: { name: true } }, owner: { select: { name: true } } },
  })
  const now = new Date()
  const today = todayVN(now)

  return (
    <>
      <PageHeader
        title="Theo dõi đấu thầu"
        description="Sổ theo dõi gói thầu theo Quy trình tham dự thầu QT-KD-02: theo dõi hằng ngày, đánh giá sơ bộ trong 02 ngày, Giám đốc quyết định tham dự, nộp hồ sơ, ghi kết quả và rút kinh nghiệm."
        actions={can.trackTenders(user) ? <ButtonLink href="/dau-thau/moi">+ Gói thầu</ButtonLink> : undefined}
      />
      <div className="mb-4">
        <Notice tone="indigo">
          Phòng Kinh doanh theo dõi hằng ngày thông báo mời thầu trên Hệ thống mạng đấu thầu quốc gia, báo đấu thầu; nhận thư mời thầu, yêu cầu báo giá (bước 1).
          Giám đốc phê duyệt giá dự thầu và nộp hồ sơ (bước 7). Lưu hồ sơ gói thầu, cả gói không trúng, để rút kinh nghiệm và làm hồ sơ năng lực (bước 10).
        </Notice>
      </div>
      <form className="mb-4 flex flex-wrap items-center gap-2" action="/dau-thau">
        <Input name="q" defaultValue={q ?? ''} placeholder="Tìm tên gói thầu, bên mời thầu, số thông báo" aria-label="Tìm gói thầu" className="max-w-sm" />
        <Link href="/dau-thau" className="text-sm text-muted hover:text-brand">Đang theo dõi</Link>
        <Link href="/dau-thau?loc=tat-ca" className="text-sm text-muted hover:text-brand">Tất cả</Link>
      </form>
      <Card title={`${tenders.length} gói thầu`}>
        {tenders.length ? (
          <Table>
            <thead>
              <tr><Th>Gói thầu</Th><Th>Bên mời thầu</Th><Th>Mảng</Th><Th className="text-right">Giá gói thầu</Th><Th>Đóng thầu</Th><Th>Trạng thái</Th><Th>Phụ trách</Th></tr>
            </thead>
            <tbody>
              {tenders.map((t) => {
                const alerts = tenderAlerts({ ...t, closingDate: t.closingAt ? instantToDateOnly(t.closingAt) : null }, today, now)
                return (
                  <tr key={t.id} className="border-t border-line align-top">
                    <Td>
                      <Link href={`/dau-thau/${t.id}`} className="font-semibold text-brand hover:underline">{t.name}</Link>
                      <div className="text-xs text-muted">{TENDER_METHOD_LABEL[t.method]}{t.noticeNo ? ` · ${t.noticeNo}` : ''}{t.stateFunded ? ' · Vốn nhà nước' : ''}</div>
                      {alerts.map((a) => <div key={a} className="text-xs font-medium text-red-700">{a}</div>)}
                    </Td>
                    <Td className="text-sm">{t.inviter}</Td>
                    <Td className="text-sm">{t.segment.name}</Td>
                    <Td className="num text-right">{t.packageValue != null ? formatVnd(t.packageValue) : '-'}</Td>
                    <Td className="text-sm">{t.closingAt ? <>{formatDateTime(t.closingAt)}{OPEN.includes(t.status) && t.status !== 'DA_NOP' && <div className="text-xs text-muted">{closingText(t.closingAt, now)}</div>}</> : '-'}</Td>
                    <Td><Badge tone={TENDER_STATUS_TONE[t.status]}>{TENDER_STATUS_LABEL[t.status]}</Badge>{t.resultDate && <div className="text-xs text-muted">{formatDate(t.resultDate)}</div>}</Td>
                    <Td className="text-sm">{t.owner?.name ?? '-'}</Td>
                  </tr>
                )
              })}
            </tbody>
          </Table>
        ) : (
          <EmptyState title="Chưa có gói thầu">Gói thầu xuất hiện ở đây sau khi ghi tại "+ Gói thầu".</EmptyState>
        )}
      </Card>
    </>
  )
}
