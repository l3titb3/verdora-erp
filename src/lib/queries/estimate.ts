import type { Prisma } from '@prisma/client'
import { prisma } from '../db'
import type { SessionUser } from '../auth'
import { contractScope, opportunityScope } from '../permissions'
import {
  computeLine,
  estimateTotals,
  estimateWarnings,
  materialSummary,
  parseComponents,
  snapshotComponents,
  type ComponentKind,
  type PriceLookup,
} from '../rules/estimate'
import { priceAdjustment } from '../rules/price-adjustment'

type Db = Prisma.TransactionClient | typeof prisma

/** Bảng giá đã duyệt dùng được cho dự toán (bảng thử nghiệm vẫn chọn được nhưng có cảnh báo) */
export async function approvedPriceTables(kind?: 'NHAN_CONG' | 'CA_MAY' | 'VAT_LIEU' | 'BAO_GIA') {
  return prisma.priceTable.findMany({
    where: { status: 'DA_DUYET', ...(kind ? { kind } : {}) },
    orderBy: [{ kind: 'asc' }, { effectiveDate: 'desc' }],
    select: { id: true, name: true, kind: true, region: true, effectiveDate: true, isTest: true, supplier: true, validUntil: true },
  })
}

/** Bảng tra giá theo mã tài nguyên cho 3 bảng giá đã chọn */
export async function priceLookup(db: Db, tables: { laborTableId: string | null; machineTableId: string | null; materialTableId: string | null }): Promise<PriceLookup> {
  const load = async (id: string | null) => {
    const m = new Map<string, number>()
    if (!id) return m
    const items = await db.priceItem.findMany({ where: { priceTableId: id }, select: { price: true, resource: { select: { code: true } } } })
    for (const i of items) m.set(i.resource.code, i.price)
    return m
  }
  const [NC, MAY, VL] = await Promise.all([load(tables.laborTableId), load(tables.machineTableId), load(tables.materialTableId)])
  return { VL, NC, MAY }
}

export async function normWithComponents(db: Db, normId: string) {
  return db.norm.findUnique({
    where: { id: normId },
    include: { normSet: { include: { legalBasis: true } }, components: { orderBy: { sortOrder: 'asc' }, include: { resource: true } } },
  })
}

export function normComponents(norm: { components: Array<{ quantity: number; resource: { code: string; name: string; unit: string; kind: string } }> }) {
  return norm.components.map((c) => ({ code: c.resource.code, name: c.resource.name, unit: c.resource.unit, kind: c.resource.kind as ComponentKind, qty: c.quantity }))
}

/**
 * Chụp lại giá cho mọi dòng định mức theo 3 bảng giá hiện chọn của dự toán (khi đổi bảng giá ở phần thông tin chung).
 * Dòng báo giá giữ nguyên giá đã chụp.
 */
export async function repriceNormLines(tx: Prisma.TransactionClient, estimateId: string) {
  const e = await tx.estimate.findUniqueOrThrow({ where: { id: estimateId }, include: { lines: true } })
  const prices = await priceLookup(tx, e)
  for (const l of e.lines) {
    if (l.kind !== 'DINH_MUC') continue
    const comps = snapshotComponents(
      parseComponents(l.components).map(({ price: _p, ...c }) => c),
      prices,
    )
    const calc = computeLine(comps, l.quantity, { vl: l.kVl, nc: l.kNc, m: l.kM })
    await tx.estimateLine.update({
      where: { id: l.id },
      data: { components: comps, unitVl: calc.unitVl, unitNc: calc.unitNc, unitM: calc.unitM, amountVl: calc.amountVl, amountNc: calc.amountNc, amountM: calc.amountM },
    })
  }
}

export async function loadEstimate(id: string) {
  return prisma.estimate.findUniqueOrThrow({
    where: { id },
    include: {
      createdBy: { select: { name: true, title: true } },
      approvedBy: { select: { name: true, title: true } },
      opportunity: { select: { id: true, title: true, segment: true, customer: { select: { name: true } } } },
      segment: true,
      items: { orderBy: { sortOrder: 'asc' } },
      contract: { select: { id: true, number: true, title: true, projectCode: true } },
      laborTable: { include: { legalBasis: true } },
      machineTable: { include: { legalBasis: true } },
      materialTable: { include: { legalBasis: true } },
      previous: { select: { id: true, number: true, version: true } },
      next: { select: { id: true, number: true, version: true } },
      lines: {
        orderBy: { sortOrder: 'asc' },
        include: {
          norm: { select: { id: true, status: true, normSet: { select: { code: true, name: true, referenceOnly: true, legalBasis: { select: { code: true, verify: true } } } } } },
          priceTable: { select: { id: true, name: true, supplier: true, quoteRef: true, quoteDate: true, validUntil: true, isTest: true, legalBasis: { select: { code: true, verify: true } } } },
        },
      },
    },
  })
}

export type LoadedEstimate = Awaited<ReturnType<typeof loadEstimate>>

export function estimateNumberLabel(e: { number: string; version: number }) {
  return e.version > 1 ? `${e.number} (lần ${e.version})` : e.number
}

/** Tổng hợp chi phí, tổng hợp vật tư, cảnh báo cho trang chi tiết, bản in và file Excel */
export function summarizeEstimate(e: LoadedEstimate, staleMonths: number) {
  const totals = estimateTotals(e.lines, {
    overheadBase: e.overheadBase === 'NC' ? 'NC' : 'T',
    overheadRate: e.overheadRate,
    undefinedRate: e.undefinedRate,
    profitRate: e.profitRate,
    campRate: e.campRate,
    vatRate: e.vatRate,
  })
  const lines = e.lines.map((l) => ({ ...l, comps: parseComponents(l.components) }))
  // Dòng cước vận chuyển không phải vật tư: không đưa vào bảng tổng hợp vật tư, bù giá
  const materials = materialSummary(
    lines.filter((l) => l.kind !== 'VAN_CHUYEN').map((l) => ({ quantity: l.quantity, kVl: l.kVl, kNc: l.kNc, kM: l.kM, components: l.comps })),
  )

  const unverified = new Set<string>()
  const tables = [e.laborTable, e.machineTable, e.materialTable]
  for (const t of tables) if (t?.legalBasis && t.legalBasis.verify !== 'A') unverified.add(t.legalBasis.code)
  const referenceSets = new Set<string>()
  for (const l of e.lines) {
    const lb = l.norm?.normSet.legalBasis
    if (lb && lb.verify !== 'A') unverified.add(lb.code)
    if (l.norm?.normSet.referenceOnly) referenceSets.add(l.norm.normSet.name)
    if (l.priceTable?.legalBasis && l.priceTable.legalBasis.verify !== 'A') unverified.add(l.priceTable.legalBasis.code)
  }
  const expiredQuotes = [
    ...new Set(
      e.lines
        .filter((l) => l.priceTable?.validUntil && l.priceTable.validUntil < e.estimateDate)
        .map((l) => [l.priceTable?.supplier, l.priceTable?.name].filter(Boolean).join(' - ')),
    ),
  ]
  const usesTestTable = tables.some((t) => t?.isTest) || e.lines.some((l) => l.priceTable?.isTest)
  const missingPrices = lines.flatMap((l) => l.comps.filter((c) => c.price === null && c.unit.trim() !== '%').map((c) => c.code))
  const warnings = estimateWarnings({
    estimateDate: e.estimateDate,
    materialTableDate: e.materialTable?.effectiveDate ?? null,
    staleMonths,
    usesTestTable,
    unverifiedBases: [...unverified],
    expiredQuotes,
    missingPrices,
    noRates: e.overheadRate === 0 && e.profitRate === 0,
  })
  for (const n of referenceSets) warnings.push(`Dùng định mức tham khảo: ${n}. Tỉnh chưa ban hành định mức riêng; ghi rõ trên hồ sơ.`)
  const unapprovedNorms = e.lines.filter((l) => l.norm && l.norm.status !== 'DA_DUYET').map((l) => l.code)
  if (unapprovedNorms.length) warnings.push(`Mã định mức chưa duyệt: ${unapprovedNorms.join(', ')}.`)
  return { totals, lines, materials, warnings, usesTestTable, referenceSets: [...referenceSets] }
}

/** Danh sách chọn ở form dự toán: cơ hội, hợp đồng trong phạm vi người dùng; bảng giá đã duyệt */
export async function estimateFormOptions(user: SessionUser) {
  const [tables, opportunities, contracts] = await Promise.all([
    approvedPriceTables(),
    prisma.opportunity.findMany({ where: opportunityScope(user), orderBy: { createdAt: 'desc' }, take: 300, select: { id: true, code: true, title: true, customer: { select: { name: true } } } }),
    prisma.contract.findMany({ where: contractScope(user), orderBy: { createdAt: 'desc' }, take: 300, select: { id: true, number: true, title: true } }),
  ])
  return {
    tables,
    opportunities: opportunities.map((o) => ({ id: o.id, label: `${o.code} - ${o.title} (${o.customer.name})` })),
    contracts: contracts.map((c) => ({ id: c.id, label: `${c.number} - ${c.title}` })),
  }
}

/** Bảng bù giá vật liệu của dự toán theo một bảng giá vật liệu mới đã duyệt (null khi bảng không hợp lệ) */
export async function estimateAdjustment(e: LoadedEstimate, staleMonths: number, tableId: string | undefined) {
  const tables = await prisma.priceTable.findMany({
    where: { kind: 'VAT_LIEU', status: 'DA_DUYET' },
    orderBy: { effectiveDate: 'desc' },
    select: { id: true, name: true, effectiveDate: true, isTest: true, legalBasis: { select: { code: true } } },
  })
  const table = tables.find((t) => t.id === tableId) ?? null
  if (!table) return { tables, table: null, result: null }
  const items = await prisma.priceItem.findMany({ where: { priceTableId: table.id }, select: { price: true, resource: { select: { code: true } } } })
  const { materials } = summarizeEstimate(e, staleMonths)
  const result = priceAdjustment(
    materials.filter((m) => m.kind === 'VL'),
    new Map(items.map((i) => [i.resource.code, i.price])),
  )
  return { tables, table, result }
}
