import { getCurrentUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { buildXlsx } from '@/lib/xlsx'

/** Tệp mẫu nhập khối lượng dự toán: chỉ có dòng hướng dẫn và dòng tiêu đề, không có số liệu mẫu */
export async function GET() {
  const user = await getCurrentUser()
  if (!user) return new Response('Chưa đăng nhập', { status: 401 })
  if (user.mustChangePassword) return new Response('Cần đổi mật khẩu trước', { status: 403 })
  if (!can.estimate(user)) return new Response('Không có quyền', { status: 403 })
  const file = buildXlsx(
    [
      {
        name: 'Khoi luong',
        widths: [24, 16, 50, 10, 14, 40],
        rows: [
          { kind: 'title', cells: ['BẢNG KHỐI LƯỢNG NHẬP DỰ TOÁN'] },
          { kind: 'note', cells: ['Bắt buộc: cột Mã hiệu (mã định mức đã duyệt, mã tài nguyên báo giá, hoặc "BG" kèm đúng tên hạng mục báo giá) và cột Khối lượng (số lớn hơn 0).'] },
          { kind: 'note', cells: ['Cột Đơn vị nếu ghi phải trùng đơn vị của định mức (ví dụ 100m3). Dòng chỉ có tên (không mã) được lấy làm hạng mục cho các dòng phía dưới khi bỏ trống cột Hạng mục.'] },
          { kind: 'header', cells: ['Hạng mục', 'Mã hiệu', 'Nội dung công việc', 'Đơn vị', 'Khối lượng', 'Diễn giải khối lượng'] },
        ],
      },
    ],
    { title: 'Mẫu nhập khối lượng dự toán' },
  )
  const name = 'Mau nhap khoi luong du toan.xlsx'
  return new Response(new Uint8Array(file), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${name}"`,
      'Cache-Control': 'no-store',
    },
  })
}
