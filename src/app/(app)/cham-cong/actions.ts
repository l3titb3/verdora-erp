'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/db'
import { requireUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { audit } from '@/lib/audit'
import { bool, num, str, type ActionState } from '@/lib/action'
import { parseDateOnly, todayVN } from '@/lib/rules/dates'
import {
  ATTENDANCE_CODES,
  annualLeaveEntitlement,
  checkEntry,
  checkLeave,
  checkOvertime,
  dateKey,
  defaultCode,
  employedOn,
  LEAVE_CODE,
  LEAVE_KINDS,
  leaveDates,
  leaveNoticeWarning,
  monthDays,
  overtimeKind,
  parseMonth,
  PERSONAL_REASONS,
  summarizeMonth,
  type AttendanceCode,
  type LeaveKind,
  type PersonalReason,
} from '@/lib/rules/attendance'
import { annualLeaveUsed, employeesInMonth, holidaySet, monthRange, overtimeHours, timesheetClosed } from '@/lib/queries/attendance'

function revalidate() {
  revalidatePath('/cham-cong', 'layout')
  revalidatePath('/viec-can-lam')
}

/** Tháng đã chốt công thì không sửa bảng công, đơn nghỉ, phiếu làm thêm của tháng đó */
async function closedError(d: Date): Promise<string | null> {
  const y = d.getUTCFullYear()
  const m = d.getUTCMonth() + 1
  return (await timesheetClosed(y, m)) ? `Tháng ${String(m).padStart(2, '0')}/${y} đã chốt công; Giám đốc mở lại trước khi sửa` : null
}

// ---------------------------------------------------------------- Ngày lễ, tết

export async function addHoliday(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageHr(user)) return { error: 'Chỉ Giám đốc, Phòng Hành chính - Kế toán nhập ngày nghỉ lễ, tết' }
  const date = parseDateOnly(str(fd, 'date'))
  const name = str(fd, 'name')
  if (!date) return { error: 'Nhập ngày' }
  if (!name) return { error: 'Nhập tên ngày lễ, tết' }
  const closed = await closedError(date)
  if (closed) return { error: closed }
  if (await prisma.holiday.findUnique({ where: { date } })) return { error: 'Ngày này đã có trong danh sách' }
  await prisma.$transaction(async (tx) => {
    await tx.holiday.create({ data: { date, name } })
    await audit(tx, { userId: user.id, action: 'TAO', entity: 'Holiday', entityId: dateKey(date), detail: name })
  })
  revalidate()
  return { ok: 'Đã thêm' }
}

export async function deleteHoliday(key: string, _prev: ActionState, _fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageHr(user)) return { error: 'Bạn không có quyền' }
  const date = parseDateOnly(key)
  if (!date) return { error: 'Ngày không hợp lệ' }
  const closed = await closedError(date)
  if (closed) return { error: closed }
  if (await prisma.attendance.findFirst({ where: { date, code: 'L' } })) return { error: 'Bảng công đã chấm L ngày này; sửa bảng công trước khi xóa' }
  await prisma.$transaction(async (tx) => {
    await tx.holiday.delete({ where: { date } })
    await audit(tx, { userId: user.id, action: 'XOA', entity: 'Holiday', entityId: key })
  })
  revalidate()
  return { ok: 'Đã xóa' }
}

// ---------------------------------------------------------------- Bảng chấm công

/** Điền công theo lịch cho mọi người trong tháng: chỉ điền ngày còn trống (X ngày làm việc, L ngày lễ) */
export async function fillMonth(key: string, _prev: ActionState, _fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageHr(user)) return { error: 'Chỉ Giám đốc, Phòng Hành chính - Kế toán chấm công' }
  const p = parseMonth(key)
  if (!p) return { error: 'Tháng không hợp lệ' }
  if (await timesheetClosed(p.year, p.month)) return { error: 'Tháng đã chốt công' }
  const [employees, holidays, existing] = await Promise.all([
    employeesInMonth(p.year, p.month),
    holidaySet([p.year]),
    prisma.attendance.findMany({ where: { date: monthRange(p.year, p.month) }, select: { employeeId: true, date: true } }),
  ])
  const have = new Set(existing.map((a) => `${a.employeeId}|${dateKey(a.date)}`))
  const data: Array<{ employeeId: string; date: Date; code: string; updatedById: string }> = []
  for (const e of employees) {
    for (const d of monthDays(p.year, p.month)) {
      if (!employedOn(d, e.startDate, e.leftDate) || have.has(`${e.id}|${dateKey(d)}`)) continue
      const code = defaultCode(d, holidays)
      if (code) data.push({ employeeId: e.id, date: d, code, updatedById: user.id })
    }
  }
  await prisma.$transaction(async (tx) => {
    if (data.length) await tx.attendance.createMany({ data })
    await audit(tx, { userId: user.id, action: 'CAP_NHAT', entity: 'Timesheet', entityId: key, detail: `Điền công theo lịch: ${data.length} ngày` })
  })
  revalidate()
  return { ok: `Đã điền ${data.length} ngày công còn trống` }
}

/** Lưu bảng công tháng của một người: ô code-YYYY-MM-DD (để trống = xóa), far-YYYY-MM-DD */
export async function saveEmployeeMonth(employeeId: string, key: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageHr(user)) return { error: 'Chỉ Giám đốc, Phòng Hành chính - Kế toán chấm công' }
  const p = parseMonth(key)
  if (!p) return { error: 'Tháng không hợp lệ' }
  if (await timesheetClosed(p.year, p.month)) return { error: 'Tháng đã chốt công' }
  const e = await prisma.employee.findUnique({ where: { id: employeeId } })
  if (!e) return { error: 'Không tìm thấy nhân viên' }
  const holidays = await holidaySet([p.year])
  const existing = new Map((await prisma.attendance.findMany({ where: { employeeId, date: monthRange(p.year, p.month) } })).map((a) => [dateKey(a.date), a]))
  const upserts: Array<{ date: Date; code: AttendanceCode; farSite: boolean; keepLeave: boolean }> = []
  const deletes: Date[] = []
  for (const d of monthDays(p.year, p.month)) {
    const k = dateKey(d)
    const raw = str(fd, `code-${k}`)
    const farSite = bool(fd, `far-${k}`)
    const prev = existing.get(k)
    if (!raw) {
      if (prev) deletes.push(d)
      continue
    }
    if (!(ATTENDANCE_CODES as readonly string[]).includes(raw)) return { error: `Ngày ${k}: ký hiệu không hợp lệ` }
    const code = raw as AttendanceCode
    if (!employedOn(d, e.startDate, e.leftDate)) return { error: `Ngày ${k}: nhân viên chưa vào làm hoặc đã nghỉ việc` }
    const err = checkEntry(d, code, holidays)
    if (err) return { error: `Ngày ${k}: ${err}` }
    if (farSite && code !== 'X' && code !== 'N') return { error: `Ngày ${k}: chỉ đánh dấu công trình ngoài 10 km cho ngày có làm việc (X, N)` }
    if (!prev || prev.code !== code || prev.farSite !== farSite) upserts.push({ date: d, code, farSite, keepLeave: !!prev && prev.code === code })
  }
  await prisma.$transaction(async (tx) => {
    if (deletes.length) await tx.attendance.deleteMany({ where: { employeeId, date: { in: deletes } } })
    for (const u of upserts) {
      await tx.attendance.upsert({
        where: { employeeId_date: { employeeId, date: u.date } },
        create: { employeeId, date: u.date, code: u.code, farSite: u.farSite, updatedById: user.id },
        // Đổi ký hiệu khác với đơn nghỉ đã duyệt thì bỏ liên kết với đơn
        update: { code: u.code, farSite: u.farSite, updatedById: user.id, ...(u.keepLeave ? {} : { leaveId: null }) },
      })
    }
    await audit(tx, { userId: user.id, action: 'CAP_NHAT', entity: 'Timesheet', entityId: `${key}/${e.code}`, detail: `${upserts.length} ngày sửa, ${deletes.length} ngày xóa` })
  })
  revalidate()
  return { ok: 'Đã lưu bảng công' }
}

/** Chốt công tháng: đủ công mọi ngày theo lịch, không còn đơn nghỉ, phiếu làm thêm chờ duyệt (02.4 Điều 11.3) */
export async function closeMonth(key: string, _prev: ActionState, _fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.approveTime(user)) return { error: 'Giám đốc chốt công tháng' }
  const p = parseMonth(key)
  if (!p) return { error: 'Tháng không hợp lệ' }
  if (await timesheetClosed(p.year, p.month)) return { error: 'Tháng đã chốt' }
  const r = monthRange(p.year, p.month)
  const [employees, holidays, entries, pendingLeave, pendingOt] = await Promise.all([
    employeesInMonth(p.year, p.month),
    holidaySet([p.year]),
    prisma.attendance.findMany({ where: { date: r } }),
    prisma.leaveRequest.count({ where: { status: 'CHO_DUYET', fromDate: { lt: r.lt }, toDate: { gte: r.gte } } }),
    prisma.overtime.count({ where: { status: 'CHO_DUYET', date: r } }),
  ])
  const missing = employees
    .map((e) => ({ e, s: summarizeMonth(entries.filter((a) => a.employeeId === e.id).map((a) => ({ date: a.date, code: a.code as AttendanceCode, farSite: a.farSite })), p.year, p.month, holidays, e.startDate, e.leftDate) }))
    .filter((x) => x.s.missing > 0)
  if (missing.length) return { error: `Còn ngày chưa chấm công: ${missing.map((x) => `${x.e.fullName} (${x.s.missing} ngày)`).join('; ')}` }
  if (pendingLeave || pendingOt) return { error: `Còn ${pendingLeave} đơn nghỉ, ${pendingOt} phiếu làm thêm giờ chờ duyệt trong tháng` }
  await prisma.$transaction(async (tx) => {
    await tx.timesheetMonth.upsert({ where: { id: key }, create: { id: key, closedAt: new Date(), closedById: user.id }, update: { closedAt: new Date(), closedById: user.id } })
    await audit(tx, { userId: user.id, action: 'DUYET', entity: 'Timesheet', entityId: key, detail: 'Chốt công tháng' })
  })
  revalidate()
  return { ok: 'Đã chốt công tháng' }
}

export async function reopenMonth(key: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.approveTime(user)) return { error: 'Giám đốc mở lại công tháng' }
  const reason = str(fd, 'reason')
  if (!reason) return { error: 'Ghi lý do mở lại' }
  if ((await prisma.payroll.findUnique({ where: { id: key } }))?.status === 'DA_DUYET') return { error: 'Bảng lương tháng đã duyệt; mở lại bảng lương trước khi mở lại công' }
  await prisma.$transaction(async (tx) => {
    await tx.timesheetMonth.update({ where: { id: key }, data: { closedAt: null, closedById: null } })
    await audit(tx, { userId: user.id, action: 'CAP_NHAT', entity: 'Timesheet', entityId: key, detail: `Mở lại công tháng: ${reason}` })
  })
  revalidate()
  return { ok: 'Đã mở lại' }
}

// ---------------------------------------------------------------- Đơn nghỉ

export async function createLeave(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageHr(user)) return { error: 'Phòng Hành chính - Kế toán ghi đơn nghỉ theo Mẫu BM-NS-08' }
  const employeeId = str(fd, 'employeeId')
  const kind = str(fd, 'kind') as LeaveKind | null
  const reasonRaw = str(fd, 'reason')
  const from = parseDateOnly(str(fd, 'fromDate'))
  const to = parseDateOnly(str(fd, 'toDate')) ?? from
  if (!employeeId) return { error: 'Chọn nhân viên' }
  if (!kind || !LEAVE_KINDS.includes(kind)) return { error: 'Chọn loại nghỉ' }
  if (!from || !to) return { error: 'Nhập ngày nghỉ' }
  const reason = kind === 'VIEC_RIENG' && reasonRaw && (PERSONAL_REASONS as readonly string[]).includes(reasonRaw) ? (reasonRaw as PersonalReason) : null
  const e = await prisma.employee.findUnique({ where: { id: employeeId } })
  if (!e) return { error: 'Không tìm thấy nhân viên' }
  if (!employedOn(from, e.startDate, e.leftDate) || !employedOn(to, e.startDate, e.leftDate)) return { error: 'Khoảng nghỉ ngoài thời gian làm việc của nhân viên' }
  for (const d of [from, to]) {
    const closed = await closedError(d)
    if (closed) return { error: closed }
  }
  const year = from.getUTCFullYear()
  const holidays = await holidaySet([year, to.getUTCFullYear()])
  const days = leaveDates(from, to, holidays).length
  const used = await annualLeaveUsed(e.id, year)
  const remaining = annualLeaveEntitlement(year, e.startDate, e.leftDate, holidays) - used.approved - used.pending
  const err = checkLeave({ kind, reason, from, to, days, annualRemaining: remaining })
  if (err) return { error: err }
  const overlap = await prisma.leaveRequest.findFirst({ where: { employeeId: e.id, status: { in: ['CHO_DUYET', 'DA_DUYET'] }, fromDate: { lte: to }, toDate: { gte: from } } })
  if (overlap) return { error: 'Trùng thời gian với đơn nghỉ khác của nhân viên' }
  const noticeWarning = leaveNoticeWarning(kind, from, days, todayVN(), holidays)
  await prisma.$transaction(async (tx) => {
    const l = await tx.leaveRequest.create({ data: { employeeId: e.id, kind, reason, fromDate: from, toDate: to, days, note: str(fd, 'note'), noticeWarning, createdById: user.id } })
    await audit(tx, { userId: user.id, action: 'TAO', entity: 'LeaveRequest', entityId: l.id, detail: `${e.code} ${kind} ${days} ngày` })
  })
  revalidate()
  return { ok: noticeWarning ? `Đã ghi đơn, chờ Giám đốc duyệt. Lưu ý: ${noticeWarning}` : 'Đã ghi đơn, chờ Giám đốc duyệt' }
}

/** Duyệt đơn nghỉ: ghi ký hiệu nghỉ vào bảng công các ngày làm việc theo lịch */
export async function decideLeave(id: string, approve: boolean, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.approveTime(user)) return { error: 'Giám đốc duyệt đơn nghỉ' }
  const l = await prisma.leaveRequest.findUnique({ where: { id }, include: { employee: true } })
  if (!l || l.status !== 'CHO_DUYET') return { error: 'Đơn không ở trạng thái chờ duyệt' }
  for (const d of [l.fromDate, l.toDate]) {
    const closed = await closedError(d)
    if (closed) return { error: closed }
  }
  const note = str(fd, 'decisionNote')
  if (!approve) {
    if (!note) return { error: 'Ghi lý do không duyệt' }
    await prisma.$transaction(async (tx) => {
      await tx.leaveRequest.update({ where: { id }, data: { status: 'TU_CHOI', decidedById: user.id, decidedAt: new Date(), decisionNote: note } })
      await audit(tx, { userId: user.id, action: 'TU_CHOI', entity: 'LeaveRequest', entityId: id, detail: note })
    })
    revalidate()
    return { ok: 'Đã ghi không duyệt' }
  }
  const year = l.fromDate.getUTCFullYear()
  const holidays = await holidaySet([year])
  if (l.kind === 'PHEP_NAM') {
    const used = await annualLeaveUsed(l.employeeId, year, l.id)
    const remaining = annualLeaveEntitlement(year, l.employee.startDate, l.employee.leftDate, holidays) - used.approved
    if (l.days > remaining) return { error: `Số ngày phép năm còn lại là ${remaining}` }
  }
  const code = LEAVE_CODE[l.kind as LeaveKind]
  await prisma.$transaction(async (tx) => {
    await tx.leaveRequest.update({ where: { id }, data: { status: 'DA_DUYET', decidedById: user.id, decidedAt: new Date(), decisionNote: note } })
    for (const d of leaveDates(l.fromDate, l.toDate, holidays)) {
      await tx.attendance.upsert({
        where: { employeeId_date: { employeeId: l.employeeId, date: d } },
        create: { employeeId: l.employeeId, date: d, code, leaveId: l.id, updatedById: user.id },
        update: { code, farSite: false, leaveId: l.id, updatedById: user.id },
      })
    }
    await audit(tx, { userId: user.id, action: 'DUYET', entity: 'LeaveRequest', entityId: id, detail: `${l.employee.code} ${l.kind} ${l.days} ngày` })
  })
  revalidate()
  return { ok: 'Đã duyệt; bảng công đã ghi ngày nghỉ' }
}

/** Hủy đơn: đơn đã duyệt thì xóa các ngày công ghi từ đơn để chấm lại */
export async function cancelLeave(id: string, _prev: ActionState, _fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  const l = await prisma.leaveRequest.findUnique({ where: { id } })
  if (!l || (l.status !== 'CHO_DUYET' && l.status !== 'DA_DUYET')) return { error: 'Đơn không thể hủy' }
  if (l.status === 'CHO_DUYET' ? !can.manageHr(user) : !can.approveTime(user)) return { error: 'Bạn không có quyền hủy đơn này' }
  for (const d of [l.fromDate, l.toDate]) {
    const closed = await closedError(d)
    if (closed) return { error: closed }
  }
  await prisma.$transaction(async (tx) => {
    await tx.attendance.deleteMany({ where: { leaveId: id } })
    await tx.leaveRequest.update({ where: { id }, data: { status: 'HUY' } })
    await audit(tx, { userId: user.id, action: 'HUY', entity: 'LeaveRequest', entityId: id })
  })
  revalidate()
  return { ok: 'Đã hủy đơn' }
}

// ---------------------------------------------------------------- Làm thêm giờ

export async function createOvertime(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageHr(user)) return { error: 'Phòng Hành chính - Kế toán ghi phiếu làm thêm giờ theo Mẫu BM-NS-09' }
  const employeeId = str(fd, 'employeeId')
  const date = parseDateOnly(str(fd, 'date'))
  const hours = num(fd, 'hours')
  const reason = str(fd, 'reason')
  const night = bool(fd, 'night')
  if (!employeeId) return { error: 'Chọn nhân viên' }
  if (!date) return { error: 'Nhập ngày làm thêm' }
  if (!reason) return { error: 'Ghi lý do làm thêm' }
  const e = await prisma.employee.findUnique({ where: { id: employeeId } })
  if (!e) return { error: 'Không tìm thấy nhân viên' }
  if (!employedOn(date, e.startDate, e.leftDate)) return { error: 'Ngày làm thêm ngoài thời gian làm việc của nhân viên' }
  const closed = await closedError(date)
  if (closed) return { error: closed }
  const holidays = await holidaySet([date.getUTCFullYear()])
  const att = await prisma.attendance.findUnique({ where: { employeeId_date: { employeeId, date } } })
  if (att && ['K', 'O', 'M'].includes(att.code)) return { error: 'Ngày này bảng công ghi nghỉ không lương, ốm hoặc ngừng việc' }
  const kind = overtimeKind(date, holidays, (att?.code as AttendanceCode | undefined) ?? null)
  const h = await overtimeHours(employeeId, date)
  const err = checkOvertime({ kind, hours: hours ?? 0, dayHours: h.dayHours, monthHours: h.monthHours, yearHours: h.yearHours, agreed: bool(fd, 'agreed') })
  if (err) return { error: err }
  await prisma.$transaction(async (tx) => {
    const o = await tx.overtime.create({
      data: { employeeId, date, kind, night, hours: hours!, timeRange: str(fd, 'timeRange'), reason, projectCode: str(fd, 'projectCode'), agreed: true, createdById: user.id },
    })
    await audit(tx, { userId: user.id, action: 'TAO', entity: 'Overtime', entityId: o.id, detail: `${e.code} ${dateKey(date)} ${hours} giờ` })
  })
  revalidate()
  return { ok: 'Đã ghi phiếu, chờ Giám đốc duyệt' }
}

export async function decideOvertime(id: string, approve: boolean, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.approveTime(user)) return { error: 'Giám đốc duyệt làm thêm giờ (Nội quy Điều 4.1)' }
  const o = await prisma.overtime.findUnique({ where: { id } })
  if (!o || o.status !== 'CHO_DUYET') return { error: 'Phiếu không ở trạng thái chờ duyệt' }
  const closed = await closedError(o.date)
  if (closed) return { error: closed }
  const note = str(fd, 'decisionNote')
  if (!approve && !note) return { error: 'Ghi lý do không duyệt' }
  if (approve) {
    const h = await overtimeHours(o.employeeId, o.date, o.id)
    const err = checkOvertime({ kind: o.kind as never, hours: o.hours, dayHours: h.dayHours, monthHours: h.monthHours, yearHours: h.yearHours, agreed: o.agreed })
    if (err) return { error: err }
  }
  await prisma.$transaction(async (tx) => {
    await tx.overtime.update({ where: { id }, data: { status: approve ? 'DA_DUYET' : 'TU_CHOI', decidedById: user.id, decidedAt: new Date(), decisionNote: note } })
    await audit(tx, { userId: user.id, action: approve ? 'DUYET' : 'TU_CHOI', entity: 'Overtime', entityId: id, detail: note ?? undefined })
  })
  revalidate()
  return { ok: approve ? 'Đã duyệt' : 'Đã ghi không duyệt' }
}

export async function cancelOvertime(id: string, _prev: ActionState, _fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  const o = await prisma.overtime.findUnique({ where: { id } })
  if (!o || (o.status !== 'CHO_DUYET' && o.status !== 'DA_DUYET')) return { error: 'Phiếu không thể hủy' }
  if (o.status === 'CHO_DUYET' ? !can.manageHr(user) : !can.approveTime(user)) return { error: 'Bạn không có quyền hủy phiếu này' }
  const closed = await closedError(o.date)
  if (closed) return { error: closed }
  await prisma.$transaction(async (tx) => {
    await tx.overtime.update({ where: { id }, data: { status: 'HUY' } })
    await audit(tx, { userId: user.id, action: 'HUY', entity: 'Overtime', entityId: id })
  })
  revalidate()
  return { ok: 'Đã hủy phiếu' }
}
