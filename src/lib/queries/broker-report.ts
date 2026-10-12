import { prisma } from '../db'
import { getCompany } from '../settings'
import { brokerEntitlement, quarterRange } from '../rules/brokerage'

/** Hợp đồng có chi phí môi giới, số được hưởng và đã chi */
export async function brokerContracts() {
  const company = await getCompany()
  const rows = await prisma.contract.findMany({
    where: { brokerRegistrationId: { not: null }, status: { not: 'HUY' } },
    orderBy: { createdAt: 'desc' },
    include: {
      customer: { select: { name: true } },
      brokerRegistration: { select: { name: true, kind: true } },
      receivables: { select: { paidAmount: true, isAdvance: true } },
      brokerPayouts: { select: { amount: true, status: true } },
    },
  })
  return rows.map((c) => {
    const deposit = c.receivables.filter((r) => r.isAdvance).reduce((s, r) => s + r.paidAmount, 0)
    const collected = c.receivables.reduce((s, r) => s + r.paidAmount, 0)
    const { entitled } = brokerEntitlement({ fee: c.brokerFee, contractTotal: c.total, deposit, collected }, company)
    const paid = c.brokerPayouts.filter((p) => p.status === 'DA_CHI').reduce((s, p) => s + p.amount, 0)
    const pending = c.brokerPayouts.filter((p) => p.status === 'DE_NGHI' || p.status === 'DA_DUYET').reduce((s, p) => s + p.amount, 0)
    return { ...c, entitled, paid, pending }
  })
}

/** QC-KD-01 Điều 8.3: Bảng tổng hợp chi phí môi giới theo người nhận, mã công trình (khoản đã chuyển khoản trong quý) */
export async function quarterlyBrokerReport(year: number, quarter: number) {
  const { from, to } = quarterRange(year, quarter)
  const payouts = await prisma.brokerPayout.findMany({
    where: { status: 'DA_CHI', paidDate: { gte: from, lt: to } },
    orderBy: { paidDate: 'asc' },
    include: {
      contract: {
        select: {
          id: true, number: true, projectCode: true, value: true, brokerRate: true, brokerFee: true,
          customer: { select: { name: true } },
          brokerRegistration: { select: { name: true, kind: true, externalOrg: true } },
        },
      },
      approvedBy: { select: { name: true } },
    },
  })
  const groups = new Map<string, { recipient: string; kind: string; rows: typeof payouts; amount: number; tax: number }>()
  for (const p of payouts) {
    const r = p.contract.brokerRegistration
    const key = r?.name ?? 'Không xác định'
    const g = groups.get(key) ?? { recipient: key, kind: r?.kind ?? 'BEN_NGOAI', rows: [], amount: 0, tax: 0 }
    g.rows.push(p)
    g.amount += p.amount
    g.tax += p.taxWithheld
    groups.set(key, g)
  }
  const list = [...groups.values()].sort((a, b) => b.amount - a.amount)
  return { from, to, groups: list, total: list.reduce((s, g) => s + g.amount, 0), totalTax: list.reduce((s, g) => s + g.tax, 0) }
}

export function parseQuarter(value: string | undefined, fallback: Date): { year: number; quarter: number } {
  const m = value ? /^(\d{4})-([1-4])$/.exec(value) : null
  if (m) return { year: Number(m[1]), quarter: Number(m[2]) }
  return { year: fallback.getUTCFullYear(), quarter: Math.floor(fallback.getUTCMonth() / 3) + 1 }
}
