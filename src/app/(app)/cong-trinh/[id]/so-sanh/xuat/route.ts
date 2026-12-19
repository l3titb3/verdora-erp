import { getCurrentUser } from '@/lib/auth'
import { projectComparison } from '@/lib/queries/project-comparison'
import { estimateNumberLabel } from '@/lib/queries/estimate'
import { COST_CATEGORY_LABEL } from '@/lib/rules/settlement'
import { buildXlsx, type XlsxRow } from '@/lib/xlsx'

/** Tải so sánh dự toán với chi phí thực tế của một công trình */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser()
  if (!user) return new Response('Chưa đăng nhập', { status: 401 })
  if (user.mustChangePassword) return new Response('Cần đổi mật khẩu trước', { status: 403 })
  const { id } = await params
  const { c, company, finance: f, estimate, totals, categories, lines } = await projectComparison(user, id)
  if (!f || !categories) return new Response('Hợp đồng chưa có mã công trình hoặc chưa ký', { status: 400 })
  const head: XlsxRow[] = [
    { kind: 'title', cells: [company.name] },
    { kind: 'subtitle', cells: [`So sánh dự toán với chi phí thực tế - ${c.projectCode} - ${c.title}`] },
    { kind: 'note', cells: [`Hợp đồng ${c.number}; dự toán định mức ${estimate ? estimateNumberLabel(estimate) : 'chưa có'}; kế hoạch: ${f.budgetSource}; ${f.settled ? 'đã quyết toán' : 'tạm tính, chưa quyết toán'}.`] },
  ]
  const m4 = ['text', 'money', 'money', 'money'] as const
  const pl: XlsxRow[] = [
    ...head,
    { kind: 'header', cells: ['Chỉ tiêu', 'Kế hoạch', 'Thực tế', 'Chênh lệch'] },
    ...(
      [
        ['Doanh thu thuần, chưa VAT', c.value, c.budget?.settledRevenue ?? c.value],
        ['Chi phí trực tiếp', f.budgetSpend, f.actualSpend],
        ['Dự phòng bảo hành 3%', f.plan.reserve, f.actual.reserve],
        ['Chi phí môi giới', c.brokerFee, c.brokerFee],
        ['Lợi nhuận gộp', f.plan.gross, f.actual.gross],
        [`Chi phí chung tạm tính ${company.overheadRate}% doanh thu`, f.plan.overhead, f.actual.overhead],
        ['Lợi nhuận đóng góp (LNĐG)', f.plan.contribution, f.actual.contribution],
      ] as Array<[string, number, number]>
    ).map(([l, p, a]) => ({ cells: [l, p, a, a - p], styles: [...m4] }) as XlsxRow),
    { cells: ['Biên LNĐG (%)', f.plan.margin, f.actual.margin, null], styles: ['text', 'percent', 'percent', 'text'] },
    ...(f.pendingAmount ? [{ kind: 'note', cells: [`Còn ${f.pendingAmount} đồng chi phí chờ Giám đốc duyệt, chưa tính.`] } as XlsxRow] : []),
    { cells: [] },
    { kind: 'header', cells: ['Khoản mục', 'Dự toán định mức', 'Dự toán công trình', 'Thực tế đã duyệt', 'Chênh lệch', '%'] },
    ...categories.map((r) => ({ cells: [COST_CATEGORY_LABEL[r.category], r.estimate, r.budget, r.actual, r.diff, r.percent], styles: ['text', 'money', 'money', 'money', 'money', 'percent'] }) as XlsxRow),
    { kind: 'total', cells: ['Cộng', totals?.direct ?? null, c.budget ? f.budgetSpend : null, f.actualSpend, null, null], styles: ['text', 'money', 'money', 'money', 'money', 'percent'] },
  ]
  const sheets = [{ name: 'Lai lo', widths: [44, 18, 18, 18, 18, 10], rows: pl }]
  if (lines) {
    sheets.push({
      name: 'Theo dong cong tac',
      widths: [6, 14, 50, 10, 14, 14, 18, 18, 18],
      rows: [
        ...head,
        { kind: 'header', cells: ['STT', 'Mã hiệu', 'Công tác', 'ĐVT', 'KL dự toán', 'KL thực tế', 'Dự toán', 'Thực tế', 'Chênh lệch'] },
        ...lines.rows.map(
          (r, i) =>
            ({
              cells: [i + 1, r.code, [r.section, r.name].filter(Boolean).join(' - '), r.unit, r.quantity, r.actualQuantity, r.amount, r.costCount ? r.actualAmount : null, r.costCount ? r.diff : null],
              styles: ['int', 'text', 'text', 'text', 'qty', 'qty', 'money', 'money', 'money'],
            }) as XlsxRow,
        ),
        { kind: 'total', cells: ['', '', 'Chi phí đã gắn dòng', '', '', '', '', lines.tagged, ''], styles: ['text', 'text', 'text', 'text', 'text', 'text', 'text', 'money', 'text'] },
        { kind: 'total', cells: ['', '', 'Chi phí chưa gắn dòng', '', '', '', '', lines.untagged, ''], styles: ['text', 'text', 'text', 'text', 'text', 'text', 'text', 'money', 'text'] },
      ],
    })
  }
  const file = buildXlsx(sheets, { title: `So sánh dự toán ${c.projectCode}`, creator: company.name })
  const name = `So sanh du toan thuc te ${c.projectCode}.xlsx`
  return new Response(new Uint8Array(file), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${name.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      'Cache-Control': 'no-store',
    },
  })
}
