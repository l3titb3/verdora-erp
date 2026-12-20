import { createHash } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { getCurrentUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { estimateScope } from '@/lib/permissions'
import { CadReadError, readCadFile } from '@/lib/cad/read'
import { saveCadAnalysis } from '@/lib/cad/save'

/** Dung lượng tối đa một file bản vẽ tải lên (bản vẽ mặt bằng Dốc Đá Trắng lớn nhất khoảng 13 MB) */
const MAX_BYTES = 100 * 1024 * 1024

const json = (body: unknown, status = 200) => Response.json(body, { status })

/** Tải bản vẽ DWG/DXF lên, đọc và phân loại ký hiệu; file gốc xóa ngay sau khi đọc, chỉ lưu kết quả */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser()
  if (!user) return json({ error: 'Chưa đăng nhập' }, 401)
  if (user.mustChangePassword) return json({ error: 'Cần đổi mật khẩu trước' }, 403)
  // Chống gửi biểu mẫu từ trang khác (Server Action tự kiểm tra; Route Handler phải tự làm)
  const origin = request.headers.get('origin')
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host')
  if (!origin || !host || new URL(origin).host !== host) return json({ error: 'Yêu cầu không hợp lệ' }, 403)

  const { id } = await params
  const e = await prisma.estimate.findFirst({ where: { AND: [{ id }, estimateScope(user)] }, select: { id: true, status: true, createdById: true, archivedAt: true } })
  if (!e) return json({ error: 'Không tìm thấy dự toán' }, 404)
  if (!can.estimate(user) || !can.editEstimate(user, e)) return json({ error: 'Bạn không có quyền sửa dự toán này' }, 403)
  if (e.status !== 'NHAP' || e.archivedAt) return json({ error: 'Chỉ đọc bản vẽ cho dự toán nháp. Dự toán đã duyệt thì tạo phiên bản mới.' }, 400)

  let fd: FormData
  try {
    fd = await request.formData()
  } catch {
    return json({ error: 'Không đọc được file gửi lên' }, 400)
  }
  const file = fd.get('file')
  if (!(file instanceof File) || file.size === 0) return json({ error: 'Chọn file bản vẽ .dwg hoặc .dxf' }, 400)
  if (file.size > MAX_BYTES) return json({ error: 'File lớn hơn 100 MB. Tách bớt bản vẽ (chỉ giữ mặt bằng cây xanh) rồi tải lại.' }, 400)
  const ext = path.extname(file.name).toLowerCase().slice(1)
  if (ext !== 'dwg' && ext !== 'dxf') return json({ error: 'Chỉ nhận file .dwg hoặc .dxf (bản vẽ 2D)' }, 400)

  const dir = await mkdtemp(path.join(tmpdir(), 'verdora-cad-'))
  try {
    const buf = Buffer.from(await file.arrayBuffer())
    const input = path.join(dir, `drawing.${ext}`)
    await writeFile(input, buf)
    const model = await readCadFile(input, ext, dir)
    if (!model.inserts.length) return json({ error: 'Bản vẽ không có ký hiệu (khối) nào trong không gian mô hình. Kiểm tra lại file mặt bằng.' }, 400)
    const sha256 = createHash('sha256').update(buf).digest('hex')
    const saved = await saveCadAnalysis({ estimateId: id, userId: user.id, fileName: file.name.slice(0, 200), fileSize: file.size, sha256, model })
    return json({ ok: true, id: saved.id, symbols: saved.analysis.symbols.length, areas: saved.analysis.areas.length })
  } catch (err) {
    if (err instanceof CadReadError) return json({ error: err.message }, 400)
    console.error('Đọc bản vẽ lỗi', err)
    return json({ error: 'Không đọc được bản vẽ. File có thể hỏng hoặc phiên bản chưa hỗ trợ; thử lưu lại thành DXF.' }, 500)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
