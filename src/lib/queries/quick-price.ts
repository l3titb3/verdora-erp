import { prisma } from '@/lib/db'
import type { SessionUser } from '@/lib/auth'
import { customerScope, opportunityScope } from '@/lib/permissions'
import { hdtvContractThreshold } from '@/lib/rules/approval'
import { QUICK_KINDS, QUICK_LEVELS, quickPrice, type QuickKind, type QuickLevel } from '@/lib/rules/quick-price'

export async function loadQuickPrice(id: string) {
  return prisma.quickPrice.findUniqueOrThrow({
    where: { id },
    include: {
      segment: true,
      customer: { select: { id: true, name: true } },
      opportunity: { select: { id: true, code: true, title: true, customerId: true, customer: { select: { name: true } } } },
      quote: { select: { id: true, number: true, status: true } },
      createdBy: { select: { name: true } },
      lines: { orderBy: { sortOrder: 'asc' } },
    },
  })
}

export type LoadedQuickPrice = Awaited<ReturnType<typeof loadQuickPrice>>

type Company = { overheadRate: number; warrantyReservePct: number; quoteGdThreshold: number; gdSignLimit: number; totalAssets: number; hdtvContractPct: number }

/** Tính kết quả phiếu theo quy chế hiện hành trong Thiết lập (chi phí chung, ngưỡng duyệt) và thông số mảng */
export function computeQuickPrice(
  p: Pick<LoadedQuickPrice, 'lines' | 'segment' | 'contingencyPct' | 'hasBroker' | 'isRenewal' | 'warranty' | 'vatRate' | 'level'>,
  company: Company,
) {
  const level: QuickLevel = (QUICK_LEVELS as readonly string[]).includes(p.level) ? (p.level as QuickLevel) : 'MID'
  return quickPrice(
    {
      lines: p.lines.map((l) => ({
        kind: ((QUICK_KINDS as readonly string[]).includes(l.kind) ? l.kind : 'KHAC') as QuickKind,
        name: l.name,
        unit: l.unit,
        quantity: l.quantity,
        unitCost: l.unitCost,
        wastagePct: l.wastagePct,
      })),
      contingencyPct: p.contingencyPct,
      hasBroker: p.hasBroker,
      isRenewal: p.isRenewal,
      warranty: p.warranty,
      vatRate: p.vatRate,
      level,
    },
    p.segment,
    { overheadRate: company.overheadRate, warrantyReservePct: company.warrantyReservePct, quoteGdThreshold: company.quoteGdThreshold, gdSignLimit: company.gdSignLimit, hdtvThreshold: hdtvContractThreshold(company) },
  )
}

/** Danh mục chọn cho phiếu tính giá: mảng kinh doanh, khách hàng, cơ hội bán hàng trong phạm vi người dùng được xem */
export async function quickPriceFormOptions(user: SessionUser) {
  const [segments, customers, opportunities] = await Promise.all([
    prisma.segment.findMany({ orderBy: { sortOrder: 'asc' }, select: { id: true, name: true, targetMarginMin: true, targetMarginMax: true, floorMargin: true, contributionFloor: true } }),
    prisma.customer.findMany({ where: customerScope(user), orderBy: { name: 'asc' }, take: 500, select: { id: true, name: true } }),
    prisma.opportunity.findMany({ where: opportunityScope(user), orderBy: { createdAt: 'desc' }, take: 300, select: { id: true, code: true, title: true, customer: { select: { name: true } } } }),
  ])
  return {
    segments,
    customers: customers.map((c) => ({ id: c.id, label: c.name })),
    opportunities: opportunities.map((o) => ({ id: o.id, label: `${o.code} - ${o.title} (${o.customer.name})` })),
  }
}
