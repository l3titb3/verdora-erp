import type { SessionUser } from '../auth'
import { prisma } from '../db'
import { contractScope } from '../permissions'
import { getCompany } from '../settings'
import { visibleContract } from './access'
import { loadEstimate, summarizeEstimate } from './estimate'
import { categoryVariance, lineVariance } from '../rules/project-variance'
import { collectedExVat, emptyCosts, overrunPercent, projectProfit, projectRates, QUOTE_GROUP_TO_CATEGORY, sumCosts, type CostCategory, type CostSet } from '../rules/settlement'

const PROJECT_STATUSES = ['DA_KY', 'HOAN_THANH', 'THANH_LY'] as const

type Company = Awaited<ReturnType<typeof getCompany>>

/** Phần dữ liệu hợp đồng cần để tính lãi lỗ (dùng chung trang so sánh và báo cáo lãi lỗ) */
const financeInclude = {
  customer: { select: { name: true } },
  segment: { select: { name: true, contributionFloor: true } },
  budget: true,
  costs: { select: { status: true, category: true, amount: true, estimateLineId: true, quantity: true } },
  quote: { select: { lines: { select: { costGroup: true, costAmount: true } } } },
  receivables: { select: { paidAmount: true } },
} as const

type FinanceContract = Awaited<ReturnType<typeof loadFinanceContracts>>[number]

async function loadFinanceContracts(where: object) {
  return prisma.contract.findMany({ where, orderBy: { projectCode: 'asc' }, include: financeInclude })
}

/**
 * Lãi lỗ công trình theo cùng cách tính thẻ "Dự toán - quyết toán công trình" (05.1 Điều 3, 5; mô hình 05.3):
 * kế hoạch theo dự toán công trình (chưa lập thì theo giá vốn báo giá), thực tế theo chi phí đã duyệt.
 */
export function projectFinance(c: FinanceContract, company: Company) {
  const b = c.budget
  const fromQuote = emptyCosts()
  for (const l of c.quote?.lines ?? []) fromQuote[QUOTE_GROUP_TO_CATEGORY[l.costGroup] ?? 'VAT_TU'] += l.costAmount
  const budgetCosts: CostSet = b ? { VAT_TU: b.materials, NHAN_CONG: b.labor, MAY_VC: b.machinery, KHAC: b.other } : fromQuote
  const actualCosts = emptyCosts()
  let pendingAmount = 0
  for (const x of c.costs) {
    if (x.status === 'DA_DUYET') actualCosts[x.category as CostCategory] += x.amount
    else if (x.status === 'CHO_DUYET') pendingAmount += x.amount
  }
  const reserveOn = b ? b.warrantyReserve : !!c.warrantyDays
  const paid = c.receivables.reduce((s, r) => s + r.paidAmount, 0)
  const common = { warrantyReserve: reserveOn, brokerFee: c.brokerFee, ...projectRates(b, company), contributionFloor: c.segment.contributionFloor }
  const plan = projectProfit({ ...common, revenue: c.value, costs: budgetCosts, collected: 0 })
  const actual = projectProfit({ ...common, revenue: b?.settledRevenue ?? c.value, costs: actualCosts, collected: collectedExVat(paid, c) })
  const budgetSpend = sumCosts(budgetCosts)
  const actualSpend = sumCosts(actualCosts)
  return {
    budgetSource: b ? (b.status === 'DA_DUYET' ? 'Dự toán công trình đã duyệt' : 'Dự toán công trình chờ duyệt') : 'Giá vốn báo giá (chưa lập dự toán công trình)',
    budgetCosts,
    actualCosts,
    pendingAmount,
    plan,
    actual,
    budgetSpend,
    actualSpend,
    overrun: overrunPercent(budgetSpend, actualSpend),
    settled: !!b?.settledAt,
  }
}

/** Trang so sánh một công trình: lãi lỗ, so sánh theo khoản mục, theo dòng công tác */
export async function projectComparison(user: SessionUser, contractId: string) {
  await visibleContract(user, contractId)
  const [company, [c]] = await Promise.all([getCompany(), loadFinanceContracts({ id: contractId })])
  if (!c.projectCode || !(PROJECT_STATUSES as readonly string[]).includes(c.status)) return { c, company, finance: null, estimate: null, totals: null, categories: null, lines: null }
  const finance = projectFinance(c, company)
  // Dự toán định mức: bản đã đổ vào dự toán công trình; chưa đổ thì bản đã duyệt mới nhất gắn hợp đồng hoặc báo giá
  const estimateId =
    c.budget?.estimateId ??
    (
      await prisma.estimate.findFirst({
        where: { status: 'DA_DUYET', OR: [{ contractId }, ...(c.quoteId ? [{ quoteId: c.quoteId }] : [])] },
        orderBy: [{ year: 'desc' }, { seq: 'desc' }, { version: 'desc' }],
        select: { id: true },
      })
    )?.id ??
    null
  const estimate = estimateId ? await loadEstimate(estimateId) : null
  const totals = estimate ? summarizeEstimate(estimate, company.estimatePriceStaleMonths).totals : null
  const categories = categoryVariance(totals ? { vl: totals.vl, nc: totals.nc, m: totals.m } : null, c.budget ? finance.budgetCosts : null, finance.actualCosts)
  const linkedToBudget = !!estimate && c.budget?.estimateId === estimate.id
  const lines = linkedToBudget
    ? lineVariance(
        estimate!.lines.map((l) => ({ id: l.id, code: l.code, name: l.name, unit: l.unit, section: l.section, quantity: l.quantity, amount: l.amountVl + l.amountNc + l.amountM })),
        c.costs.filter((x) => x.status === 'DA_DUYET'),
      )
    : null
  return { c, company, finance, estimate, totals, categories, lines }
}

/** Báo cáo lãi lỗ các công trình trong phạm vi người dùng */
export async function projectProfitList(user: SessionUser) {
  const [company, contracts] = await Promise.all([
    getCompany(),
    loadFinanceContracts({ AND: [contractScope(user), { projectCode: { not: null } }, { status: { in: [...PROJECT_STATUSES] } }] }),
  ])
  return { company, rows: contracts.map((c) => ({ c, f: projectFinance(c, company) })) }
}
