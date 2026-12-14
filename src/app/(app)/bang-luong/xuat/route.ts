import { getCurrentUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { getCompany } from '@/lib/settings'
import { parseMonth } from '@/lib/rules/attendance'
import { loadPayroll } from '@/lib/queries/payroll'
import { buildXlsx, type XlsxCell, type XlsxStyle } from '@/lib/xlsx'

/** Số lẻ (ngày công, điểm, hệ số) ghi dạng chữ để giữ phần thập phân */
const dec = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 2 })

type Line = NonNullable<Awaited<ReturnType<typeof loadPayroll>>>['lines'][number]

/** Cột bảng lương tháng theo bố cục 02.8 "Bang luong thang" */
const COLUMNS: Array<{ header: string; style: XlsxStyle; width: number; value: (l: Line) => XlsxCell; total?: boolean }> = [
  { header: 'Mã NV', style: 'text', width: 10, value: (l) => l.employee.code },
  { header: 'Họ và tên', style: 'text', width: 24, value: (l) => l.employee.fullName },
  { header: 'Chức danh', style: 'text', width: 28, value: (l) => l.positionName },
  { header: 'Loại', style: 'text', width: 8, value: (l) => (l.kind === 'CT' ? 'Công trình' : l.probation ? 'Thử việc' : 'Cố định') },
  { header: 'Nhóm/bậc', style: 'text', width: 9, value: (l) => `${l.gradeCode}/${l.step}` },
  { header: 'Lương HĐLĐ', style: 'money', width: 13, value: (l) => l.contractSalary },
  { header: 'Phụ cấp lương', style: 'money', width: 12, value: (l) => l.allowance },
  { header: 'Lương chức danh cá nhân', style: 'money', width: 14, value: (l) => l.personalTitleSalary },
  { header: 'Ngày công tính lương', style: 'text', width: 10, value: (l) => dec(l.payDays) },
  { header: 'Lương HĐLĐ theo ngày công', style: 'money', width: 14, value: (l) => l.basePay, total: true },
  { header: 'Điểm KPI cá nhân', style: 'text', width: 9, value: (l) => (l.kpiScore === null ? '' : dec(l.kpiScore)) },
  { header: 'Hệ số cá nhân', style: 'text', width: 8, value: (l) => dec(l.personalCoef) },
  { header: 'Thưởng năng suất', style: 'money', width: 13, value: (l) => l.bonus, total: true },
  { header: 'Thưởng vượt chuẩn', style: 'money', width: 13, value: (l) => l.excessBonus, total: true },
  { header: 'Giờ làm thêm', style: 'text', width: 8, value: (l) => dec(l.overtimeHours) },
  { header: 'Tiền làm thêm giờ', style: 'money', width: 13, value: (l) => l.overtimePay, total: true },
  { header: 'Lương ngừng việc', style: 'money', width: 12, value: (l) => l.stopPay, total: true },
  { header: 'Tiền ăn giữa ca', style: 'money', width: 12, value: (l) => l.meal, total: true },
  { header: 'Hỗ trợ điện thoại', style: 'money', width: 12, value: (l) => l.phone, total: true },
  { header: 'Hỗ trợ xăng xe', style: 'money', width: 12, value: (l) => l.fuel, total: true },
  { header: 'Xăng xe công trình', style: 'money', width: 12, value: (l) => l.farSiteFuel, total: true },
  { header: 'Thưởng khác', style: 'money', width: 12, value: (l) => l.otherBonus, total: true },
  { header: 'Tổng thu nhập', style: 'money', width: 14, value: (l) => l.gross, total: true },
  { header: 'Lương đóng BH', style: 'money', width: 13, value: (l) => l.insuranceBase },
  { header: 'BHXH NLĐ', style: 'money', width: 11, value: (l) => l.empBhxh, total: true },
  { header: 'BHYT NLĐ', style: 'money', width: 11, value: (l) => l.empBhyt, total: true },
  { header: 'BHTN NLĐ', style: 'money', width: 11, value: (l) => l.empBhtn, total: true },
  { header: 'Thu nhập chịu thuế', style: 'money', width: 14, value: (l) => l.taxable, total: true },
  { header: 'Số người phụ thuộc', style: 'int', width: 8, value: (l) => l.dependents },
  { header: 'Thu nhập tính thuế', style: 'money', width: 14, value: (l) => l.assessable, total: true },
  { header: 'Thuế TNCN', style: 'money', width: 12, value: (l) => l.tax, total: true },
  { header: 'Khấu trừ khác', style: 'money', width: 12, value: (l) => l.otherDeduction, total: true },
  { header: 'Thực lĩnh', style: 'money', width: 14, value: (l) => l.net, total: true },
  { header: 'BHXH Công ty', style: 'money', width: 12, value: (l) => l.coBhxh, total: true },
  { header: 'BHYT Công ty', style: 'money', width: 12, value: (l) => l.coBhyt, total: true },
  { header: 'BHTN Công ty', style: 'money', width: 12, value: (l) => l.coBhtn, total: true },
  { header: 'KPCĐ', style: 'money', width: 11, value: (l) => l.kpcd, total: true },
  { header: 'Tổng chi phí Công ty', style: 'money', width: 14, value: (l) => l.totalCost, total: true },
  { header: 'Ghi chú', style: 'text', width: 30, value: (l) => [l.otherBonusNote && `Thưởng: ${l.otherBonusNote}`, l.otherDeductionNote && `Khấu trừ: ${l.otherDeductionNote}`, l.disciplined && 'Kỷ luật trong tháng'].filter(Boolean).join('; ') },
]

/** Tải bảng lương tháng dạng Excel (.xlsx) cho Phòng HCKT, Giám đốc, Chủ tịch HĐTV */
export async function GET(request: Request) {
  const user = await getCurrentUser()
  if (!user) return new Response('Chưa đăng nhập', { status: 401 })
  if (user.mustChangePassword || !can.viewHr(user)) return new Response('Không có quyền', { status: 403 })
  const key = new URL(request.url).searchParams.get('thang') ?? ''
  const m = parseMonth(key)
  if (!m) return new Response('Tháng không hợp lệ', { status: 400 })
  const [payroll, company] = await Promise.all([loadPayroll(key), getCompany()])
  if (!payroll) return new Response('Chưa lập bảng lương tháng này', { status: 404 })
  const label = `${String(m.month).padStart(2, '0')}/${m.year}`
  const styles = COLUMNS.map((c) => c.style)
  const blank = COLUMNS.map(() => null)
  const file = buildXlsx(
    [
      {
        name: `Bang luong ${key}`,
        widths: COLUMNS.map((c) => c.width),
        rows: [
          { kind: 'title', cells: [`BẢNG LƯƠNG THÁNG ${label}`] },
          { kind: 'subtitle', cells: [company.name] },
          {
            kind: 'note',
            cells: [
              `KPI Công ty ${payroll.kpi.toLocaleString('vi-VN', { maximumFractionDigits: 2 })}%, vùng ${payroll.zone}; quỹ lương được chi ${payroll.fundAvailable.toLocaleString('vi-VN')} đồng; hệ số giới hạn quỹ ${payroll.fundCoef.toLocaleString('vi-VN', { maximumFractionDigits: 4 })}; trạng thái: ${payroll.status === 'DA_DUYET' ? 'đã duyệt' : 'nháp, chưa duyệt'}`,
            ],
          },
          { kind: 'header', cells: COLUMNS.map((c) => c.header) },
          ...payroll.lines.map((l) => ({ cells: COLUMNS.map((c) => c.value(l)), styles })),
          { kind: 'total' as const, cells: COLUMNS.map((c, i) => (i === 1 ? 'Cộng' : c.total ? payroll.lines.reduce((s, l) => s + Number(c.value(l) ?? 0), 0) : blank[i])), styles },
        ],
      },
    ],
    { title: `Bảng lương tháng ${label}`, creator: company.name },
  )
  const name = `Bang luong ${key}.xlsx`
  return new Response(new Uint8Array(file), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${name}"`,
      'Cache-Control': 'no-store',
    },
  })
}
