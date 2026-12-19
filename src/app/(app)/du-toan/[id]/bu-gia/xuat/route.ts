import { notFound } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { estimateScope } from '@/lib/permissions'
import { getCompany } from '@/lib/settings'
import { estimateAdjustment, estimateNumberLabel, loadEstimate } from '@/lib/queries/estimate'
import { formatDate } from '@/lib/rules/dates'
import { buildXlsx, type XlsxRow } from '@/lib/xlsx'

/** Tải bảng bù chênh lệch giá vật liệu dạng Excel */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser()
  if (!user) return new Response('Chưa đăng nhập', { status: 401 })
  if (user.mustChangePassword) return new Response('Cần đổi mật khẩu trước', { status: 403 })
  const { id } = await params
  const visible = await prisma.estimate.findFirst({ where: { AND: [{ id }, estimateScope(user)] }, select: { id: true } })
  if (!visible) notFound()
  const bang = new URL(request.url).searchParams.get('bang') ?? undefined
  const [e, company] = await Promise.all([loadEstimate(id), getCompany()])
  const { table, result } = await estimateAdjustment(e, company.estimatePriceStaleMonths, bang)
  if (!table || !result) return new Response('Chưa chọn bảng giá vật liệu mới đã duyệt', { status: 400 })
  const label = estimateNumberLabel(e)
  const money = ['int', 'text', 'text', 'text', 'qty', 'money', 'money', 'money', 'money'] as const
  const rows: XlsxRow[] = [
    { kind: 'title', cells: [company.name] },
    { kind: 'subtitle', cells: [`Bảng bù chênh lệch giá vật liệu - dự toán ${label} - ${e.title}`] },
    { kind: 'note', cells: [`Giá dự toán: ${e.materialTable?.name ?? '-'}; giá mới: ${table.name} (áp dụng ${formatDate(table.effectiveDate)}). Giá chưa VAT, làm tròn từng dòng.${e.status === 'DA_DUYET' ? '' : ' DỰ TOÁN CHƯA DUYỆT.'}`] },
    { kind: 'header', cells: ['STT', 'Mã', 'Vật liệu', 'ĐVT', 'Khối lượng', 'Giá dự toán', 'Giá mới', 'Chênh lệch đơn giá', 'Thành tiền chênh lệch'] },
    ...result.rows.map((r, i) => ({ cells: [i + 1, r.code, r.name, r.unit, r.quantity, r.oldPrice, r.newPrice, r.diffUnit, r.diffAmount], styles: [...money] }) as XlsxRow),
    { kind: 'total', cells: ['', '', 'Cộng tăng', '', '', '', '', '', result.increase], styles: [...money] },
    { kind: 'total', cells: ['', '', 'Cộng giảm', '', '', '', '', '', result.decrease], styles: [...money] },
    { kind: 'total', cells: ['', '', 'Chênh lệch bù (+) / trừ (-)', '', '', '', '', '', result.total], styles: [...money] },
    ...result.notInNew.map((m) => ({ kind: 'note', cells: [`Không tính bù: ${m.code} - ${m.name} (không có trong bảng giá mới)`] }) as XlsxRow),
    ...result.noOldPrice.map((m) => ({ kind: 'note', cells: [`Không tính bù: ${m.code} - ${m.name} (dự toán chưa có giá)`] }) as XlsxRow),
  ]
  const file = buildXlsx([{ name: 'Bu gia', widths: [6, 14, 44, 10, 14, 14, 14, 16, 18], rows }], { title: `Bù giá ${label}`, creator: company.name })
  const name = `Bu gia vat lieu ${label}.xlsx`
  return new Response(new Uint8Array(file), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${name.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      'Cache-Control': 'no-store',
    },
  })
}
