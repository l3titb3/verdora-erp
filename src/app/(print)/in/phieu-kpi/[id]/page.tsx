import { notFound } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { getCompany } from '@/lib/settings'
import { DocFooter, DocTable, Letterhead, Signatures } from '@/components/doc-header'
import { formatDate } from '@/lib/rules/dates'
import { KPI_KIND_LABEL, kpiGrade } from '@/lib/rules/kpi'
import { personalCoef } from '@/lib/rules/payroll'
import { getPayrollPolicy } from '@/lib/queries/payroll'
import { asKind, loadKpiSheet, sheetScore } from '@/lib/queries/kpi'

export const metadata = { title: 'Phiếu KPI' }

const n = (v: number | null | undefined) => (v === null || v === undefined ? '' : v.toLocaleString('vi-VN', { maximumFractionDigits: 4 }))

/**
 * Phiếu giao và đánh giá KPI cá nhân tháng (02.5 Điều 12; 02.9 phiếu KPI_xx). Phòng HCKT, Giám đốc, Chủ tịch HĐTV in;
 * người lao động có tài khoản phần mềm xem phiếu của mình khi kết quả đã duyệt.
 */
export default async function PrintKpiSheet({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser()
  const { id } = await params
  const [sheet, company, policy] = await Promise.all([loadKpiSheet(id), getCompany(), getPayrollPolicy()])
  if (!sheet) notFound()
  if (!can.viewHr(user)) {
    const self = await prisma.employee.findUnique({ where: { userId: user.id }, select: { id: true } })
    if (!self || self.id !== sheet.employeeId || sheet.status !== 'DA_DUYET') notFound()
  }
  const [y, m] = sheet.month.split('-')
  const live = sheetScore(sheet.items, policy.kpiCapPct)
  const decider = sheet.forDirector ? 'CHỦ TỊCH HĐTV' : 'GIÁM ĐỐC'
  const score = sheet.score
  return (
    <>
      <Letterhead company={company} />
      <h1 className="mt-4 text-center text-[18px] font-bold">PHIẾU GIAO VÀ ĐÁNH GIÁ KPI CÁ NHÂN THÁNG {m}/{y}</h1>
      {sheet.status === 'NHAP' && <p className="text-center font-bold text-red-700">BẢN NHÁP - CHỈ TIÊU CHƯA ĐƯỢC GIAO</p>}
      {sheet.status === 'DA_GIAO' && <p className="text-center italic">Chỉ tiêu đã giao ngày {formatDate(sheet.assignedAt)}; kết quả chưa duyệt</p>}
      <table className="mt-3 w-full">
        <tbody>
          <tr><td className="w-1/2">Họ và tên: <b>{sheet.employee.fullName}</b></td><td>Mã nhân viên: {sheet.employee.code}</td></tr>
          <tr><td>Chức danh: {sheet.positionName}</td><td>Bộ chỉ tiêu: {sheet.template ? `${sheet.template.code} - ${sheet.template.name}` : 'tự xây dựng'}</td></tr>
        </tbody>
      </table>
      <DocTable>
        <thead>
          <tr>
            <th className="w-10">STT</th><th>Chỉ tiêu</th><th className="w-28">Loại</th><th className="w-16">Trọng số</th><th className="w-24">Kế hoạch</th><th className="w-24">Thực hiện</th><th className="w-16">Tỷ lệ</th><th className="w-16">Điểm</th>
          </tr>
        </thead>
        <tbody>
          {sheet.items.map((i, k) => {
            const kind = asKind(i.kind)
            return (
              <tr key={i.id}>
                <td className="text-center">{k + 1}</td>
                <td>{i.name}{i.evidence && <div className="text-[12px] italic">{i.evidence}</div>}</td>
                <td className="text-[12px]">{KPI_KIND_LABEL[kind]}</td>
                <td className="text-right">{i.weightPct.toLocaleString('vi-VN')}%</td>
                <td className="text-right">{kind === 'DAT' || kind === 'DINH_TINH' ? '-' : n(i.plan)}</td>
                <td className="text-right">{n(i.actual)}</td>
                <td className="text-right">{i.actual === null ? '' : `${live.rows[k].rate.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`}</td>
                <td className="text-right">{i.actual === null ? '' : live.rows[k].points.toLocaleString('vi-VN')}</td>
              </tr>
            )
          })}
          <tr className="font-bold">
            <td /><td>Tổng</td><td /><td className="text-right">{sheet.items.reduce((s, i) => s + i.weightPct, 0).toLocaleString('vi-VN')}%</td><td /><td /><td /><td className="text-right">{sheet.status === 'NHAP' ? '' : live.total.toLocaleString('vi-VN')}</td>
          </tr>
        </tbody>
      </DocTable>
      {sheet.status === 'DA_DUYET' && score !== null && (
        <p>
          Điểm KPI cá nhân: <b>{score.toLocaleString('vi-VN')}</b>
          {sheet.boardComposite && sheet.ownScore !== null && ` (70% điểm phiếu ${sheet.ownScore.toLocaleString('vi-VN')} + 30% điểm KPI Giám đốc)`}; xếp loại <b>{sheet.grade} - {kpiGrade(score).label}</b>;
          hệ số thưởng năng suất cá nhân {personalCoef(score, sheet.disciplined || sheet.safetyIncident, policy).toLocaleString('vi-VN')}.
          {(sheet.disciplined || sheet.safetyIncident) && ' Hệ số giới hạn do bị kỷ luật hoặc chịu trách nhiệm sự cố an toàn lao động trong tháng (02.5 Điều 5).'}
        </p>
      )}
      {sheet.note && <p>Ghi chú: {sheet.note}</p>}
      <p className="text-[14px] italic">
        Khiếu nại kết quả (nếu có): người lao động gửi Giám đốc trong 03 ngày sau công bố (02.5 Điều 12, bước 7).
      </p>
      <Signatures left={{ title: 'NGƯỜI ĐƯỢC ĐÁNH GIÁ', name: sheet.employee.fullName }} right={{ title: 'QUẢN LÝ TRỰC TIẾP' }} />
      <Signatures right={{ title: `${decider} DUYỆT`, name: sheet.approvedAt ? sheet.approvedBy?.name : undefined }} />
      <DocFooter code="02.5" title="Phiếu giao và đánh giá KPI - Quy chế đánh giá kết quả công việc" />
    </>
  )
}
