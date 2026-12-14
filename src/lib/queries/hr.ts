import { prisma } from '../db'
import { getCompany } from '../settings'
import { todayVN } from '../rules/dates'
import { effectiveTerms, laborAlerts, type LaborAlert, type LaborDoc, type LaborKind } from '../rules/labor'

export function toLaborDoc(c: { id: string; kind: string; status: string; startDate: Date; endDate: Date | null; positionId: string; gradeCode: string; step: number; salary: number; allowance: number; terminatedAt: Date | null }): LaborDoc {
  return { ...c, kind: c.kind as LaborKind, status: c.status as LaborDoc['status'] }
}

/** Nhân viên kèm điều khoản hợp đồng đang hiệu lực và cảnh báo; người đã nghỉ việc không có cảnh báo */
export async function employeesWithStatus(opts: { includeLeft: boolean }) {
  const today = todayVN()
  const [company, grades, employees] = await Promise.all([
    getCompany(),
    prisma.payGrade.findMany(),
    prisma.employee.findMany({
      where: opts.includeLeft ? {} : { OR: [{ leftDate: null }, { leftDate: { gte: today } }] },
      orderBy: { code: 'asc' },
      include: { position: true, contracts: true },
    }),
  ])
  const maxStep = new Map(grades.map((g) => [g.code, g.steps.length]))
  return employees.map((e) => {
    const docs = e.contracts.map(toLaborDoc)
    const left = !!e.leftDate && e.leftDate < today
    const current = effectiveTerms(docs, today)
    const alerts: LaborAlert[] = left ? [] : laborAlerts(docs, today, company.laborWarnDays, current ? (maxStep.get(current.gradeCode) ?? null) : null)
    return { e, current, alerts, left, drafts: e.contracts.filter((c) => c.status === 'NHAP').length }
  })
}
