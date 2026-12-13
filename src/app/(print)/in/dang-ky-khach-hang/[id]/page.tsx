import { notFound } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { getCompany } from '@/lib/settings'
import { visibleOpportunity } from '@/lib/queries/access'
import { DocFooter, DocHeader, DocTable, Signatures } from '@/components/doc-header'
import { formatVnd } from '@/lib/rules/money'
import { formatDate } from '@/lib/rules/dates'
import { brokerEntitlement, brokerStandardRate } from '@/lib/rules/brokerage'

export const metadata = { title: 'Phiếu đăng ký khách hàng BM-KD-13' }

const SEGMENTS: Array<[string, string]> = [
  ['THI_CONG', 'Thi công cảnh quan'],
  ['HA_TANG', 'Hạ tầng'],
  ['CHAM_SOC', 'Chăm sóc'],
  ['CHO_THUE', 'Cho thuê cây'],
  ['VSMT', 'Vệ sinh môi trường'],
  ['BAN_BUON', 'Bán buôn'],
]

/** BM-KD-13 Phiếu đăng ký khách hàng - người mang công trình về (QC-KD-01) */
export default async function PrintRegistrationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireUser()
  await visibleOpportunity(user, id)
  const [company, o] = await Promise.all([
    getCompany(),
    prisma.opportunity.findUniqueOrThrow({
      where: { id },
      include: {
        customer: true,
        segment: true,
        owner: { select: { id: true, name: true } },
        broker: {
          include: {
            contracts: {
              where: { status: { not: 'HUY' } },
              include: {
                salesRole: { select: { id: true, name: true } },
                receivables: { include: { payments: { orderBy: { date: 'asc' } } } },
                brokerPayouts: { where: { status: 'DA_CHI' }, orderBy: { paidDate: 'asc' } },
              },
            },
          },
        },
      },
    }),
  ])
  const r = o.broker
  if (!r) notFound()
  const contract = r.contracts[0]
  const rate = contract?.brokerRate ?? brokerStandardRate(o.segment, o.expectedValue, false)
  const salesHolder = contract?.salesRole ?? o.owner
  const salesIsBroker = !!salesHolder && r.kind === 'NOI_BO' && salesHolder.id === r.userId
  const advance = contract?.receivables.find((x) => x.isAdvance)
  const depositPayment = advance?.payments[0]
  const deposit = advance?.paidAmount ?? 0
  const collected = contract?.receivables.reduce((s, x) => s + x.paidAmount, 0) ?? 0
  const first = contract ? brokerEntitlement({ fee: contract.brokerFee, contractTotal: contract.total, deposit, collected }, company).first : 0
  const paid = contract?.brokerPayouts ?? []
  const box = (b: boolean) => (b ? '☑' : '☐')

  return (
    <>
      <DocHeader company={company} date={r.registeredAt} />
      <p className="text-right font-bold">BM-KD-13</p>
      <h1 className="text-center text-xl font-bold">PHIẾU ĐĂNG KÝ KHÁCH HÀNG - NGƯỜI MANG CÔNG TRÌNH VỀ</h1>
      <p className="text-center italic">(Quy chế QC-KD-01 - đăng ký trước khi gửi báo giá; bảo lưu {company.brokerReserveDays} ngày)</p>
      <DocTable>
        <tbody>
          <tr><td className="w-[42%]">Người mang về (họ tên, chức danh / tổ chức, cá nhân bên ngoài)</td><td>{r.name}</td></tr>
          <tr><td>Số định danh / mã số thuế (người bên ngoài)</td><td>{r.idNumber ?? ''}{r.agreementNo ? ` · HĐMG số ${r.agreementNo}` : ''}</td></tr>
          <tr><td>Khách hàng (tên, địa chỉ, người liên hệ, điện thoại)</td><td>{[o.customer.name, o.customer.address, o.customer.contactName, o.customer.contactPhone].filter(Boolean).join('; ')}</td></tr>
          <tr><td>Nhu cầu, hạng mục dự kiến</td><td>{o.title}</td></tr>
          <tr><td>Mảng</td><td>{SEGMENTS.map(([k, label]) => `${box(o.segmentId === k)} ${label}`).join('  ')}</td></tr>
          <tr><td>Giá trị dự kiến (chưa VAT)</td><td>{formatVnd(o.expectedValue)} đồng</td></tr>
          <tr><td>Mức chi áp dụng</td><td>{rate.toLocaleString('vi-VN')}% (theo Điều 4 Quy chế QC-KD-01)</td></tr>
          <tr><td>Xác nhận người mang về không thuộc đối tượng tại Điều 3 Quy chế QC-KD-01</td><td>{box(r.attested)} Đã xác nhận</td></tr>
          <tr><td>Chia hoa hồng (nếu nhiều người cùng mang về)</td><td>{r.shareNote ?? ''}</td></tr>
          <tr><td>Người phụ trách vai trò Kinh doanh của hợp đồng</td><td>{box(salesIsBroker)} Chính người mang về {box(!salesIsBroker)} Người khác: {salesIsBroker ? '' : (salesHolder?.name ?? '................')}</td></tr>
          <tr><td>Ngày đăng ký / hết hạn bảo lưu</td><td>{formatDate(r.registeredAt)} đến {formatDate(r.expiresAt)}</td></tr>
        </tbody>
      </DocTable>
      <p>Cam kết: thông tin trung thực; hoàn trả phần đã nhận vượt số được hưởng khi hợp đồng bị hủy, giảm giá trị hoặc khách hàng không thanh toán (Điều 6 QC-KD-01).</p>
      <DocTable>
        <thead><tr className="text-center"><th>Theo dõi khoản chi</th><th className="w-28">Ngày</th><th className="w-36">Số tiền (đồng)</th><th>Ghi chú</th></tr></thead>
        <tbody>
          <tr><td>Ký hợp đồng số {contract?.number ?? '............'}, nhận cọc</td><td className="text-center">{depositPayment ? formatDate(depositPayment.date) : ''}</td><td className="text-right">{deposit ? formatVnd(deposit) : ''}</td><td>{contract ? `Khoản chi theo Quy chế: ${formatVnd(contract.brokerFee)} đ` : ''}</td></tr>
          <tr><td>Đợt 1 - tạm ứng ({company.brokerFirstPct}%, ≤ {company.brokerDepositCap}% tiền cọc)</td><td className="text-center">{paid[0]?.paidDate ? formatDate(paid[0].paidDate) : ''}</td><td className="text-right">{paid[0] ? formatVnd(paid[0].amount) : ''}</td><td>{first ? `Mức tối đa ${formatVnd(first)} đ` : ''}</td></tr>
          <tr><td>Đợt thu tiền tiếp theo</td><td className="text-center">{paid[1]?.paidDate ? formatDate(paid[1].paidDate) : ''}</td><td className="text-right">{paid.length > 1 ? formatVnd(paid.slice(1).reduce((s, p) => s + p.amount, 0)) : ''}</td><td /></tr>
          <tr><td>Quyết toán</td><td /><td /><td /></tr>
        </tbody>
      </DocTable>
      <Signatures left={{ title: 'NGƯỜI MANG VỀ' }} right={{ title: 'GIÁM ĐỐC XÁC NHẬN', name: company.director }} />
      <DocFooter code="BM-KD-13" title="Phiếu đăng ký khách hàng - người mang công trình về" />
    </>
  )
}
