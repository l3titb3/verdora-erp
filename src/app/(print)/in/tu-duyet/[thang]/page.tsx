import { notFound } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { getCompany } from '@/lib/settings'
import { DocFooter, DocHeader, DocTable, Signatures } from '@/components/doc-header'
import { formatVnd } from '@/lib/rules/money'
import { dateOnlyToInstant, formatDate, startOfMonth, todayVN } from '@/lib/rules/dates'
import { selfApprovalMonth } from '@/lib/rules/self-approval'
import { CONTRACT_TYPE_SHORT } from '@/lib/labels'

export const metadata = { title: 'Danh sách tự lập, tự duyệt' }

/** Danh sách báo giá, hợp đồng Giám đốc tự lập, tự duyệt trong tháng gửi Chủ tịch HĐTV (quyết định của Giám đốc ngày 13/12/2026) */
export default async function PrintSelfApproval({ params }: { params: Promise<{ thang: string }> }) {
  const user = await requireUser()
  if (!can.viewSelfApproval(user)) notFound()
  const { thang } = await params
  const today = todayVN()
  const { from, to, value } = selfApprovalMonth(thang, startOfMonth(today))
  const range = { gte: dateOnlyToInstant(from), lt: dateOnlyToInstant(to) }
  const [company, quotes, contracts] = await Promise.all([
    getCompany(),
    prisma.quote.findMany({ where: { approvedAt: range, approvedById: { not: null } }, orderBy: { approvedAt: 'asc' }, include: { customer: { select: { name: true } }, approvedBy: { select: { name: true } } } }),
    prisma.contract.findMany({ where: { approvedAt: range, approvedById: { not: null } }, orderBy: { approvedAt: 'asc' }, include: { customer: { select: { name: true } }, approvedBy: { select: { name: true } } } }),
  ])
  const rows = [
    ...quotes.filter((q) => q.createdById === q.approvedById).map((q) => ({ kind: 'Báo giá', no: q.number, date: q.quoteDate, customer: q.customer.name, text: q.title ?? '', by: q.approvedBy?.name ?? '', total: q.total })),
    ...contracts.filter((c) => c.createdById === c.approvedById).map((c) => ({ kind: `Hợp đồng ${CONTRACT_TYPE_SHORT[c.type]}`, no: c.number, date: c.signDate, customer: c.customer.name, text: c.title, by: c.approvedBy?.name ?? '', total: c.total })),
  ]
  const [y, m] = value.split('-')
  return (
    <>
      <DocHeader company={company} date={today} />
      <h1 className="mt-4 text-center text-[18px] font-bold">DANH SÁCH BÁO GIÁ, HỢP ĐỒNG TỰ LẬP, TỰ DUYỆT</h1>
      <p className="text-center italic">Tháng {m} năm {y}</p>
      <p className="mt-3">Kính gửi: Chủ tịch Hội đồng thành viên {company.chairman ? `- Ông ${company.chairman}` : ''}.</p>
      <p>Trong giai đoạn chưa bổ nhiệm Phó Giám đốc, Giám đốc trực tiếp lập và phê duyệt các báo giá, hợp đồng dưới hạn mức. Danh sách trong tháng như sau:</p>
      <DocTable>
        <thead>
          <tr><th>STT</th><th>Loại</th><th>Số</th><th>Ngày</th><th>Khách hàng, nội dung</th><th>Người lập, duyệt</th><th>Giá trị gồm VAT (đồng)</th></tr>
        </thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={7} className="text-center italic">Không phát sinh</td></tr>}
          {rows.map((r, i) => (
            <tr key={r.no}>
              <td className="text-center">{i + 1}</td><td>{r.kind}</td><td>{r.no}</td><td>{formatDate(r.date)}</td>
              <td>{r.customer}{r.text ? ` - ${r.text}` : ''}</td><td>{r.by}</td><td className="text-right">{formatVnd(r.total)}</td>
            </tr>
          ))}
          <tr className="font-bold"><td colSpan={6}>Cộng</td><td className="text-right">{formatVnd(rows.reduce((s, r) => s + r.total, 0))}</td></tr>
        </tbody>
      </DocTable>
      <Signatures left={{ title: 'CHỦ TỊCH HĐTV', note: '(Đã xem)', name: company.chairman ?? undefined }} right={{ title: 'GIÁM ĐỐC', name: company.director }} />
      <DocFooter code="Nội bộ" title="Danh sách tự lập, tự duyệt gửi Chủ tịch HĐTV" />
    </>
  )
}
