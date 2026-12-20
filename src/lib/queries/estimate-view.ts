import { cache } from 'react'
import { prisma } from '@/lib/db'
import { requireUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { getCompany } from '@/lib/settings'
import { visibleEstimate } from '@/lib/queries/access'
import { loadEstimate, summarizeEstimate } from '@/lib/queries/estimate'
import { hdtvContractThreshold } from '@/lib/rules/approval'
import { QUICK_LEVELS, type QuickLevel } from '@/lib/rules/quick-price'
import { estimatePricing, itemSummaries, type PricingOptions } from '@/lib/rules/estimate-pricing'
import type { EstimateRates } from '@/lib/rules/estimate'

/** Mảng mặc định khi dự toán chưa chọn mảng và chưa gắn cơ hội: Thi công cảnh quan (mẫu giao diện Ken duyệt 20/12/2026) */
export const DEFAULT_ESTIMATE_SEGMENT = 'THI_CONG'

/**
 * Dữ liệu dùng chung cho khung và các trang con của một dự toán (một lần truy vấn mỗi lượt tải trang).
 * Ném lỗi 404 khi người dùng không được xem dự toán.
 */
export const estimateView = cache(async (id: string) => {
  const user = await requireUser()
  const base = await visibleEstimate(user, id)
  const [e, company] = await Promise.all([loadEstimate(id), getCompany()])
  const summary = summarizeEstimate(e, company.estimatePriceStaleMonths)
  const rates: EstimateRates = {
    overheadBase: e.overheadBase === 'NC' ? 'NC' : 'T',
    overheadRate: e.overheadRate,
    undefinedRate: e.undefinedRate,
    profitRate: e.profitRate,
    campRate: e.campRate,
    vatRate: e.vatRate,
  }
  const segmentSource = e.segment ? 'CHON' : e.opportunity?.segment ? 'CO_HOI' : 'MAC_DINH'
  const segment = e.segment ?? e.opportunity?.segment ?? (await prisma.segment.findUnique({ where: { id: DEFAULT_ESTIMATE_SEGMENT } }))
  const level: QuickLevel = (QUICK_LEVELS as readonly string[]).includes(e.priceLevel) ? (e.priceLevel as QuickLevel) : 'MID'
  const opts: PricingOptions = { hasBroker: e.hasBroker, isRenewal: e.isRenewal, warranty: e.warranty, vatRate: e.vatRate, level }
  const settings = { overheadRate: company.overheadRate, warrantyReservePct: company.warrantyReservePct, quoteGdThreshold: company.quoteGdThreshold, gdSignLimit: company.gdSignLimit, hdtvThreshold: hdtvContractThreshold(company) }
  const priceFor = (cost: number, statePrice?: number, testPrice?: number | null) => (segment ? estimatePricing(cost, segment, opts, settings, { statePrice, testPrice }) : null)
  const pricing = priceFor(summary.totals.direct, summary.totals.beforeVat)
  const items = itemSummaries(e.items, summary.lines, rates).map((g) => ({ ...g, pricing: priceFor(g.totals.direct, g.totals.beforeVat) }))
  const canEdit = e.status === 'NHAP' && can.estimate(user) && can.editEstimate(user, base)
  const owner = can.estimate(user) && can.editEstimate(user, base)
  const archived = !!base.archivedAt
  const canEditSales = owner && !archived
  // Nút Xóa: dự toán nháp chưa lập báo giá, chưa đổ vào dự toán công trình. Lưu trữ: đã duyệt hoặc đã thay thế
  const budgetCount = e.status === 'NHAP' && !e.quoteId && owner ? await prisma.projectBudget.count({ where: { estimateId: id } }) : 1
  const canDelete = owner && e.status === 'NHAP' && !e.quoteId && budgetCount === 0
  const canArchive = owner && !archived && (e.status === 'DA_DUYET' || e.status === 'THAY_THE')
  const canUnarchive = archived && (can.approveEstimate(user) || base.archivedById === user.id)
  return { user, base, e, company, ...summary, rates, segment, segmentSource, opts, settings, pricing, items, priceFor, canEdit, canEditSales, archived, canDelete, canArchive, canUnarchive }
})

export type EstimateView = Awaited<ReturnType<typeof estimateView>>
