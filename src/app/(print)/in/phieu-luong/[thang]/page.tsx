import { notFound } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { getCompany } from '@/lib/settings'
import { DocFooter, DocTable, Letterhead } from '@/components/doc-header'
import { formatVnd } from '@/lib/rules/money'
import { formatDate } from '@/lib/rules/dates'
import { parseMonth } from '@/lib/rules/attendance'
import { loadPayroll } from '@/lib/queries/payroll'

export const metadata = { title: 'Phiếu lương' }

const v = (n: number) => (n ? formatVnd(n) : '0')

/**
 * Phiếu lương chi tiết hằng tháng (02.4 Điều 2 khoản 3). Phòng HCKT, Giám đốc, Chủ tịch HĐTV in cho cả tháng hoặc từng người;
 * người lao động có tài khoản phần mềm xem phiếu của mình khi bảng lương đã duyệt.
 */
export default async function PrintPayslips({ params, searchParams }: { params: Promise<{ thang: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser()
  const { thang } = await params
  const sp = await searchParams
  const m = parseMonth(thang)
  if (!m) notFound()
  const [payroll, company] = await Promise.all([loadPayroll(thang), getCompany()])
  if (!payroll) notFound()
  let lines = payroll.lines
  if (!can.viewHr(user)) {
    const self = await prisma.employee.findUnique({ where: { userId: user.id }, select: { id: true } })
    if (!self || payroll.status !== 'DA_DUYET') notFound()
    lines = lines.filter((l) => l.employeeId === self.id)
  }
  if (sp.nv) lines = lines.filter((l) => l.employeeId === sp.nv)
  if (!lines.length) notFound()
  const label = `${String(m.month).padStart(2, '0')}/${m.year}`
  return (
    <>
      {lines.map((l, i) => {
        const ot = (l.overtimeDetail as Array<{ hours: number; ratePct: number }>) ?? []
        const rows: Array<[string, string, number, boolean?]> = [
          ['1', `Lương HĐLĐ và phụ cấp lương theo ngày công (${formatVnd(l.contractSalary + l.allowance)} x ${l.payDays.toLocaleString('vi-VN')}/26)`, l.basePay],
          ['2', l.kind === 'CD' ? `Thưởng năng suất (KPI Công ty ${payroll.kpi.toLocaleString('vi-VN', { maximumFractionDigits: 2 })}%, điểm KPI cá nhân ${l.kpiScore ?? '-'}, hệ số ${l.personalCoef.toLocaleString('vi-VN')})` : 'Thưởng năng suất (không áp dụng)', l.bonus],
          ['3', 'Thưởng vượt chuẩn', l.excessBonus],
          ['4', `Tiền lương làm thêm giờ (${l.overtimeHours.toLocaleString('vi-VN')} giờ${ot.length ? `: ${ot.map((o) => `${o.hours} giờ x ${o.ratePct}%`).join(', ')}` : ''})`, l.overtimePay],
          ['5', `Tiền lương ngừng việc (${l.stoppedDays.toLocaleString('vi-VN')} ngày)`, l.stopPay],
          ['6', `Tiền ăn giữa ca (${l.workedDays.toLocaleString('vi-VN')} ngày làm việc)`, l.meal],
          ['7', 'Hỗ trợ điện thoại', l.phone],
          ['8', 'Hỗ trợ xăng xe đi thị trường', l.fuel],
          ['9', `Hỗ trợ xăng xe công trình ngoài 10 km (${l.farSiteDays.toLocaleString('vi-VN')} ngày)`, l.farSiteFuel],
          ['10', `Thưởng khác${l.otherBonusNote ? `: ${l.otherBonusNote}` : ''}`, l.otherBonus],
          ['A', 'TỔNG THU NHẬP (1 đến 10)', l.gross, true],
          ['11', l.insuranceBase ? `Bảo hiểm bắt buộc trên ${formatVnd(l.insuranceBase)}: BHXH ${formatVnd(l.empBhxh)}, BHYT ${formatVnd(l.empBhyt)}, BHTN ${formatVnd(l.empBhtn)}` : 'Bảo hiểm bắt buộc (không thuộc diện đóng trong tháng)', l.empInsurance],
          ['12', l.longTermTax ? `Thuế TNCN (thu nhập tính thuế ${formatVnd(l.assessable)}; ${l.dependents} người phụ thuộc)` : 'Thuế TNCN khấu trừ (hợp đồng dưới 03 tháng)', l.tax],
          ['13', `Khấu trừ khác${l.otherDeductionNote ? `: ${l.otherDeductionNote}` : ''}`, l.otherDeduction],
          ['B', 'THỰC LĨNH (A - 11 - 12 - 13)', l.net, true],
        ]
        return (
          <section key={l.id} className={i < lines.length - 1 ? 'break-after-page pb-8' : undefined}>
            <Letterhead company={company} />
            <h1 className="mt-4 text-center text-[18px] font-bold">PHIẾU LƯƠNG THÁNG {label}</h1>
            {payroll.status !== 'DA_DUYET' && <p className="text-center font-bold text-red-700">BẢN NHÁP - BẢNG LƯƠNG CHƯA ĐƯỢC GIÁM ĐỐC DUYỆT</p>}
            <table className="mt-3 w-full">
              <tbody>
                <tr><td className="w-1/2">Họ và tên: <b>{l.employee.fullName}</b></td><td>Mã nhân viên: {l.employee.code}</td></tr>
                <tr><td>Chức danh: {l.positionName}</td><td>Nhóm, bậc lương: {l.gradeCode}, bậc {l.step}{l.probation ? ' (thử việc)' : ''}</td></tr>
                <tr><td>Ngày công tính lương: {l.payDays.toLocaleString('vi-VN')}/26</td><td>Lương chức danh cá nhân: {formatVnd(l.personalTitleSalary)} đồng</td></tr>
              </tbody>
            </table>
            <DocTable>
              <thead>
                <tr><th className="w-12">STT</th><th>Khoản</th><th className="w-40">Số tiền (đồng)</th></tr>
              </thead>
              <tbody>
                {rows.map(([no, text, amount, strong]) => (
                  <tr key={no} className={strong ? 'font-bold' : undefined}>
                    <td className="text-center">{no}</td>
                    <td>{text}</td>
                    <td className="text-right">{v(amount)}</td>
                  </tr>
                ))}
              </tbody>
            </DocTable>
            <p className="text-[14px] italic">
              Bảng lương {payroll.status === 'DA_DUYET' ? `được Giám đốc duyệt ngày ${formatDate(payroll.approvedAt)}` : 'chưa duyệt'}. Tiền lương trả bằng chuyển khoản chậm nhất ngày 05 tháng kế tiếp.
              Thắc mắc về phiếu lương gửi Phòng Hành chính - Kế toán trong 05 ngày làm việc kể từ ngày nhận lương; Phòng trả lời trong 03 ngày làm việc (02.4 Điều 12).
            </p>
            <DocFooter code="02.4" title="Phiếu lương tháng - Quy chế tiền lương, tiền thưởng, phúc lợi" />
          </section>
        )
      })}
    </>
  )
}
