'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { prisma } from '@/lib/db'
import { requireUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { audit } from '@/lib/audit'
import { bool, num, str, type ActionState } from '@/lib/action'
import { parseMonth } from '@/lib/rules/attendance'
import { boardScore, checkActual, checkItems, KPI_KINDS, kpiGrade, type KpiKind } from '@/lib/rules/kpi'
import { employeesInMonth } from '@/lib/queries/attendance'
import { getPayrollPolicy } from '@/lib/queries/payroll'
import { asKind, BOARD_KPI_NOTE, DIRECTOR_POSITION, kpiApplies, sheetScore, usableTemplate } from '@/lib/queries/kpi'

/** Số dòng chỉ tiêu tối đa trên một phiếu (quy chế: 04 - 06; bộ chỉ tiêu Giám đốc có 07) */
const MAX_ITEMS = 10

function revalidate(id?: string) {
  revalidatePath('/kpi', 'layout')
  if (id) revalidatePath(`/kpi/${id}`)
  revalidatePath('/bang-luong')
  revalidatePath('/viec-can-lam')
}

async function payrollApproved(month: string) {
  return (await prisma.payroll.findUnique({ where: { id: month } }))?.status === 'DA_DUYET'
}

/** Tạo phiếu KPI tháng từ bộ chỉ tiêu mẫu (02.9 "Bo chi tieu"); chỉ tiêu, trọng số điều chỉnh khi giao */
async function createFromTemplate(month: string, employee: { id: string; positionId: string; position: { name: string; department: string } }, templateCode: string | null, userId: string) {
  const template = templateCode ? await prisma.kpiTemplate.findUnique({ where: { code: templateCode }, include: { items: { orderBy: { sortOrder: 'asc' } } } }) : null
  return prisma.$transaction(async (tx) => {
    const sheet = await tx.kpiSheet.create({
      data: {
        month,
        employeeId: employee.id,
        templateCode: template?.code ?? null,
        positionName: employee.position.name,
        forDirector: employee.positionId === DIRECTOR_POSITION,
        boardComposite: employee.position.department === 'BGD' && employee.positionId !== DIRECTOR_POSITION,
        createdById: userId,
        items: { create: (template?.items ?? []).map((i) => ({ sortOrder: i.sortOrder, name: i.name, kind: i.kind, weightPct: i.weightPct })) },
      },
    })
    await audit(tx, { userId, action: 'TAO', entity: 'KpiSheet', entityId: sheet.id, detail: `${month} ${template?.code ?? 'không theo mẫu'}` })
    return sheet
  })
}

export async function createKpiSheet(month: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageHr(user)) return { error: 'Chỉ Phòng Hành chính - Kế toán, Giám đốc lập phiếu KPI' }
  const m = parseMonth(month)
  if (!m) return { error: 'Tháng không hợp lệ' }
  const employeeId = str(fd, 'employeeId')
  const employee = (await employeesInMonth(m.year, m.month)).find((e) => e.id === employeeId)
  if (!employee) return { error: 'Chọn nhân viên làm việc trong tháng' }
  if (!kpiApplies(employee.position)) return { error: `${BOARD_KPI_NOTE}: chưa lập phiếu cho ${employee.position.name}` }
  if (await prisma.kpiSheet.findUnique({ where: { month_employeeId: { month, employeeId: employee.id } } })) return { error: 'Nhân viên đã có phiếu KPI tháng này' }
  const templateCode = str(fd, 'templateCode')
  if (templateCode) {
    const t = await prisma.kpiTemplate.findUnique({ where: { code: templateCode }, include: { positions: { select: { department: true } } } })
    if (!t || !usableTemplate(t)) return { error: `${BOARD_KPI_NOTE}: chọn bộ chỉ tiêu cấp phòng` }
  }
  const sheet = await createFromTemplate(month, employee, templateCode, user.id)
  revalidate()
  redirect(`/kpi/${sheet.id}`)
}

/** Lập phiếu cho mọi nhân viên trong tháng chưa có phiếu và chức danh có bộ chỉ tiêu mặc định */
export async function createKpiSheetsForMonth(month: string, _prev: ActionState, _fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageHr(user)) return { error: 'Chỉ Phòng Hành chính - Kế toán, Giám đốc lập phiếu KPI' }
  const m = parseMonth(month)
  if (!m) return { error: 'Tháng không hợp lệ' }
  const [employees, existing] = await Promise.all([employeesInMonth(m.year, m.month), prisma.kpiSheet.findMany({ where: { month }, select: { employeeId: true } })])
  const has = new Set(existing.map((s) => s.employeeId))
  const todo = employees.filter((e) => !has.has(e.id) && e.position.kpiTemplateCode && kpiApplies(e.position))
  for (const e of todo) await createFromTemplate(month, e, e.position.kpiTemplateCode, user.id)
  revalidate()
  return { ok: todo.length ? `Đã lập ${todo.length} phiếu` : 'Không có nhân viên cần lập phiếu theo bộ chỉ tiêu mặc định' }
}

/** Soạn chỉ tiêu: tên, loại, trọng số, kế hoạch, nguồn số liệu (02.5 Điều 2; 02.9 phiếu KPI) */
export async function saveKpiItems(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageHr(user)) return { error: 'Bạn không có quyền' }
  const sheet = await prisma.kpiSheet.findUnique({ where: { id } })
  if (!sheet) return { error: 'Không tìm thấy phiếu' }
  if (sheet.status !== 'NHAP') return { error: 'Phiếu đã giao; người giao trả về soạn trước khi sửa chỉ tiêu' }
  const rows: Array<{ name: string; kind: KpiKind; weightPct: number; plan: number | null; evidence: string | null }> = []
  for (let i = 0; i < MAX_ITEMS; i++) {
    const name = str(fd, `name-${i}`)
    if (!name) continue
    const kind = str(fd, `kind-${i}`)
    if (!kind || !(KPI_KINDS as readonly string[]).includes(kind)) return { error: `${name}: chọn loại chỉ tiêu` }
    const weightPct = num(fd, `weight-${i}`)
    if (weightPct === null) return { error: `${name}: nhập trọng số (%)` }
    const k = kind as KpiKind
    const plan = k === 'DAT' ? 1 : num(fd, `plan-${i}`)
    rows.push({ name, kind: k, weightPct, plan, evidence: str(fd, `evidence-${i}`) })
  }
  const { errors } = checkItems(rows)
  if (errors.length) return { error: errors.join('; ') }
  await prisma.$transaction(async (tx) => {
    await tx.kpiItem.deleteMany({ where: { sheetId: id } })
    await tx.kpiItem.createMany({ data: rows.map((r, i) => ({ sheetId: id, sortOrder: i + 1, ...r })) })
    await tx.kpiSheet.update({ where: { id }, data: { note: str(fd, 'note') } })
    await audit(tx, { userId: user.id, action: 'SUA', entity: 'KpiSheet', entityId: id, detail: rows.map((r) => `${r.name} ${r.weightPct}%`).join('; ') })
  })
  revalidate(id)
  return { ok: 'Đã lưu chỉ tiêu' }
}

/** Giao chỉ tiêu: Giám đốc (phiếu Giám đốc: Chủ tịch HĐTV); sau khi giao không sửa kế hoạch */
export async function assignKpiSheet(id: string, _prev: ActionState, _fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  const sheet = await prisma.kpiSheet.findUnique({ where: { id }, include: { items: true } })
  if (!sheet) return { error: 'Không tìm thấy phiếu' }
  if (!can.decideKpi(user, sheet)) return { error: sheet.forDirector ? 'Phiếu KPI của Giám đốc do Chủ tịch HĐTV giao' : 'Giám đốc giao chỉ tiêu' }
  if (sheet.status !== 'NHAP') return { error: 'Phiếu đã giao' }
  const { errors } = checkItems(sheet.items.map((i) => ({ ...i, kind: asKind(i.kind) })))
  if (errors.length) return { error: errors.join('; ') }
  await prisma.$transaction(async (tx) => {
    await tx.kpiSheet.update({ where: { id }, data: { status: 'DA_GIAO', assignedById: user.id, assignedAt: new Date() } })
    await audit(tx, { userId: user.id, action: 'DUYET', entity: 'KpiSheet', entityId: id, detail: 'Giao chỉ tiêu' })
  })
  revalidate(id)
  return { ok: 'Đã giao chỉ tiêu' }
}

/** Nhập số thực hiện, kỷ luật, sự cố an toàn (02.5 Điều 5; Điều 12 bước 3 - 5) */
export async function saveKpiActuals(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageHr(user)) return { error: 'Bạn không có quyền' }
  const sheet = await prisma.kpiSheet.findUnique({ where: { id }, include: { items: { orderBy: { sortOrder: 'asc' } } } })
  if (!sheet) return { error: 'Không tìm thấy phiếu' }
  if (sheet.status !== 'DA_GIAO') return { error: sheet.status === 'NHAP' ? 'Phiếu chưa giao chỉ tiêu' : 'Phiếu đã duyệt; mở lại trước khi sửa' }
  const policy = await getPayrollPolicy()
  const items: Array<(typeof sheet.items)[number]> = []
  for (const i of sheet.items) {
    const raw = str(fd, `actual-${i.id}`)
    const actual = raw === null ? null : num(fd, `actual-${i.id}`)
    if (raw !== null && actual === null) return { error: `${i.name}: số thực hiện không hợp lệ` }
    const bad = checkActual(asKind(i.kind), actual)
    if (bad) return { error: `${i.name}: ${bad}` }
    items.push({ ...i, actual, evidence: str(fd, `evidence-${i.id}`) ?? i.evidence })
  }
  const s = sheetScore(items, policy.kpiCapPct)
  await prisma.$transaction(async (tx) => {
    for (const [n, i] of items.entries()) await tx.kpiItem.update({ where: { id: i.id }, data: { actual: i.actual, evidence: i.evidence, rate: s.rows[n].rate, points: s.rows[n].points } })
    await tx.kpiSheet.update({ where: { id }, data: { ownScore: s.total, disciplined: bool(fd, 'disciplined'), safetyIncident: bool(fd, 'safetyIncident'), note: str(fd, 'note') } })
    await audit(tx, { userId: user.id, action: 'SUA', entity: 'KpiSheet', entityId: id, detail: `Thực hiện: ${s.total} điểm` })
  })
  revalidate(id)
  return { ok: `Đã lưu: ${s.total.toLocaleString('vi-VN')} điểm` }
}

/** Duyệt, công bố kết quả (02.5 Điều 12 bước 6). Phó Giám đốc: cần phiếu KPI Giám đốc tháng đã duyệt. */
export async function approveKpiSheet(id: string, _prev: ActionState, _fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  const sheet = await prisma.kpiSheet.findUnique({ where: { id }, include: { items: true } })
  if (!sheet) return { error: 'Không tìm thấy phiếu' }
  if (!can.decideKpi(user, sheet)) return { error: sheet.forDirector ? 'Kết quả KPI của Giám đốc do Chủ tịch HĐTV duyệt' : 'Giám đốc duyệt kết quả KPI' }
  if (sheet.status !== 'DA_GIAO') return { error: sheet.status === 'NHAP' ? 'Phiếu chưa giao chỉ tiêu' : 'Đã duyệt' }
  const missing = sheet.items.filter((i) => i.actual === null).map((i) => i.name)
  if (missing.length) return { error: `Chưa nhập thực hiện: ${missing.join('; ')}` }
  if (await payrollApproved(sheet.month)) return { error: 'Bảng lương tháng đã duyệt; Giám đốc mở lại bảng lương trước' }
  const policy = await getPayrollPolicy()
  const own = sheetScore(sheet.items, policy.kpiCapPct).total
  let score = own
  if (sheet.boardComposite) {
    const ceo = await prisma.kpiSheet.findFirst({ where: { month: sheet.month, forDirector: true, status: 'DA_DUYET' } })
    if (!ceo || ceo.score === null) return { error: 'Chưa có kết quả KPI Giám đốc tháng đã duyệt (điểm Phó Giám đốc = 70% điểm khối + 30% điểm KPI Giám đốc)' }
    score = boardScore(own, ceo.score)
  }
  await prisma.$transaction(async (tx) => {
    await tx.kpiSheet.update({ where: { id }, data: { status: 'DA_DUYET', ownScore: own, score, grade: kpiGrade(score).grade, approvedById: user.id, approvedAt: new Date() } })
    await audit(tx, { userId: user.id, action: 'DUYET', entity: 'KpiSheet', entityId: id, detail: `${score} điểm` })
  })
  revalidate(id)
  return { ok: 'Đã duyệt kết quả' }
}

/** Người giao trả phiếu về bước trước: đã duyệt về đã giao, đã giao về soạn chỉ tiêu; phải ghi lý do */
export async function reopenKpiSheet(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  const sheet = await prisma.kpiSheet.findUnique({ where: { id } })
  if (!sheet) return { error: 'Không tìm thấy phiếu' }
  if (!can.decideKpi(user, sheet)) return { error: 'Bạn không có quyền' }
  const reason = str(fd, 'reason')
  if (!reason) return { error: 'Nhập lý do' }
  if (sheet.status === 'NHAP') return { error: 'Phiếu đang soạn' }
  if (await payrollApproved(sheet.month)) return { error: 'Bảng lương tháng đã duyệt; Giám đốc mở lại bảng lương trước' }
  if (sheet.status === 'DA_DUYET' && sheet.forDirector) {
    const board = await prisma.kpiSheet.count({ where: { month: sheet.month, boardComposite: true, status: 'DA_DUYET' } })
    if (board) return { error: 'Kết quả Phó Giám đốc đã dùng điểm KPI Giám đốc; mở lại phiếu Phó Giám đốc trước' }
  }
  const back = sheet.status === 'DA_DUYET' ? { status: 'DA_GIAO', approvedById: null, approvedAt: null, score: null, grade: null } : { status: 'NHAP', assignedById: null, assignedAt: null }
  await prisma.$transaction(async (tx) => {
    await tx.kpiSheet.update({ where: { id }, data: back })
    await audit(tx, { userId: user.id, action: 'MO_LAI', entity: 'KpiSheet', entityId: id, detail: reason })
  })
  revalidate(id)
  return { ok: 'Đã trả về' }
}

/** Xóa phiếu đang soạn (lập nhầm) */
export async function deleteKpiSheet(id: string, _prev: ActionState, _fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageHr(user)) return { error: 'Bạn không có quyền' }
  const sheet = await prisma.kpiSheet.findUnique({ where: { id } })
  if (!sheet) return { error: 'Không tìm thấy phiếu' }
  if (sheet.status !== 'NHAP') return { error: 'Chỉ xóa phiếu đang soạn' }
  await prisma.$transaction(async (tx) => {
    await tx.kpiSheet.delete({ where: { id } })
    await audit(tx, { userId: user.id, action: 'XOA', entity: 'KpiSheet', entityId: id, detail: sheet.month })
  })
  revalidate()
  redirect(`/kpi?thang=${sheet.month}`)
}
