import { prisma } from '../db'
import { monthDays, monthKey, summarizeMonth, type AttendanceCode } from '../rules/attendance'

/** Tập ngày lễ, tết (YYYY-MM-DD) của các năm */
export async function holidaySet(years: number[]): Promise<Set<string>> {
  const list = await prisma.holiday.findMany({
    where: { OR: years.map((y) => ({ date: { gte: new Date(Date.UTC(y, 0, 1)), lt: new Date(Date.UTC(y + 1, 0, 1)) } })) },
  })
  return new Set(list.map((h) => h.date.toISOString().slice(0, 10)))
}

export function monthRange(year: number, month: number) {
  return { gte: new Date(Date.UTC(year, month - 1, 1)), lt: new Date(Date.UTC(year, month, 1)) }
}

export function yearRange(year: number) {
  return { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) }
}

/** Nhân viên còn làm việc ít nhất 01 ngày trong tháng */
export async function employeesInMonth(year: number, month: number) {
  const r = monthRange(year, month)
  return prisma.employee.findMany({
    where: { startDate: { lt: r.lt }, OR: [{ leftDate: null }, { leftDate: { gte: r.gte } }] },
    orderBy: { code: 'asc' },
    include: { position: true },
  })
}

export async function timesheetClosed(year: number, month: number) {
  const t = await prisma.timesheetMonth.findUnique({ where: { id: monthKey(year, month) }, include: { closedBy: { select: { name: true } } } })
  return t?.closedAt ? t : null
}

/** Bảng công tháng: tổng hợp công, giờ làm thêm đã duyệt theo loại */
export async function monthTimesheet(year: number, month: number) {
  const r = monthRange(year, month)
  const [employees, holidays, entries, overtime] = await Promise.all([
    employeesInMonth(year, month),
    holidaySet([year]),
    prisma.attendance.findMany({ where: { date: r } }),
    prisma.overtime.findMany({ where: { date: r, status: 'DA_DUYET' } }),
  ])
  return {
    holidays,
    days: monthDays(year, month),
    rows: employees.map((e) => {
      const mine = entries.filter((a) => a.employeeId === e.id)
      const ot = overtime.filter((o) => o.employeeId === e.id)
      const otBy = (kind: string, night: boolean) => ot.filter((o) => o.kind === kind && o.night === night).reduce((s, o) => s + o.hours, 0)
      return {
        e,
        entries: mine,
        summary: summarizeMonth(mine.map((a) => ({ date: a.date, code: a.code as AttendanceCode, farSite: a.farSite })), year, month, holidays, e.startDate, e.leftDate),
        overtime: {
          total: ot.reduce((s, o) => s + o.hours, 0),
          dayNormal: otBy('NGAY_THUONG', false),
          dayRest: otBy('NGHI_TUAN', false),
          dayHoliday: otBy('LE_TET', false),
          night: ot.filter((o) => o.night).reduce((s, o) => s + o.hours, 0),
        },
      }
    }),
  }
}

/** Giờ làm thêm đã duyệt và đang chờ duyệt của một người (để kiểm tra giới hạn) */
export async function overtimeHours(employeeId: string, date: Date, excludeId?: string) {
  const year = date.getUTCFullYear()
  const month = date.getUTCMonth() + 1
  const list = await prisma.overtime.findMany({
    where: { employeeId, date: yearRange(year), status: { in: ['CHO_DUYET', 'DA_DUYET'] }, ...(excludeId ? { id: { not: excludeId } } : {}) },
  })
  const mr = monthRange(year, month)
  return {
    dayHours: list.filter((o) => o.date.getTime() === date.getTime()).reduce((s, o) => s + o.hours, 0),
    monthHours: list.filter((o) => o.date >= mr.gte && o.date < mr.lt).reduce((s, o) => s + o.hours, 0),
    yearHours: list.reduce((s, o) => s + o.hours, 0),
    dayDaytime: list.some((o) => o.date.getTime() === date.getTime() && !o.night),
  }
}

/** Ngày phép năm đã nghỉ (đơn đã duyệt) và đang chờ duyệt trong năm */
export async function annualLeaveUsed(employeeId: string, year: number, excludeId?: string) {
  const list = await prisma.leaveRequest.findMany({
    where: { employeeId, kind: 'PHEP_NAM', fromDate: yearRange(year), status: { in: ['CHO_DUYET', 'DA_DUYET'] }, ...(excludeId ? { id: { not: excludeId } } : {}) },
  })
  return {
    approved: list.filter((l) => l.status === 'DA_DUYET').reduce((s, l) => s + l.days, 0),
    pending: list.filter((l) => l.status === 'CHO_DUYET').reduce((s, l) => s + l.days, 0),
  }
}
