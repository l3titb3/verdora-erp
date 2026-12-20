import { prisma } from '@/lib/db'
import type { CasualPolicy } from '@/lib/rules/casual'
import { getPayrollPolicy } from './payroll'

export const CASUAL_STATUS: Record<string, { label: string; tone: 'gray' | 'amber' | 'green' }> = {
  NHAP: { label: 'Chờ Giám đốc duyệt', tone: 'amber' },
  DA_DUYET: { label: 'Đã duyệt, chờ chi', tone: 'green' },
  DA_CHI: { label: 'Đã chi', tone: 'gray' },
}

/** Tham số công nhật, khoán lấy từ tham số tiền lương (02.4) */
export async function getCasualPolicy(): Promise<CasualPolicy> {
  const p = await getPayrollPolicy()
  return {
    minHourlyWage: p.minHourlyWage,
    coBhxhPct: p.coBhxhPct,
    coBhytPct: p.coBhytPct,
    coBhtnPct: p.coBhtnPct,
    shortTermTaxPct: p.shortTermTaxPct,
    shortTermTaxThreshold: p.shortTermTaxThreshold,
    cashPayLimit: p.cashPayLimit,
    casualPayPeriodDays: p.casualPayPeriodDays,
  }
}

/** Công trình đang thực hiện để ghi chi phí nhân công (đã ký, chưa chốt quyết toán) */
export async function openProjects() {
  const rows = await prisma.contract.findMany({
    where: { status: { in: ['DA_KY', 'HOAN_THANH'] }, projectCode: { not: null }, OR: [{ budget: null }, { budget: { settledAt: null } }] },
    orderBy: { projectCode: 'asc' },
    select: { id: true, projectCode: true, title: true, budget: { select: { status: true } } },
  })
  return rows.map((c) => ({ id: c.id, label: `${c.projectCode} - ${c.title}`, budgetApproved: c.budget?.status === 'DA_DUYET' }))
}

/** Các kỳ công nhật khác của cùng người làm, để phát hiện việc chia nhỏ hợp đồng dưới 01 tháng */
export async function otherCasualPeriods(workerId: string, excludeId?: string) {
  const rows = await prisma.casualPayment.findMany({
    where: { workerId, kind: 'CONG_NHAT', ...(excludeId ? { id: { not: excludeId } } : {}) },
    select: { fromDate: true, toDate: true },
  })
  return rows.map((r) => ({ from: r.fromDate, to: r.toDate }))
}

export async function loadCasualPayment(id: string) {
  return prisma.casualPayment.findUnique({
    where: { id },
    include: {
      worker: true,
      contract: { select: { id: true, projectCode: true, title: true } },
      createdBy: { select: { name: true } },
      approvedBy: { select: { name: true } },
      paidBy: { select: { name: true } },
    },
  })
}

/** Tổng hợp khấu trừ thuế TNCN theo tháng chi trả, theo người nhận (căn cứ kê khai thuế TNCN khấu trừ tại nguồn) */
export function taxSummary(rows: Array<{ workerId: string; worker: { fullName: string; hasTaxCode: boolean }; taxable: number; pit: number }>) {
  const map = new Map<string, { name: string; hasTaxCode: boolean; count: number; taxable: number; pit: number }>()
  for (const r of rows) {
    const s = map.get(r.workerId) ?? { name: r.worker.fullName, hasTaxCode: r.worker.hasTaxCode, count: 0, taxable: 0, pit: 0 }
    s.count++
    s.taxable += r.taxable
    s.pit += r.pit
    map.set(r.workerId, s)
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'vi'))
}
