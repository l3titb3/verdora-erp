import { notFound, redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { visibleContract } from '@/lib/queries/access'
import { contractBrokerStatus } from '@/lib/queries/brokerage'
import { prisma } from '@/lib/db'
import { DocFooter, DocHeader, DocTable, Signatures } from '@/components/doc-header'
import { formatVnd } from '@/lib/rules/money'
import { formatDate, todayVN } from '@/lib/rules/dates'

export const metadata = { title: 'Biên bản xác nhận kết quả môi giới' }

/** Biên bản xác nhận kết quả môi giới, phát triển khách hàng (mẫu kèm QĐ 11/2026/QĐ-VDR) */
export default async function PrintBrokerMinutesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireUser()
  if (!can.viewBrokerage(user)) redirect('/')
  await visibleContract(user, id)
  const st = await contractBrokerStatus(id)
  const { contract: c, registration: r, company } = st
  if (!r) notFound()
  const [customer, segment, advance] = await Promise.all([
    prisma.customer.findUniqueOrThrow({ where: { id: c.customerId } }),
    prisma.segment.findUniqueOrThrow({ where: { id: c.segmentId } }),
    prisma.receivable.findFirst({ where: { contractId: id, isAdvance: true }, include: { payments: { orderBy: { date: 'asc' }, take: 1 } } }),
  ])
  const firstPayout = c.brokerPayouts.find((p) => p.status !== 'HUY')
  const today = todayVN()

  return (
    <>
      <DocHeader company={company} date={today} />
      <h1 className="text-center text-xl font-bold">BIÊN BẢN XÁC NHẬN KẾT QUẢ MÔI GIỚI, PHÁT TRIỂN KHÁCH HÀNG</h1>
      <p className="text-center">Số: ...../{today.getUTCFullYear()}/BBMG/VDR</p>
      <p className="mt-3">
        Căn cứ {r.agreementNo ? `Hợp đồng môi giới số ${r.agreementNo}` : 'Hợp đồng môi giới số ................'} / Phiếu đăng ký khách hàng BM-KD-13 ngày {formatDate(r.registeredAt)}.
      </p>
      <DocTable>
        <thead><tr className="text-center"><th className="w-[42%]">Nội dung</th><th>Thông tin</th></tr></thead>
        <tbody>
          <tr><td>Người mang về / Bên môi giới</td><td>{r.name}</td></tr>
          <tr><td>Khách hàng</td><td>{customer.name}</td></tr>
          <tr><td>Hợp đồng số, ngày ký, mã công trình</td><td>{c.number}, {formatDate(c.signDate)}, {c.projectCode ?? 'chưa có mã'}</td></tr>
          <tr><td>Giá trị hợp đồng chưa VAT</td><td>{formatVnd(c.value)} đồng</td></tr>
          <tr><td>Mảng, mức chi áp dụng (%)</td><td>{segment.name}, {c.brokerRate.toLocaleString('vi-VN')}%</td></tr>
          <tr><td>Tổng khoản chi theo Quy chế</td><td>{formatVnd(c.brokerFee)} đồng</td></tr>
          <tr><td>Tiền đặt cọc đã nhận (ngày, số tiền)</td><td>{advance?.payments[0] ? `${formatDate(advance.payments[0].date)}, ` : ''}{formatVnd(st.deposit)} đồng</td></tr>
          <tr><td>Chi đợt 1 ({company.brokerFirstPct}%, không vượt {company.brokerDepositCap}% tiền cọc)</td><td>{formatVnd(firstPayout?.amount ?? st.first)} đồng</td></tr>
          <tr><td>Thuế TNCN khấu trừ / hóa đơn số</td><td>{firstPayout?.taxWithheld ? `${formatVnd(firstPayout.taxWithheld)} đồng` : ''}{firstPayout?.invoiceNo ? `Hóa đơn số ${firstPayout.invoiceNo}` : ''}</td></tr>
        </tbody>
      </DocTable>
      <p>
        Bên môi giới (người mang về) xác nhận đã nhận đủ thông tin, cam kết tuân thủ Điều 3 Quy chế QC-KD-01 và hoàn trả phần đã nhận vượt mức được hưởng nếu hợp đồng bị hủy hoặc khách hàng không thanh toán.
      </p>
      <Signatures left={{ title: 'NGƯỜI MANG VỀ / BÊN MÔI GIỚI' }} right={{ title: 'GIÁM ĐỐC', name: company.director }} />
      <DocFooter code="QC-KD-01" title="Biên bản xác nhận kết quả môi giới, phát triển khách hàng" />
    </>
  )
}
