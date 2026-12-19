import { getCurrentUser } from '@/lib/auth'
import { projectProfitList } from '@/lib/queries/project-comparison'
import { CONTRACT_STATUS_LABEL } from '@/lib/labels'
import { formatDate, todayVN } from '@/lib/rules/dates'
import { buildXlsx, type XlsxRow } from '@/lib/xlsx'

/** Tải báo cáo lãi lỗ công trình */
export async function GET() {
  const user = await getCurrentUser()
  if (!user) return new Response('Chưa đăng nhập', { status: 401 })
  if (user.mustChangePassword) return new Response('Cần đổi mật khẩu trước', { status: 403 })
  const { company, rows } = await projectProfitList(user)
  const styles = ['text', 'text', 'text', 'text', 'money', 'money', 'money', 'percent', 'money', 'money', 'percent', 'money', 'text'] as const
  const data: XlsxRow[] = [
    { kind: 'title', cells: [company.name] },
    { kind: 'subtitle', cells: [`Báo cáo lãi lỗ công trình đến ngày ${formatDate(todayVN())}`] },
    { kind: 'note', cells: [`Kế hoạch theo dự toán công trình (chưa lập thì theo giá vốn báo giá); thực tế theo chi phí đã duyệt; chi phí chung tạm tính ${company.overheadRate}% doanh thu (Quy chế 05.1).`] },
    { kind: 'header', cells: ['Mã công trình', 'Công trình', 'Khách hàng', 'Trạng thái HĐ', 'Doanh thu chưa VAT', 'CP trực tiếp kế hoạch', 'CP trực tiếp thực tế', 'Vượt (%)', 'LNĐG kế hoạch', 'LNĐG thực tế', 'Biên thực tế (%)', 'Chi phí chờ duyệt', 'Quyết toán'] },
    ...rows.map(
      ({ c, f }) =>
        ({
          cells: [c.projectCode, c.title, c.customer.name, CONTRACT_STATUS_LABEL[c.status], c.budget?.settledRevenue ?? c.value, f.budgetSpend, f.actualSpend, f.overrun, f.plan.contribution, f.actual.contribution, f.actual.margin, f.pendingAmount, f.settled ? 'Đã quyết toán' : 'Tạm tính'],
          styles: [...styles],
        }) as XlsxRow,
    ),
  ]
  const file = buildXlsx([{ name: 'Lai lo cong trinh', widths: [16, 40, 30, 14, 18, 18, 18, 10, 18, 18, 12, 16, 14], rows: data }], { title: 'Lãi lỗ công trình', creator: company.name })
  const name = `Lai lo cong trinh ${formatDate(todayVN()).replace(/\//g, '-')}.xlsx`
  return new Response(new Uint8Array(file), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${name}"`,
      'Cache-Control': 'no-store',
    },
  })
}
