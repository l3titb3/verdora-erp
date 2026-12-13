import { Fragment } from 'react'
import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { getCompany } from '@/lib/settings'
import { parseQuarter, quarterlyBrokerReport } from '@/lib/queries/broker-report'
import { DocFooter, DocHeader, DocTable, Signatures } from '@/components/doc-header'
import { BROKER_KIND_LABEL } from '@/lib/labels'
import { formatVnd } from '@/lib/rules/money'
import { formatDate, todayVN } from '@/lib/rules/dates'

export const metadata = { title: 'Bảng tổng hợp chi phí môi giới' }

/** QC-KD-01 Điều 8.3: Bảng tổng hợp chi phí môi giới theo người nhận, mã công trình, báo cáo HĐTV */
export default async function PrintBrokerReportPage({ params }: { params: Promise<{ quy: string }> }) {
  const { quy } = await params
  const user = await requireUser()
  if (!can.viewBrokerage(user)) redirect('/')
  const today = todayVN()
  const { year, quarter } = parseQuarter(quy, today)
  const [company, report] = await Promise.all([getCompany(), quarterlyBrokerReport(year, quarter)])
  let stt = 0

  return (
    <>
      <DocHeader company={company} date={today} />
      <h1 className="text-center text-xl font-bold">BẢNG TỔNG HỢP CHI PHÍ MÔI GIỚI, PHÁT TRIỂN KHÁCH HÀNG</h1>
      <p className="text-center italic">Quý {quarter} năm {year} (QC-KD-01 Điều 8.3)</p>
      <p className="mt-3">Kính gửi: Hội đồng thành viên Công ty TNHH VERDORA.</p>
      <DocTable>
        <thead>
          <tr className="text-center"><th className="w-10">STT</th><th>Người nhận</th><th>Mã công trình / hợp đồng</th><th className="w-24">Ngày chi</th><th className="w-32">Số tiền (đồng)</th><th className="w-28">Thuế TNCN (đồng)</th></tr>
        </thead>
        <tbody>
          {report.groups.length === 0 && <tr><td colSpan={6} className="text-center italic">Không phát sinh khoản chi trong quý</td></tr>}
          {report.groups.map((g) => (
            <Fragment key={g.recipient}>
              {g.rows.map((p) => (
                <tr key={p.id}>
                  <td className="text-center">{++stt}</td>
                  <td>{g.recipient}<div className="text-[11px] italic">{BROKER_KIND_LABEL[g.kind as keyof typeof BROKER_KIND_LABEL]}</div></td>
                  <td>{p.contract.projectCode ?? '-'} / {p.contract.number}<div className="text-[11px]">{p.contract.customer.name}</div></td>
                  <td className="text-center">{formatDate(p.paidDate)}</td>
                  <td className="text-right">{formatVnd(p.amount)}</td>
                  <td className="text-right">{p.taxWithheld ? formatVnd(p.taxWithheld) : ''}</td>
                </tr>
              ))}
              <tr className="font-semibold"><td /><td colSpan={3}>Cộng {g.recipient}</td><td className="text-right">{formatVnd(g.amount)}</td><td className="text-right">{g.tax ? formatVnd(g.tax) : ''}</td></tr>
            </Fragment>
          ))}
          <tr className="font-bold"><td /><td colSpan={3}>TỔNG CỘNG</td><td className="text-right">{formatVnd(report.total)}</td><td className="text-right">{formatVnd(report.totalTax)}</td></tr>
        </tbody>
      </DocTable>
      <p>Hạch toán: chi phí bán hàng - chi phí môi giới, phát triển khách hàng, theo mã công trình (QC-KD-01 Điều 7.2). Báo cáo cùng báo cáo Quỹ hiệu quả quý.</p>
      <Signatures left={{ title: 'KẾ TOÁN', note: '(Ký, ghi rõ họ tên)' }} right={{ title: 'GIÁM ĐỐC', name: company.director }} />
      <DocFooter code="QC-KD-01" title="Tổng hợp chi phí môi giới, phát triển khách hàng" />
    </>
  )
}
