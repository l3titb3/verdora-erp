'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/db'
import { requireUser, type SessionUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { audit } from '@/lib/audit'
import { nextSeq } from '@/lib/counters'
import { getCompany } from '@/lib/settings'
import { bool, parseNumber, str, type ActionState } from '@/lib/action'
import { visibleCustomer, visibleOpportunity, visibleQuickPrice } from '@/lib/queries/access'
import { computeQuickPrice, loadQuickPrice } from '@/lib/queries/quick-price'
import { computeQuoteBroker } from '@/lib/queries/brokerage'
import { addDays, parseDateOnly } from '@/lib/rules/dates'
import { roundVnd } from '@/lib/rules/money'
import { computeTotals } from '@/lib/rules/pricing'
import { COUNTER_KEYS, formatQuoteNumber } from '@/lib/rules/numbering'
import { roundQuantity } from '@/lib/rules/estimate'
import { QUICK_KINDS, QUICK_KIND_LABEL, QUICK_LEVELS, type QuickKind } from '@/lib/rules/quick-price'
import { VAT_RATES } from '@/lib/labels'

const QUICK_ROWS_MAX = 200

function done(id: string, ok: string): ActionState {
  revalidatePath(`/tinh-gia/${id}`)
  revalidatePath('/tinh-gia')
  return { ok }
}

async function editable(user: SessionUser, id: string) {
  const p = await visibleQuickPrice(user, id)
  if (!can.quickPrice(user) || !can.editQuickPrice(user, p)) return { error: 'Bạn không có quyền sửa phiếu này' }
  if (p.quoteId) return { error: 'Phiếu đã lập báo giá: sửa giá tại báo giá, hoặc lập phiếu mới' }
  return { p }
}

function percent(fd: FormData, key: string, label: string): number | { error: string } {
  const raw = str(fd, key)
  if (!raw) return 0
  const n = parseNumber(raw)
  if (n === null || n < 0 || n >= 100) return { error: `${label} phải từ 0 đến dưới 100%` }
  return n
}

async function readHeader(user: SessionUser, fd: FormData) {
  const title = str(fd, 'title')
  if (!title) return { error: 'Nhập tên công trình, đơn hàng' }
  const priceDate = parseDateOnly(str(fd, 'priceDate'))
  if (!priceDate) return { error: 'Chọn ngày lập' }
  const segmentId = str(fd, 'segmentId')
  if (!segmentId || !(await prisma.segment.findUnique({ where: { id: segmentId } }))) return { error: 'Chọn mảng kinh doanh' }
  const vatRate = parseNumber(str(fd, 'vatRate'))
  if (vatRate === null || !VAT_RATES.includes(vatRate)) return { error: 'Thuế suất GTGT không hợp lệ' }
  const contingencyPct = percent(fd, 'contingencyPct', 'Dự phòng phát sinh')
  if (typeof contingencyPct !== 'number') return contingencyPct
  const level = str(fd, 'level') ?? 'MID'
  if (!(QUICK_LEVELS as readonly string[]).includes(level)) return { error: 'Mức giá khuyến nghị không hợp lệ' }
  const customerId = str(fd, 'customerId')
  const opportunityId = str(fd, 'opportunityId')
  if (customerId) await visibleCustomer(user, customerId)
  if (opportunityId) await visibleOpportunity(user, opportunityId)
  return {
    data: {
      title,
      priceDate,
      segmentId,
      vatRate,
      contingencyPct,
      level,
      customerId,
      opportunityId,
      customerName: str(fd, 'customerName'),
      location: str(fd, 'location'),
      hasBroker: bool(fd, 'hasBroker'),
      isRenewal: bool(fd, 'isRenewal'),
      warranty: bool(fd, 'warranty'),
      note: str(fd, 'note'),
    },
  }
}

export async function createQuickPrice(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.quickPrice(user)) return { error: 'Bạn không có quyền lập phiếu tính giá' }
  const r = await readHeader(user, fd)
  if ('error' in r) return { error: r.error }
  const data = r.data
  const year = data.priceDate.getUTCFullYear()
  const p = await prisma.$transaction(async (tx) => {
    const seq = await nextSeq(tx, `TG-${year}`)
    const p = await tx.quickPrice.create({ data: { ...data, number: `TG-VDR-${year}-${String(seq).padStart(3, '0')}`, year, seq, createdById: user.id } })
    await audit(tx, { userId: user.id, action: 'TAO', entity: 'QuickPrice', entityId: p.id, detail: p.number })
    return p
  })
  revalidatePath('/tinh-gia')
  redirect(`/tinh-gia/${p.id}`)
}

export async function updateQuickPrice(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  const { error } = await editable(user, id)
  if (error) return { error }
  const r = await readHeader(user, fd)
  if ('error' in r) return { error: r.error }
  await prisma.$transaction(async (tx) => {
    await tx.quickPrice.update({ where: { id }, data: r.data })
    await audit(tx, { userId: user.id, action: 'CAP_NHAT', entity: 'QuickPrice', entityId: id })
  })
  return done(id, 'Đã lưu thông tin chung')
}

/**
 * Lưu toàn bộ bảng chi phí: mỗi dòng có tên thì lưu (dòng để trống tên bỏ qua). Thiếu đơn giá vẫn lưu, phần mềm cảnh báo
 * và không đưa ra giá đến khi đủ giá. Có dòng sai thì không lưu dòng nào.
 */
export async function saveQuickLines(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  const { error } = await editable(user, id)
  if (error) return { error }
  const count = Math.min(Number(str(fd, 'rowCount') ?? 0) || 0, QUICK_ROWS_MAX)
  const rows: Array<{ sortOrder: number; kind: QuickKind; name: string; unit: string; quantity: number; unitCost: number | null; wastagePct: number; source: string | null }> = []
  const errors: string[] = []
  for (let i = 0; i < count; i++) {
    const name = str(fd, `name_${i}`)
    if (!name) continue
    const n = rows.length + errors.length + 1
    const kind = str(fd, `kind_${i}`) as QuickKind | null
    if (!kind || !QUICK_KINDS.includes(kind)) {
      errors.push(`Dòng ${n} (${name}): chọn loại chi phí`)
      continue
    }
    const unit = str(fd, `unit_${i}`)
    if (!unit) {
      errors.push(`Dòng ${n} (${name}): nhập đơn vị tính`)
      continue
    }
    const quantity = parseNumber(str(fd, `quantity_${i}`))
    if (quantity === null || quantity <= 0) {
      errors.push(`Dòng ${n} (${name}): số lượng phải lớn hơn 0`)
      continue
    }
    const rawCost = str(fd, `unitCost_${i}`)
    const unitCost = rawCost ? parseNumber(rawCost) : null
    if (rawCost && (unitCost === null || unitCost < 0)) {
      errors.push(`Dòng ${n} (${name}): đơn giá không hợp lệ`)
      continue
    }
    const rawW = str(fd, `wastagePct_${i}`)
    const wastagePct = rawW ? parseNumber(rawW) : 0
    if (wastagePct === null || wastagePct < 0 || wastagePct >= 100) {
      errors.push(`Dòng ${n} (${name}): hao hụt phải từ 0 đến dưới 100%`)
      continue
    }
    rows.push({
      sortOrder: rows.length,
      kind,
      name,
      unit,
      quantity: roundQuantity(quantity),
      unitCost: unitCost === null ? null : roundVnd(unitCost),
      wastagePct: kind === 'VAT_TU' ? wastagePct : 0,
      source: str(fd, `source_${i}`),
    })
  }
  if (errors.length) return { error: `${errors.slice(0, 5).join('; ')}${errors.length > 5 ? `; và ${errors.length - 5} lỗi khác` : ''}. Chưa lưu dòng nào.` }
  await prisma.$transaction(async (tx) => {
    await tx.quickPriceLine.deleteMany({ where: { quickPriceId: id } })
    if (rows.length) await tx.quickPriceLine.createMany({ data: rows.map((r) => ({ ...r, quickPriceId: id })) })
    await audit(tx, { userId: user.id, action: 'CAP_NHAT', entity: 'QuickPrice', entityId: id, detail: `${rows.length} dòng chi phí` })
  })
  return done(id, `Đã lưu ${rows.length} dòng, đã tính lại giá`)
}

export async function deleteQuickPrice(id: string): Promise<ActionState> {
  const user = await requireUser()
  const { p, error } = await editable(user, id)
  if (!p) return { error }
  await prisma.$transaction(async (tx) => {
    await tx.quickPrice.delete({ where: { id } })
    await audit(tx, { userId: user.id, action: 'XOA', entity: 'QuickPrice', entityId: id, detail: p.number })
  })
  revalidatePath('/tinh-gia')
  redirect('/tinh-gia')
}

const COST_GROUP: Record<QuickKind, string> = { VAT_TU: 'A', NHAN_CONG: 'B', VAN_CHUYEN: 'C', MAY: 'C', KHAC: 'D' }

/**
 * Lập báo giá nháp theo giá khuyến nghị: mỗi dòng chi phí thành một dòng báo giá, giá vốn = thành tiền (gồm hao hụt) /
 * số lượng, đơn giá bán = giá vốn × (giá khuyến nghị / giá vốn); dự phòng phát sinh thành dòng nhóm D. Phần chênh do
 * làm tròn đơn giá từng dòng đưa vào dòng dự phòng (số lượng 1) để tổng tiền hàng đúng bằng giá khuyến nghị.
 * Báo giá vẫn qua bước duyệt theo QT-KD-01.
 */
export async function createQuoteFromQuickPrice(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.sell(user)) return { error: 'Bạn không có quyền lập báo giá' }
  const base = await visibleQuickPrice(user, id)
  if (base.quoteId) return { error: 'Phiếu đã lập báo giá' }
  const p = await loadQuickPrice(id)
  const company = await getCompany()
  const r = computeQuickPrice(p, company)
  if (!r.recommended) return { error: 'Chưa có giá khuyến nghị: xử lý các cảnh báo màu đỏ trước' }
  const customerId = str(fd, 'customerId') ?? p.customerId ?? p.opportunity?.customerId ?? null
  if (!customerId) return { error: 'Chọn khách hàng để lập báo giá' }
  await visibleCustomer(user, customerId)

  const price = r.recommended.price
  const ratio = price / r.cost
  const lines: Array<{ sortOrder: number; name: string; spec: string | null; unit: string; quantity: number; unitPrice: number; unitCost: number; amount: number; costAmount: number; costGroup: string }> = []
  for (const l of r.lines) {
    const unitCost = l.amount / l.quantity
    const unitPrice = roundVnd(unitCost * ratio)
    lines.push({
      sortOrder: lines.length,
      name: l.name,
      spec: `${QUICK_KIND_LABEL[l.kind]}${l.wastage ? `, gồm hao hụt ${l.wastagePct}%` : ''}`,
      unit: l.unit,
      quantity: l.quantity,
      unitPrice,
      unitCost: Math.round(unitCost * 100) / 100,
      amount: roundVnd(l.quantity * unitPrice),
      costAmount: l.amount,
      costGroup: COST_GROUP[l.kind],
    })
  }
  const sum = lines.reduce((s, l) => s + l.amount, 0)
  const remainder = price - sum
  let note = `Lập từ phiếu tính giá ${p.number}, giá khuyến nghị ${price.toLocaleString('vi-VN')} đồng chưa VAT.`
  if (r.contingency > 0) {
    const amount = remainder
    lines.push({ sortOrder: lines.length, name: 'Dự phòng phát sinh', spec: `${p.contingencyPct}% chi phí trực tiếp`, unit: 'khoản', quantity: 1, unitPrice: amount, unitCost: r.contingency, amount, costAmount: r.contingency, costGroup: 'D' })
  } else if (remainder !== 0) {
    note += ` Tổng tiền hàng lệch ${remainder.toLocaleString('vi-VN')} đồng so với giá khuyến nghị do làm tròn đơn giá từng dòng.`
  }
  const vatRate = VAT_RATES.includes(p.vatRate) ? p.vatRate : company.defaultVatRate
  const t = computeTotals(lines, vatRate)
  const { result: broker } = await computeQuoteBroker({ subtotal: t.subtotal, costTotal: t.costTotal, isRenewal: p.isRenewal, segmentId: p.segmentId, opportunityId: p.opportunityId })
  const year = p.priceDate.getUTCFullYear()
  const q = await prisma.$transaction(async (tx) => {
    const seq = await nextSeq(tx, COUNTER_KEYS.quote(year))
    const q = await tx.quote.create({
      data: {
        number: formatQuoteNumber(seq, year),
        year,
        seq,
        customerId,
        opportunityId: p.opportunityId,
        segmentId: p.segmentId,
        title: p.title,
        quoteDate: p.priceDate,
        validUntil: addDays(p.priceDate, company.quoteValidDays),
        vatRate,
        isRenewal: p.isRenewal,
        note,
        ...t,
        brokerRate: broker.rate,
        brokerFee: broker.fee,
        marginAfterBroker: broker.marginAfterBroker,
        contributionMargin: broker.contributionMargin,
        createdById: user.id,
        lines: { create: lines },
      },
    })
    await tx.quickPrice.update({ where: { id }, data: { quoteId: q.id, customerId } })
    await audit(tx, { userId: user.id, action: 'TAO', entity: 'Quote', entityId: q.id, detail: `${q.number} từ phiếu tính giá ${p.number}` })
    await audit(tx, { userId: user.id, action: 'LAP_BAO_GIA', entity: 'QuickPrice', entityId: id, detail: q.number })
    return q
  })
  revalidatePath('/bao-gia')
  redirect(`/bao-gia/${q.id}`)
}
