'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import type { Estimate, Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { requireUser, type SessionUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { audit } from '@/lib/audit'
import { nextSeq } from '@/lib/counters'
import { getCompany } from '@/lib/settings'
import { bool, num, parseNumber, str, type ActionState } from '@/lib/action'
import { visibleContract, visibleEstimate, visibleOpportunity } from '@/lib/queries/access'
import { loadEstimate, normComponents, normWithComponents, priceLookup, repriceNormLines, summarizeEstimate } from '@/lib/queries/estimate'
import { computeQuoteBroker } from '@/lib/queries/brokerage'
import { addDays, parseDateOnly } from '@/lib/rules/dates'
import { roundVnd } from '@/lib/rules/money'
import { computeTotals, lineAmount, lineCost } from '@/lib/rules/pricing'
import { COUNTER_KEYS, formatQuoteNumber } from '@/lib/rules/numbering'
import {
  CAMP_CATEGORIES,
  computeLine,
  ESTIMATE_COUNTER,
  formatEstimateNumber,
  materialSummary,
  parseComponents,
  quoteLinesFromEstimate,
  ratesFromTables,
  roundQuantity,
  snapshotComponents,
  WORK_CATEGORIES,
} from '@/lib/rules/estimate'
import { VAT_RATES } from '@/lib/labels'
import { matchImportRows, parseQuantitySheet } from '@/lib/rules/estimate-import'
import {
  TRANSPORT_METHODS,
  TRANSPORT_SECTION,
  transportLineName,
  transportQuantity,
  transportUnitPrice,
  type TransportMethod,
  type TransportParams,
} from '@/lib/rules/transport'
import { expandTemplate, findTemplate } from '@/lib/rules/estimate-templates'
import { INVESTOR_COST_KEYS, INVESTOR_COST_LABEL } from '@/lib/rules/estimate-pricing'
import { QUICK_LEVELS } from '@/lib/rules/quick-price'
import { parseQuoteDoc, QUOTE_BASES, QUOTE_MODES, QUOTE_STEPS, type QuoteBasis, type QuoteMode, type QuoteStep } from '@/lib/rules/estimate-quote'
import { readXlsxFirstSheet, rowsFromPastedText, type ReadCell } from '@/lib/xlsx-read'

function done(_id: string, ok: string): ActionState {
  // Mọi màn hình con của dự toán dùng chung khung (4 ô tổng): làm mới cả khung
  revalidatePath('/du-toan/[id]', 'layout')
  revalidatePath('/du-toan')
  return { ok }
}

/** Hạng mục chọn ở form thêm dòng: phải thuộc đúng dự toán; để trống = phần chung */
async function readItemId(estimateId: string, fd: FormData): Promise<{ itemId: string | null; error?: string }> {
  const itemId = str(fd, 'itemId')
  if (!itemId) return { itemId: null }
  const item = await prisma.estimateItem.findUnique({ where: { id: itemId }, select: { estimateId: true } })
  if (!item || item.estimateId !== estimateId) return { itemId: null, error: 'Hạng mục không thuộc dự toán này' }
  return { itemId }
}

/** Dự toán nháp, người dùng được sửa */
async function editable(user: SessionUser, id: string): Promise<{ e?: Estimate; error?: string }> {
  const e = await visibleEstimate(user, id)
  if (!can.estimate(user) || !can.editEstimate(user, e)) return { error: 'Bạn không có quyền sửa dự toán này' }
  if (e.status !== 'NHAP') return { error: 'Chỉ sửa được dự toán nháp. Dự toán đã duyệt thì tạo phiên bản mới.' }
  return { e }
}

async function checkTable(id: string | null, kind: 'NHAN_CONG' | 'CA_MAY' | 'VAT_LIEU', label: string): Promise<string | null> {
  if (!id) return null
  const t = await prisma.priceTable.findUnique({ where: { id }, select: { kind: true, status: true } })
  if (!t || t.kind !== kind) return `${label} không hợp lệ`
  if (t.status !== 'DA_DUYET') return `${label} chưa được Giám đốc duyệt`
  return null
}

async function readHeader(user: SessionUser, fd: FormData) {
  const title = str(fd, 'title')
  const estimateDate = parseDateOnly(str(fd, 'estimateDate'))
  const vatRate = num(fd, 'vatRate')
  if (!title) return { error: 'Nhập tên công trình' }
  if (!estimateDate) return { error: 'Chọn ngày lập dự toán' }
  if (vatRate === null || !VAT_RATES.includes(vatRate)) return { error: 'Thuế suất GTGT không hợp lệ' }
  const opportunityId = str(fd, 'opportunityId')
  const contractId = str(fd, 'contractId')
  if (opportunityId) await visibleOpportunity(user, opportunityId)
  if (contractId) await visibleContract(user, contractId)
  const laborTableId = str(fd, 'laborTableId')
  const machineTableId = str(fd, 'machineTableId')
  const materialTableId = str(fd, 'materialTableId')
  for (const err of await Promise.all([
    checkTable(laborTableId, 'NHAN_CONG', 'Bảng giá nhân công'),
    checkTable(machineTableId, 'CA_MAY', 'Bảng giá ca máy'),
    checkTable(materialTableId, 'VAT_LIEU', 'Bảng giá vật liệu'),
  ])) {
    if (err) return { error: err }
  }
  return {
    data: {
      title,
      projectName: str(fd, 'projectName'),
      location: str(fd, 'location'),
      region: str(fd, 'region'),
      estimateDate,
      vatRate,
      opportunityId,
      contractId,
      laborTableId,
      machineTableId,
      materialTableId,
      note: str(fd, 'note'),
    },
  }
}

export async function createEstimate(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.estimate(user)) return { error: 'Giám đốc, PGĐ Kỹ thuật - Thi công, nhân viên kinh doanh lập dự toán' }
  const parsed = await readHeader(user, fd)
  if (!parsed.data) return { error: parsed.error }
  const data = parsed.data
  const year = data.estimateDate.getUTCFullYear()
  const itemNames = [...new Set((str(fd, 'items') ?? '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean))]
  if (itemNames.length > 50) return { error: 'Tối đa 50 hạng mục' }
  const e = await prisma.$transaction(async (tx) => {
    const seq = await nextSeq(tx, ESTIMATE_COUNTER(year))
    const e = await tx.estimate.create({
      data: { ...data, number: formatEstimateNumber(seq, year), year, seq, createdById: user.id, items: { create: itemNames.map((name, i) => ({ name, sortOrder: i + 1 })) } },
    })
    await audit(tx, { userId: user.id, action: 'TAO', entity: 'Estimate', entityId: e.id, detail: e.number })
    return e
  })
  revalidatePath('/du-toan')
  redirect(`/du-toan/${e.id}/hang-muc`)
}

export async function updateEstimate(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  const { error } = await editable(user, id)
  if (error) return { error }
  const parsed = await readHeader(user, fd)
  if (!parsed.data) return { error: parsed.error }
  await prisma.$transaction(async (tx) => {
    await tx.estimate.update({ where: { id }, data: parsed.data })
    await repriceNormLines(tx, id)
    await audit(tx, { userId: user.id, action: 'SUA', entity: 'Estimate', entityId: id })
  })
  return done(id, 'Đã lưu thông tin chung, cập nhật giá các dòng định mức theo bảng giá đã chọn')
}

function rate(fd: FormData, key: string): number | null {
  const v = num(fd, key)
  if (v === null) return 0
  if (v < 0 || v > 100) return null
  return v
}

/** Tỷ lệ chi phí: tra theo Phụ lục III TT 36/2026 hoặc nhập tay kèm ghi chú căn cứ */
export async function saveRates(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  const { error } = await editable(user, id)
  if (error) return { error }
  const workCategory = str(fd, 'workCategory')
  const overheadBase = str(fd, 'overheadBase') === 'NC' ? 'NC' : 'T'
  const campCategory = str(fd, 'campCategory')
  const scaleRaw = num(fd, 'scaleBillion')
  if (workCategory && !(WORK_CATEGORIES as readonly string[]).includes(workCategory)) return { error: 'Loại công trình không hợp lệ' }
  if (campCategory && !(CAMP_CATEGORIES as readonly string[]).includes(campCategory)) return { error: 'Loại công trình tra nhà tạm không hợp lệ' }
  if (scaleRaw !== null && scaleRaw < 0) return { error: 'Quy mô không hợp lệ' }
  const base = { workCategory, overheadBase, campCategory, scaleBillion: scaleRaw }

  if (str(fd, 'mode') === 'tra') {
    if (!workCategory) return { error: 'Chọn loại công trình để tra tỷ lệ' }
    const full = await loadEstimate(id)
    const company = await getCompany()
    const { totals } = summarizeEstimate(full, company.estimatePriceStaleMonths)
    const rows = await prisma.costRate.findMany({ where: { legalBasis: { code: '36/2026/TT-BXD' } }, select: { kind: true, category: true, upToBillion: true, rate: true } })
    const scaleBillion = scaleRaw ?? totals.direct / 1e9
    const laborBillion = scaleRaw ?? totals.nc / 1e9
    const r = ratesFromTables(rows, { workCategory, overheadBase, includeUndefined: bool(fd, 'includeUndefined'), campCategory, scaleBillion, laborBillion })
    if (r.overheadRate === null || r.profitRate === null) return { error: 'Không tra được tỷ lệ cho loại công trình đã chọn' }
    const scaleNote = scaleRaw === null ? ' (quy mô lấy theo chi phí trực tiếp của dự toán này, chưa phải chi phí xây dựng trước thuế của cả công trình)' : ''
    const rateNote = `Tra theo Phụ lục III TT 36/2026/TT-BXD: ${r.notes.join('; ')}${scaleNote}.`
    await prisma.$transaction(async (tx) => {
      await tx.estimate.update({
        where: { id },
        data: { ...base, overheadRate: r.overheadRate as number, undefinedRate: r.undefinedRate, profitRate: r.profitRate as number, campRate: r.campRate, rateNote },
      })
      await audit(tx, { userId: user.id, action: 'TRA_TY_LE', entity: 'Estimate', entityId: id, detail: rateNote })
    })
    return done(id, 'Đã tra tỷ lệ theo TT 36/2026')
  }

  const overheadRate = rate(fd, 'overheadRate')
  const undefinedRate = rate(fd, 'undefinedRate')
  const profitRate = rate(fd, 'profitRate')
  const campRate = rate(fd, 'campRate')
  if ([overheadRate, undefinedRate, profitRate, campRate].some((v) => v === null)) return { error: 'Tỷ lệ phải từ 0 đến 100%' }
  const rateNote = str(fd, 'rateNote')
  if (!rateNote) return { error: 'Nhập tỷ lệ tay thì ghi căn cứ (văn bản, bảng, cột)' }
  await prisma.$transaction(async (tx) => {
    await tx.estimate.update({
      where: { id },
      data: { ...base, overheadRate: overheadRate as number, undefinedRate: undefinedRate as number, profitRate: profitRate as number, campRate: campRate as number, rateNote },
    })
    await audit(tx, { userId: user.id, action: 'SUA_TY_LE', entity: 'Estimate', entityId: id, detail: rateNote })
  })
  return done(id, 'Đã lưu tỷ lệ chi phí')
}

function readCoefficients(fd: FormData): { k?: { vl: number; nc: number; m: number }; reason?: string | null; error?: string } {
  const vl = num(fd, 'kVl') ?? 1
  const nc = num(fd, 'kNc') ?? 1
  const m = num(fd, 'kM') ?? 1
  if ([vl, nc, m].some((v) => v <= 0 || v > 10)) return { error: 'Hệ số điều chỉnh phải lớn hơn 0 và không quá 10' }
  const reason = str(fd, 'adjustReason')
  if ((vl !== 1 || nc !== 1 || m !== 1) && !reason) return { error: 'Có hệ số khác 1 thì ghi căn cứ điều chỉnh' }
  return { k: { vl, nc, m }, reason }
}

function readQuantity(fd: FormData): number | null {
  const q = num(fd, 'quantity')
  if (q === null || q <= 0) return null
  return roundQuantity(q)
}

/** Thêm công tác theo mã định mức đã duyệt; hao phí, đơn giá chụp tại thời điểm thêm */
export async function addNormLine(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  const { e, error } = await editable(user, id)
  if (!e) return { error }
  const normId = str(fd, 'normId')
  if (!normId) return { error: 'Chọn mã định mức' }
  const quantity = readQuantity(fd)
  if (quantity === null) return { error: 'Khối lượng phải lớn hơn 0' }
  const coef = readCoefficients(fd)
  if (!coef.k) return { error: coef.error }
  const item = await readItemId(id, fd)
  if (item.error) return { error: item.error }
  const norm = await normWithComponents(prisma, normId)
  if (!norm) return { error: 'Mã định mức không tồn tại' }
  if (norm.status !== 'DA_DUYET') return { error: 'Mã định mức chưa được Giám đốc duyệt' }
  if (!norm.components.length) return { error: 'Mã định mức chưa có hao phí' }
  const prices = await priceLookup(prisma, e)
  const comps = snapshotComponents(normComponents(norm), prices)
  const calc = computeLine(comps, quantity, coef.k)
  await prisma.$transaction(async (tx) => {
    const last = await tx.estimateLine.aggregate({ where: { estimateId: id }, _max: { sortOrder: true } })
    await tx.estimateLine.create({
      data: {
        estimateId: id,
        sortOrder: (last._max.sortOrder ?? 0) + 1,
        itemId: item.itemId,
        section: str(fd, 'section'),
        kind: 'DINH_MUC',
        normId,
        code: norm.code,
        name: norm.name,
        unit: norm.unit,
        quantity,
        quantityNote: str(fd, 'quantityNote'),
        kVl: coef.k!.vl,
        kNc: coef.k!.nc,
        kM: coef.k!.m,
        adjustReason: coef.reason ?? null,
        components: comps,
        unitVl: calc.unitVl,
        unitNc: calc.unitNc,
        unitM: calc.unitM,
        amountVl: calc.amountVl,
        amountNc: calc.amountNc,
        amountM: calc.amountM,
      },
    })
    await audit(tx, { userId: user.id, action: 'THEM_DONG', entity: 'Estimate', entityId: id, detail: `${norm.code} x ${quantity}` })
  })
  return done(id, calc.missing.length ? `Đã thêm ${norm.code}. Chưa có giá: ${calc.missing.join(', ')}` : `Đã thêm ${norm.code}`)
}

/** Thêm dòng theo báo giá nhà cung cấp (cây, cỏ, vật tư không có trong định mức) */
export async function addQuoteLine(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  const { e, error } = await editable(user, id)
  if (!e) return { error }
  const itemId = str(fd, 'priceItemId')
  if (!itemId) return { error: 'Chọn hạng mục báo giá' }
  const quantity = readQuantity(fd)
  if (quantity === null) return { error: 'Khối lượng phải lớn hơn 0' }
  const target = await readItemId(id, fd)
  if (target.error) return { error: target.error }
  const item = await prisma.priceItem.findUnique({ where: { id: itemId }, include: { resource: true, priceTable: true } })
  if (!item || item.priceTable.kind !== 'BAO_GIA') return { error: 'Hạng mục báo giá không hợp lệ' }
  if (item.priceTable.status !== 'DA_DUYET') return { error: 'Báo giá chưa được Giám đốc duyệt' }
  const t = item.priceTable
  const comps = [{ code: item.resource.code, name: item.resource.name, unit: item.resource.unit, kind: 'VL' as const, qty: 1, price: item.price }]
  const calc = computeLine(comps, quantity, { vl: 1, nc: 1, m: 1 })
  const source = quoteSource(t)
  await prisma.$transaction(async (tx) => {
    const last = await tx.estimateLine.aggregate({ where: { estimateId: id }, _max: { sortOrder: true } })
    await tx.estimateLine.create({
      data: {
        estimateId: id,
        sortOrder: (last._max.sortOrder ?? 0) + 1,
        itemId: target.itemId,
        section: str(fd, 'section'),
        kind: 'BAO_GIA',
        priceTableId: t.id,
        code: 'BG',
        name: item.resource.name,
        unit: item.resource.unit,
        quantity,
        quantityNote: str(fd, 'quantityNote'),
        components: comps,
        source,
        unitVl: calc.unitVl,
        unitNc: 0,
        unitM: 0,
        amountVl: calc.amountVl,
        amountNc: 0,
        amountM: 0,
      },
    })
    await audit(tx, { userId: user.id, action: 'THEM_DONG', entity: 'Estimate', entityId: id, detail: `BG ${item.resource.code} x ${quantity}` })
  })
  return done(id, `Đã thêm ${item.resource.name}`)
}

function decimalField(fd: FormData, name: string): number | null | 'invalid' {
  const raw = str(fd, name)
  if (!raw) return null
  // Cùng cách đọc số với ô khối lượng: dấu chấm phân cách nghìn, dấu phẩy thập phân
  const n = parseNumber(raw)
  return n === null ? 'invalid' : n
}

/**
 * Đọc thông số cước vận chuyển (Ken chốt 19/12/2026: người lập nhập tay loại xe, cự ly, đơn giá cước; không nạp sẵn số).
 * Khối lượng: nhập trực tiếp, hoặc để trống và chọn vật liệu trong bảng tổng hợp để lấy khối lượng × hệ số đổi đơn vị.
 */
async function readTransport(estimateId: string, fd: FormData, excludeLineId?: string) {
  const fields = ['distanceKm', 'rate', 'shiftPrice', 'capacity', 'tripsPerShift', 'loading', 'factor', 'quantity'] as const
  const v: Record<(typeof fields)[number], number | null> = { distanceKm: null, rate: null, shiftPrice: null, capacity: null, tripsPerShift: null, loading: null, factor: null, quantity: null }
  const labels: Record<(typeof fields)[number], string> = {
    distanceKm: 'Cự ly',
    rate: 'Đơn giá cước',
    shiftPrice: 'Giá ca xe',
    capacity: 'Tải trọng mỗi chuyến',
    tripsPerShift: 'Số chuyến mỗi ca',
    loading: 'Chi phí bốc xếp',
    factor: 'Hệ số đổi đơn vị',
    quantity: 'Khối lượng vận chuyển',
  }
  for (const f of fields) {
    const n = decimalField(fd, f)
    if (n === 'invalid') return { error: `${labels[f]} không phải là số` }
    v[f] = n
  }
  const method = TRANSPORT_METHODS.find((m) => m === str(fd, 'method')) as TransportMethod | undefined
  if (!method) return { error: 'Chọn cách tính cước' }
  const vehicle = str(fd, 'vehicle')
  if (!vehicle) return { error: 'Nhập loại xe' }
  const source = str(fd, 'source')
  if (!source) return { error: 'Ghi nguồn đơn giá cước (báo giá nhà xe, hợp đồng vận chuyển, bảng giá ca máy...)' }
  if (v.distanceKm !== null && v.distanceKm <= 0) return { error: 'Cự ly phải lớn hơn 0' }
  const factor = v.factor ?? 1
  if (factor <= 0 || factor > 1000) return { error: 'Hệ số đổi đơn vị phải lớn hơn 0' }
  const sourceCode = str(fd, 'sourceCode')
  let material = str(fd, 'material')
  let unit = str(fd, 'unit')
  let quantity = v.quantity
  let quantityNote = str(fd, 'quantityNote')
  if (sourceCode) {
    const lines = await prisma.estimateLine.findMany({ where: { estimateId, kind: { not: 'VAN_CHUYEN' }, ...(excludeLineId ? { id: { not: excludeLineId } } : {}) } })
    const rows = materialSummary(lines.map((l) => ({ quantity: l.quantity, kVl: l.kVl, kNc: l.kNc, kM: l.kM, components: parseComponents(l.components) }))).filter(
      (m) => m.kind === 'VL' && m.code === sourceCode,
    )
    if (!rows.length) return { error: `Vật liệu ${sourceCode} không có trong bảng tổng hợp của dự toán` }
    const total = roundQuantity(rows.reduce((s, r) => s + r.quantity, 0))
    material = material || rows[0].name
    unit = unit || rows[0].unit
    if (quantity === null) {
      quantity = transportQuantity(total, factor)
      if (!quantityNote) quantityNote = factor === 1 ? `${sourceCode}: ${String(total).replace('.', ',')} ${rows[0].unit}` : `${sourceCode}: ${String(total).replace('.', ',')} ${rows[0].unit} x ${String(factor).replace('.', ',')}`
    }
  }
  if (!material) return { error: 'Nhập tên vật liệu vận chuyển hoặc chọn vật liệu trong bảng tổng hợp' }
  if (!unit) return { error: 'Nhập đơn vị tính cước' }
  if (quantity === null || quantity <= 0) return { error: 'Khối lượng vận chuyển phải lớn hơn 0' }
  quantity = roundQuantity(quantity)
  const params: TransportParams = {
    material,
    vehicle,
    distanceKm: v.distanceKm,
    method,
    rate: v.rate,
    shiftPrice: v.shiftPrice,
    capacity: v.capacity,
    tripsPerShift: v.tripsPerShift,
    loading: v.loading ?? 0,
    sourceCode,
    factor,
  }
  const price = transportUnitPrice(params)
  if ('error' in price) return { error: price.error }
  const comps = [{ code: 'VC', name: `Cước vận chuyển ${material} (${price.formula})`, unit, kind: 'VL' as const, qty: 1, price: price.unit }]
  const calc = computeLine(comps, quantity, { vl: 1, nc: 1, m: 1 })
  return {
    data: {
      params,
      name: transportLineName(params),
      unit,
      quantity,
      quantityNote,
      source,
      comps,
      calc,
    },
  }
}

/** Thêm dòng cước vận chuyển vật liệu đến hiện trường (tính vào chi phí vật liệu) */
export async function addTransportLine(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  const { e, error } = await editable(user, id)
  if (!e) return { error }
  const r = await readTransport(id, fd)
  if (!r.data) return { error: r.error }
  const d = r.data
  const target = await readItemId(id, fd)
  if (target.error) return { error: target.error }
  await prisma.$transaction(async (tx) => {
    const last = await tx.estimateLine.aggregate({ where: { estimateId: id }, _max: { sortOrder: true } })
    await tx.estimateLine.create({
      data: {
        estimateId: id,
        sortOrder: (last._max.sortOrder ?? 0) + 1,
        itemId: target.itemId,
        section: str(fd, 'section') ?? TRANSPORT_SECTION,
        kind: 'VAN_CHUYEN',
        code: 'VC',
        name: d.name,
        unit: d.unit,
        quantity: d.quantity,
        quantityNote: d.quantityNote,
        components: d.comps,
        transport: d.params,
        source: d.source,
        unitVl: d.calc.unitVl,
        unitNc: 0,
        unitM: 0,
        amountVl: d.calc.amountVl,
        amountNc: 0,
        amountM: 0,
      },
    })
    await audit(tx, { userId: user.id, action: 'THEM_DONG', entity: 'Estimate', entityId: id, detail: `VC ${d.params.material} x ${d.quantity} ${d.unit}` })
  })
  return done(id, `Đã thêm cước vận chuyển ${d.params.material}`)
}

const IMPORT_FILE_LIMIT = 4 * 1024 * 1024

/**
 * Nhập khối lượng từ Excel (giai đoạn 2): tệp .xlsx hoặc bảng dán, có cột "Mã hiệu", "Khối lượng" (tùy chọn "Hạng mục",
 * "Nội dung", "Đơn vị", "Diễn giải"). Mã ghép với định mức đã duyệt hoặc báo giá đã duyệt còn hiệu lực tại ngày lập;
 * có một dòng lỗi thì không nhập dòng nào.
 */
export async function importLines(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  const { e, error } = await editable(user, id)
  if (!e) return { error }
  let sheet: ReadCell[][]
  const file = fd.get('file')
  const pasted = str(fd, 'rows')
  if (file instanceof File && file.size > 0) {
    if (file.size > IMPORT_FILE_LIMIT) return { error: 'Tệp lớn hơn 4 MB' }
    if (!/\.xlsx$/i.test(file.name)) return { error: 'Chỉ nhận tệp Excel .xlsx (tệp .xls cũ: mở bằng Excel, lưu lại dạng .xlsx)' }
    try {
      sheet = readXlsxFirstSheet(Buffer.from(await file.arrayBuffer()))
    } catch (err) {
      return { error: `Không đọc được tệp: ${err instanceof Error ? err.message : 'lỗi định dạng'}` }
    }
  } else if (pasted) {
    sheet = rowsFromPastedText(pasted)
  } else {
    return { error: 'Chọn tệp Excel hoặc dán bảng khối lượng' }
  }
  const parsed = parseQuantitySheet(sheet)
  if (parsed.errors.length) return { error: summarizeErrors(parsed.errors) }
  const target = await readItemId(id, fd)
  if (target.error) return { error: target.error }

  const [norms, items, prices] = await Promise.all([
    prisma.norm.findMany({ where: { status: 'DA_DUYET' }, include: { normSet: { select: { code: true } }, components: { orderBy: { sortOrder: 'asc' }, include: { resource: true } } } }),
    prisma.priceItem.findMany({
      where: { priceTable: { kind: 'BAO_GIA', status: 'DA_DUYET', OR: [{ validUntil: null }, { validUntil: { gte: e.estimateDate } }] } },
      include: { resource: true, priceTable: true },
    }),
    priceLookup(prisma, e),
  ])
  const { matched, errors } = matchImportRows(
    parsed.rows,
    norms.filter((n) => n.components.length).map((n) => ({ id: n.id, code: n.code, unit: n.unit, setCode: n.normSet.code })),
    items.map((i) => ({ id: i.id, code: i.resource.code, name: i.resource.name, unit: i.resource.unit, supplier: i.priceTable.supplier })),
  )
  if (errors.length) return { error: summarizeErrors(errors) }

  const missing = new Set<string>()
  const data = matched.map((m) => {
    if (m.kind === 'DINH_MUC') {
      const norm = norms.find((n) => n.id === m.normId)!
      const comps = snapshotComponents(normComponents(norm), prices)
      const calc = computeLine(comps, m.quantity, { vl: 1, nc: 1, m: 1 })
      calc.missing.forEach((c) => missing.add(c))
      return { kind: 'DINH_MUC' as const, normId: norm.id, priceTableId: null, code: norm.code, name: norm.name, unit: norm.unit, comps, calc, source: null, row: m }
    }
    const item = items.find((i) => i.id === m.itemId)!
    const comps = [{ code: item.resource.code, name: item.resource.name, unit: item.resource.unit, kind: 'VL' as const, qty: 1, price: item.price }]
    const calc = computeLine(comps, m.quantity, { vl: 1, nc: 1, m: 1 })
    return { kind: 'BAO_GIA' as const, normId: null, priceTableId: item.priceTableId, code: 'BG', name: item.resource.name, unit: item.resource.unit, comps, calc, source: quoteSource(item.priceTable), row: m }
  })
  await prisma.$transaction(async (tx) => {
    const last = await tx.estimateLine.aggregate({ where: { estimateId: id }, _max: { sortOrder: true } })
    let order = last._max.sortOrder ?? 0
    for (const d of data) {
      await tx.estimateLine.create({
        data: {
          estimateId: id,
          sortOrder: ++order,
          itemId: target.itemId,
          section: d.row.section,
          kind: d.kind,
          normId: d.normId,
          priceTableId: d.priceTableId,
          code: d.code,
          name: d.name,
          unit: d.unit,
          quantity: d.row.quantity,
          quantityNote: d.row.note,
          components: d.comps,
          source: d.source,
          unitVl: d.calc.unitVl,
          unitNc: d.calc.unitNc,
          unitM: d.calc.unitM,
          amountVl: d.calc.amountVl,
          amountNc: d.calc.amountNc,
          amountM: d.calc.amountM,
        },
      })
    }
    const fileName = file instanceof File && file.size > 0 ? file.name : 'bảng dán'
    await audit(tx, { userId: user.id, action: 'NHAP_EXCEL', entity: 'Estimate', entityId: id, detail: `${data.length} dòng từ ${fileName}` })
  })
  const miss = missing.size ? ` Chưa có giá: ${[...missing].join(', ')}.` : ''
  return done(id, `Đã nhập ${data.length} dòng.${miss}`)
}

function summarizeErrors(errors: string[]): string {
  const head = errors.slice(0, 8).join('; ')
  return errors.length > 8 ? `${head}; và ${errors.length - 8} lỗi khác. Chưa nhập dòng nào.` : `${head}. Chưa nhập dòng nào.`
}

function quoteSource(t: { name: string; supplier: string | null; quoteRef: string | null; quoteDate: Date | null; includes: string | null }): string {
  const source = [t.supplier, t.quoteRef ? `số ${t.quoteRef}` : null, t.quoteDate ? `ngày ${t.quoteDate.toISOString().slice(0, 10).split('-').reverse().join('/')}` : null, t.includes ? `giá gồm ${t.includes}` : null]
    .filter(Boolean)
    .join(', ')
  return source || t.name
}

async function editableLine(user: SessionUser, lineId: string) {
  const line = await prisma.estimateLine.findUnique({ where: { id: lineId } })
  if (!line) return { error: 'Dòng không tồn tại' }
  const { error } = await editable(user, line.estimateId)
  if (error) return { error }
  return { line }
}

export async function updateLine(lineId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  const { line, error } = await editableLine(user, lineId)
  if (!line) return { error }
  if (line.kind === 'VAN_CHUYEN') return updateTransportLine(user, line, fd)
  const quantity = readQuantity(fd)
  if (quantity === null) return { error: 'Khối lượng phải lớn hơn 0' }
  const coef = line.kind === 'DINH_MUC' ? readCoefficients(fd) : { k: { vl: 1, nc: 1, m: 1 }, reason: null }
  if (!coef.k) return { error: coef.error }
  const target = await readItemId(line.estimateId, fd)
  if (target.error) return { error: target.error }
  const calc = computeLine(parseComponents(line.components), quantity, coef.k)
  await prisma.$transaction(async (tx) => {
    await tx.estimateLine.update({
      where: { id: lineId },
      data: {
        quantity,
        ...(fd.has('itemId') ? { itemId: target.itemId } : {}),
        section: str(fd, 'section'),
        quantityNote: str(fd, 'quantityNote'),
        kVl: coef.k!.vl,
        kNc: coef.k!.nc,
        kM: coef.k!.m,
        adjustReason: coef.reason ?? null,
        unitVl: calc.unitVl,
        unitNc: calc.unitNc,
        unitM: calc.unitM,
        amountVl: calc.amountVl,
        amountNc: calc.amountNc,
        amountM: calc.amountM,
      },
    })
    await audit(tx, { userId: user.id, action: 'SUA_DONG', entity: 'Estimate', entityId: line.estimateId, detail: `${line.code} x ${quantity}` })
  })
  return done(line.estimateId, 'Đã lưu dòng')
}

async function updateTransportLine(user: SessionUser, line: { id: string; estimateId: string }, fd: FormData): Promise<ActionState> {
  const r = await readTransport(line.estimateId, fd, line.id)
  if (!r.data) return { error: r.error }
  const d = r.data
  const target = await readItemId(line.estimateId, fd)
  if (target.error) return { error: target.error }
  await prisma.$transaction(async (tx) => {
    await tx.estimateLine.update({
      where: { id: line.id },
      data: {
        ...(fd.has('itemId') ? { itemId: target.itemId } : {}),
        section: str(fd, 'section') ?? TRANSPORT_SECTION,
        name: d.name,
        unit: d.unit,
        quantity: d.quantity,
        quantityNote: d.quantityNote,
        components: d.comps,
        transport: d.params,
        source: d.source,
        unitVl: d.calc.unitVl,
        amountVl: d.calc.amountVl,
      },
    })
    await audit(tx, { userId: user.id, action: 'SUA_DONG', entity: 'Estimate', entityId: line.estimateId, detail: `VC ${d.params.material} x ${d.quantity} ${d.unit}` })
  })
  return done(line.estimateId, 'Đã lưu dòng cước vận chuyển')
}

export async function deleteLine(lineId: string): Promise<ActionState> {
  const user = await requireUser()
  const { line, error } = await editableLine(user, lineId)
  if (!line) return { error }
  await prisma.$transaction(async (tx) => {
    await tx.estimateLine.delete({ where: { id: lineId } })
    await audit(tx, { userId: user.id, action: 'XOA_DONG', entity: 'Estimate', entityId: line.estimateId, detail: line.code })
  })
  return done(line.estimateId, 'Đã xóa dòng')
}

export async function submitEstimate(id: string): Promise<ActionState> {
  const user = await requireUser()
  const { error } = await editable(user, id)
  if (error) return { error }
  const full = await loadEstimate(id)
  if (!full.lines.length) return { error: 'Dự toán chưa có công tác' }
  const missing = full.lines.flatMap((l) => parseComponents(l.components).filter((c) => c.price === null && c.unit.trim() !== '%').map((c) => c.code))
  if (missing.length) return { error: `Chưa có giá cho tài nguyên: ${[...new Set(missing)].join(', ')}` }
  if (full.lines.some((l) => l.norm && l.norm.status !== 'DA_DUYET')) return { error: 'Có mã định mức chưa duyệt' }
  if (full.overheadRate === 0 && full.profitRate === 0) return { error: 'Chưa chọn tỷ lệ chi phí chung, thu nhập chịu thuế tính trước' }
  await prisma.$transaction(async (tx) => {
    await tx.estimate.update({ where: { id }, data: { status: 'CHO_DUYET' } })
    await audit(tx, { userId: user.id, action: 'TRINH_DUYET', entity: 'Estimate', entityId: id })
  })
  return done(id, 'Đã trình Giám đốc duyệt')
}

export async function approveEstimate(id: string): Promise<ActionState> {
  const user = await requireUser()
  if (!can.approveEstimate(user)) return { error: 'Chỉ Giám đốc duyệt dự toán' }
  const e = await visibleEstimate(user, id)
  if (e.status !== 'CHO_DUYET') return { error: 'Dự toán không chờ duyệt' }
  await prisma.$transaction(async (tx) => {
    await tx.estimate.update({ where: { id }, data: { status: 'DA_DUYET', approvedById: user.id, approvedAt: new Date() } })
    if (e.previousId) await tx.estimate.update({ where: { id: e.previousId }, data: { status: 'THAY_THE' } })
    await audit(tx, { userId: user.id, action: 'DUYET', entity: 'Estimate', entityId: id, detail: e.createdById === user.id ? 'Tự lập, tự duyệt' : undefined })
  })
  return done(id, 'Đã duyệt dự toán')
}

export async function returnEstimate(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.approveEstimate(user)) return { error: 'Chỉ Giám đốc duyệt dự toán' }
  const e = await visibleEstimate(user, id)
  if (e.status !== 'CHO_DUYET') return { error: 'Dự toán không chờ duyệt' }
  const reason = str(fd, 'reason')
  if (!reason) return { error: 'Nhập lý do trả lại' }
  await prisma.$transaction(async (tx) => {
    await tx.estimate.update({ where: { id }, data: { status: 'NHAP' } })
    await audit(tx, { userId: user.id, action: 'TRA_LAI', entity: 'Estimate', entityId: id, detail: reason })
  })
  return done(id, 'Đã trả lại người lập')
}

/** Sửa dự toán đã duyệt: tạo phiên bản mới cùng số, bản cũ chuyển "Đã thay thế" khi bản mới được duyệt */
export async function newVersion(id: string): Promise<ActionState> {
  const user = await requireUser()
  const e = await visibleEstimate(user, id)
  if (!can.estimate(user) || !can.editEstimate(user, e)) return { error: 'Bạn không có quyền sửa dự toán này' }
  if (e.archivedAt) return { error: 'Dự toán đã lưu trữ. Mở lại trước khi thao tác.' }
  if (e.status !== 'DA_DUYET') return { error: 'Chỉ tạo phiên bản mới từ dự toán đã duyệt' }
  const exists = await prisma.estimate.findUnique({ where: { previousId: id } })
  if (exists) return { error: `Đã có phiên bản lần ${exists.version}` }
  const [lines, items] = await Promise.all([
    prisma.estimateLine.findMany({ where: { estimateId: id }, orderBy: { sortOrder: 'asc' } }),
    prisma.estimateItem.findMany({ where: { estimateId: id }, orderBy: { sortOrder: 'asc' } }),
  ])
  const created = await prisma.$transaction(async (tx) => {
    const { id: _id, createdAt: _c, updatedAt: _u, approvedAt: _a, approvedById: _b, quoteId: _q, investorCosts, quoteDoc, ...rest } = e
    const n = await tx.estimate.create({
      data: {
        ...rest,
        ...(investorCosts === null ? {} : { investorCosts: investorCosts as Prisma.InputJsonValue }),
        ...(quoteDoc === null ? {} : { quoteDoc: quoteDoc as Prisma.InputJsonValue }),
        version: e.version + 1,
        previousId: id,
        status: 'NHAP',
        createdById: user.id,
      },
    })
    // Hạng mục chép sang phiên bản mới, dòng gắn lại đúng hạng mục tương ứng
    const itemMap = new Map<string, string>()
    for (const it of items) {
      const c = await tx.estimateItem.create({ data: { estimateId: n.id, sortOrder: it.sortOrder, name: it.name, note: it.note } })
      itemMap.set(it.id, c.id)
    }
    for (const { id: _lid, estimateId: _eid, itemId, components, transport, ...l } of lines) {
      await tx.estimateLine.create({
        data: {
          ...l,
          estimateId: n.id,
          itemId: itemId ? (itemMap.get(itemId) ?? null) : null,
          components: components as Prisma.InputJsonValue,
          ...(transport === null ? {} : { transport: transport as Prisma.InputJsonValue }),
        },
      })
    }
    await audit(tx, { userId: user.id, action: 'TAO_SUA_DOI', entity: 'Estimate', entityId: n.id, detail: `${e.number} lần ${n.version}` })
    return n
  })
  revalidatePath('/du-toan')
  redirect(`/du-toan/${created.id}`)
}

/** Lập báo giá nháp từ dự toán đã duyệt (đặc tả GĐ1 mục 7); người lập báo giá điều chỉnh giá bán theo QT-KD-01 */
export async function createQuoteFromEstimate(id: string): Promise<ActionState> {
  const user = await requireUser()
  if (!can.sell(user)) return { error: 'Bạn không có quyền lập báo giá' }
  const e = await visibleEstimate(user, id)
  if (e.archivedAt) return { error: 'Dự toán đã lưu trữ. Mở lại trước khi thao tác.' }
  if (e.status !== 'DA_DUYET') return { error: 'Chỉ lập báo giá từ dự toán đã duyệt' }
  if (e.quoteId) return { error: 'Dự toán đã có báo giá' }
  if (!e.opportunityId) return { error: 'Gắn dự toán với cơ hội bán hàng để lấy khách hàng, mảng kinh doanh' }
  const opp = await visibleOpportunity(user, e.opportunityId)
  const company = await getCompany()
  const full = await loadEstimate(id)
  const { totals } = summarizeEstimate(full, company.estimatePriceStaleMonths)
  const draft = quoteLinesFromEstimate(full.lines, totals, { campRate: e.campRate })
  if (!draft.length) return { error: 'Dự toán chưa có chi phí' }
  const lines = draft.map((l, i) => ({ ...l, sortOrder: i, amount: lineAmount(l), costAmount: lineCost(l) }))
  const vatRate = VAT_RATES.includes(e.vatRate) ? e.vatRate : company.defaultVatRate
  const t = computeTotals(lines, vatRate)
  const { result: broker } = await computeQuoteBroker({ subtotal: t.subtotal, costTotal: t.costTotal, isRenewal: false, segmentId: opp.segmentId, opportunityId: opp.id })
  const quoteDate = e.estimateDate
  const year = quoteDate.getUTCFullYear()
  const q = await prisma.$transaction(async (tx) => {
    const seq = await nextSeq(tx, COUNTER_KEYS.quote(year))
    const q = await tx.quote.create({
      data: {
        number: formatQuoteNumber(seq, year),
        year,
        seq,
        customerId: opp.customerId,
        opportunityId: opp.id,
        segmentId: opp.segmentId,
        title: e.title,
        quoteDate,
        validUntil: addDays(quoteDate, company.quoteValidDays),
        vatRate,
        note: `Lập từ dự toán ${e.number}${e.version > 1 ? ` lần ${e.version}` : ''}: đơn giá đang bằng chi phí trực tiếp theo định mức; nhóm D gồm chi phí gián tiếp, thu nhập chịu thuế tính trước. Điều chỉnh giá bán trước khi trình duyệt.`,
        ...t,
        brokerRate: broker.rate,
        brokerFee: broker.fee,
        marginAfterBroker: broker.marginAfterBroker,
        contributionMargin: broker.contributionMargin,
        createdById: user.id,
        lines: { create: lines },
      },
    })
    await tx.estimate.update({ where: { id }, data: { quoteId: q.id } })
    await audit(tx, { userId: user.id, action: 'TAO', entity: 'Quote', entityId: q.id, detail: `${q.number} từ dự toán ${e.number}` })
    await audit(tx, { userId: user.id, action: 'LAP_BAO_GIA', entity: 'Estimate', entityId: id, detail: q.number })
    return q
  })
  revalidatePath('/bao-gia')
  redirect(`/bao-gia/${q.id}`)
}

/** Hợp đồng của dự toán: gắn trực tiếp, hoặc hợp đồng lập từ báo giá của dự toán */
async function estimateContractId(e: Estimate): Promise<string | null> {
  if (e.contractId) return e.contractId
  if (!e.quoteId) return null
  const c = await prisma.contract.findFirst({ where: { quoteId: e.quoteId, status: { not: 'HUY' } }, select: { id: true } })
  return c?.id ?? null
}

/**
 * Đổ chi phí trực tiếp vào dự toán công trình của hợp đồng (vật liệu, nhân công, máy); Giám đốc duyệt lại ở hợp đồng.
 * Ghi lại dự toán nguồn để so sánh theo dòng công tác (giai đoạn 3); khoản chi đã gắn dòng của phiên bản cũ được chuyển
 * sang dòng cùng thứ tự, cùng mã ở phiên bản mới.
 */
export async function pushToBudget(id: string): Promise<ActionState> {
  const user = await requireUser()
  const e = await visibleEstimate(user, id)
  if (e.archivedAt) return { error: 'Dự toán đã lưu trữ. Mở lại trước khi thao tác.' }
  if (e.status !== 'DA_DUYET') return { error: 'Chỉ dùng dự toán đã duyệt' }
  const contractId = await estimateContractId(e)
  if (!contractId) return { error: 'Gắn dự toán với hợp đồng trước' }
  const contract = await visibleContract(user, contractId)
  if (!contract.projectCode) return { error: 'Hợp đồng chưa có mã công trình' }
  if (!['DA_KY', 'HOAN_THANH', 'THANH_LY'].includes(contract.status)) return { error: 'Hợp đồng chưa ký' }
  if (!can.updateProject(user, contract)) return { error: 'Bạn không có quyền cập nhật công trình này' }
  const existing = await prisma.projectBudget.findUnique({ where: { contractId: contract.id } })
  if (existing?.settledAt) return { error: 'Công trình đã chốt quyết toán' }
  const company = await getCompany()
  const full = await loadEstimate(id)
  const { totals } = summarizeEstimate(full, company.estimatePriceStaleMonths)
  const values = { materials: roundVnd(totals.vl), labor: roundVnd(totals.nc), machinery: roundVnd(totals.m), other: existing?.other ?? 0 }
  const note = `Chi phí trực tiếp lấy từ dự toán ${e.number}${e.version > 1 ? ` lần ${e.version}` : ''}.`
  let moved = 0
  let unlinked = 0
  await prisma.$transaction(async (tx) => {
    await tx.projectBudget.upsert({
      where: { contractId: contract.id },
      create: { contractId: contract.id, createdById: user.id, ...values, note, status: 'NHAP', estimateId: id },
      update: { ...values, note, status: 'NHAP', approvedById: null, approvedAt: null, estimateId: id },
    })
    if (!e.contractId) await tx.estimate.update({ where: { id }, data: { contractId: contract.id } })
    if (existing?.estimateId && existing.estimateId !== id) {
      const tagged = await tx.projectCost.findMany({ where: { contractId: contract.id, estimateLineId: { not: null } }, include: { estimateLine: { select: { sortOrder: true, code: true, estimateId: true } } } })
      for (const c of tagged) {
        if (!c.estimateLine || c.estimateLine.estimateId === id) continue
        const target = full.lines.find((l) => l.sortOrder === c.estimateLine!.sortOrder && l.code === c.estimateLine!.code)
        await tx.projectCost.update({ where: { id: c.id }, data: { estimateLineId: target?.id ?? null } })
        if (target) moved++
        else unlinked++
      }
    }
    await audit(tx, { userId: user.id, action: existing ? 'DIEU_CHINH_DU_TOAN' : 'LAP_DU_TOAN', entity: 'Contract', entityId: contract.id, detail: note })
    await audit(tx, { userId: user.id, action: 'DO_NGAN_SACH', entity: 'Estimate', entityId: id, detail: contract.number })
  })
  revalidatePath(`/hop-dong/${contract.id}`)
  const relink = moved || unlinked ? ` Khoản chi đã gắn dòng: chuyển ${moved}${unlinked ? `, bỏ gắn ${unlinked} (dòng không còn ở phiên bản này)` : ''}.` : ''
  return done(id, `Đã đổ chi phí trực tiếp vào dự toán công trình của hợp đồng ${contract.number}. Trình Giám đốc duyệt tại hợp đồng.${relink}`)
}

/** Gắn cơ hội, hợp đồng cho dự toán (cả khi đã duyệt, vì không đổi chi phí); không đổi cơ hội khi đã lập báo giá */
export async function linkEstimate(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  const e = await visibleEstimate(user, id)
  if (e.archivedAt) return { error: 'Dự toán đã lưu trữ. Mở lại trước khi thao tác.' }
  if (!can.estimate(user) || !can.editEstimate(user, e)) return { error: 'Bạn không có quyền sửa dự toán này' }
  if (e.status === 'THAY_THE') return { error: 'Dự toán đã được thay thế bằng phiên bản mới' }
  const opportunityId = str(fd, 'opportunityId')
  const contractId = str(fd, 'contractId')
  if (opportunityId) await visibleOpportunity(user, opportunityId)
  if (contractId) await visibleContract(user, contractId)
  if (e.quoteId && opportunityId !== e.opportunityId) return { error: 'Dự toán đã lập báo giá, không đổi cơ hội' }
  if (e.contractId && contractId !== e.contractId) {
    const pushed = await prisma.projectBudget.findFirst({ where: { contractId: e.contractId, estimateId: id }, select: { id: true } })
    if (pushed) return { error: 'Dự toán đã đổ vào dự toán công trình của hợp đồng, không đổi hợp đồng' }
  }
  await prisma.$transaction(async (tx) => {
    await tx.estimate.update({ where: { id }, data: { opportunityId, contractId } })
    await audit(tx, { userId: user.id, action: 'GAN_LIEN_KET', entity: 'Estimate', entityId: id })
  })
  return done(id, 'Đã lưu liên kết')
}

// ---------------------------------------------------------------------------------------------------------------------
// Hạng mục, mẫu cấu kiện, giá bán và tổng mức đầu tư (mẫu giao diện Ken duyệt 20/12/2026)

export async function addItem(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  const { e, error } = await editable(user, id)
  if (!e) return { error }
  const name = str(fd, 'name')
  if (!name) return { error: 'Nhập tên hạng mục' }
  await prisma.$transaction(async (tx) => {
    const last = await tx.estimateItem.aggregate({ where: { estimateId: id }, _max: { sortOrder: true } })
    await tx.estimateItem.create({ data: { estimateId: id, name, note: str(fd, 'note'), sortOrder: (last._max.sortOrder ?? 0) + 1 } })
    await audit(tx, { userId: user.id, action: 'THEM_HANG_MUC', entity: 'Estimate', entityId: id, detail: name })
  })
  return done(id, `Đã thêm hạng mục ${name}`)
}

async function editableItem(user: SessionUser, itemId: string) {
  const item = await prisma.estimateItem.findUnique({ where: { id: itemId } })
  if (!item) return { error: 'Hạng mục không tồn tại' }
  const { error } = await editable(user, item.estimateId)
  if (error) return { error }
  return { item }
}

export async function updateItem(itemId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  const { item, error } = await editableItem(user, itemId)
  if (!item) return { error }
  const name = str(fd, 'name')
  if (!name) return { error: 'Nhập tên hạng mục' }
  const sortOrder = num(fd, 'sortOrder')
  await prisma.$transaction(async (tx) => {
    await tx.estimateItem.update({ where: { id: itemId }, data: { name, note: str(fd, 'note'), ...(sortOrder !== null && sortOrder > 0 ? { sortOrder: Math.round(sortOrder) } : {}) } })
    await audit(tx, { userId: user.id, action: 'SUA_HANG_MUC', entity: 'Estimate', entityId: item.estimateId, detail: name })
  })
  return done(item.estimateId, 'Đã lưu hạng mục')
}

/** Xóa hạng mục: các dòng của hạng mục chuyển về phần chung, không xóa dòng */
export async function deleteItem(itemId: string): Promise<ActionState> {
  const user = await requireUser()
  const { item, error } = await editableItem(user, itemId)
  if (!item) return { error }
  await prisma.$transaction(async (tx) => {
    await tx.estimateItem.delete({ where: { id: itemId } })
    await audit(tx, { userId: user.id, action: 'XOA_HANG_MUC', entity: 'Estimate', entityId: item.estimateId, detail: item.name })
  })
  return done(item.estimateId, `Đã xóa hạng mục ${item.name}; các dòng chuyển về phần chung`)
}

const unitKey = (u: string) => u.replace(/\s+/g, '').toLowerCase()

/**
 * Sinh các dòng công tác theo mẫu cấu kiện cây xanh. Mã định mức phải có trong danh mục đã duyệt, cùng đơn vị với mẫu;
 * dòng cây, cọc lấy từ báo giá nhà cung cấp đã duyệt. Thiếu một mã thì không thêm dòng nào.
 */
export async function applyTemplate(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  const { e, error } = await editable(user, id)
  if (!e) return { error }
  const t = findTemplate(str(fd, 'template'))
  if (!t) return { error: 'Chọn mẫu cấu kiện' }
  const n = num(fd, 'n')
  if (n === null || n <= 0 || n > 1_000_000) return { error: `${t.inputLabel} phải lớn hơn 0` }
  const target = await readItemId(id, fd)
  if (target.error) return { error: target.error }

  const codes = [...new Set(t.rows.flatMap((r) => (r.type === 'NORM' ? [r.code] : [])))]
  const norms = await prisma.norm.findMany({
    where: { code: { in: codes }, status: 'DA_DUYET' },
    orderBy: [{ normSet: { code: 'asc' } }],
    include: { normSet: { select: { code: true } }, components: { orderBy: { sortOrder: 'asc' }, include: { resource: true } } },
  })
  const byCode = new Map<string, (typeof norms)[number]>()
  for (const nm of norms) if (!byCode.has(nm.code)) byCode.set(nm.code, nm)
  const errors: string[] = []
  const missing = codes.filter((c) => !byCode.has(c))
  if (missing.length) errors.push(`Chưa có mã định mức đã duyệt: ${missing.join(', ')}. Nhập và duyệt tại Định mức, bảng giá`)
  for (const r of t.rows) {
    if (r.type !== 'NORM') continue
    const nm = byCode.get(r.code)
    if (nm && unitKey(nm.unit) !== unitKey(r.unit)) errors.push(`${r.code}: đơn vị định mức ${nm.unit}, mẫu tính theo ${r.unit}`)
  }
  const quotePick = async (field: string, label: string, unit: string, required: boolean) => {
    const pid = str(fd, field)
    if (!pid) {
      if (required) errors.push(`Chọn ${label.toLowerCase()}`)
      return null
    }
    const item = await prisma.priceItem.findUnique({ where: { id: pid }, include: { resource: true, priceTable: true } })
    if (!item || item.priceTable.kind !== 'BAO_GIA') {
      errors.push(`${label}: hạng mục báo giá không hợp lệ`)
      return null
    }
    if (item.priceTable.status !== 'DA_DUYET') errors.push(`${label}: báo giá chưa được Giám đốc duyệt`)
    if (unitKey(item.resource.unit) !== unitKey(unit)) errors.push(`${label}: đơn vị báo giá ${item.resource.unit}, mẫu tính theo ${unit}`)
    return item
  }
  const plantRow = t.rows.find((r) => r.type === 'PLANT')
  const stakeRow = t.rows.find((r) => r.type === 'STAKE')
  const plant = plantRow ? await quotePick('plantId', 'Cây trồng', plantRow.unit, true) : null
  const stake = stakeRow ? await quotePick('stakeId', 'Cọc chống', stakeRow.unit, false) : null
  if (errors.length) return { error: summarizeErrors(errors) }

  const prices = await priceLookup(prisma, e)
  type NewRow = {
    kind: 'DINH_MUC' | 'BAO_GIA'
    normId: string | null
    priceTableId: string | null
    code: string
    name: string
    unit: string
    quantity: number
    note: string
    section: string
    comps: ReturnType<typeof snapshotComponents>
    calc: ReturnType<typeof computeLine>
    source: string | null
  }
  const rows = expandTemplate(t, n).flatMap(({ row, quantity, note }): NewRow[] => {
    if (quantity <= 0) return []
    if (row.type === 'NORM') {
      const nm = byCode.get(row.code)!
      const comps = snapshotComponents(normComponents(nm), prices)
      const calc = computeLine(comps, quantity, { vl: 1, nc: 1, m: 1 })
      return [{ kind: 'DINH_MUC' as const, normId: nm.id, priceTableId: null, code: nm.code, name: nm.name, unit: nm.unit, quantity, note, section: row.section, comps, calc, source: null }]
    }
    const item = row.type === 'PLANT' ? plant : stake
    if (!item) return []
    const comps = [{ code: item.resource.code, name: item.resource.name, unit: item.resource.unit, kind: 'VL' as const, qty: 1, price: item.price }]
    const calc = computeLine(comps, quantity, { vl: 1, nc: 1, m: 1 })
    return [{ kind: 'BAO_GIA' as const, normId: null, priceTableId: item.priceTableId, code: 'BG', name: item.resource.name, unit: item.resource.unit, quantity, note, section: row.section, comps, calc, source: quoteSource(item.priceTable) }]
  })
  const noPrice = [...new Set(rows.flatMap((r) => r.calc.missing))]
  await prisma.$transaction(async (tx) => {
    const last = await tx.estimateLine.aggregate({ where: { estimateId: id }, _max: { sortOrder: true } })
    let order = last._max.sortOrder ?? 0
    for (const r of rows) {
      await tx.estimateLine.create({
        data: {
          estimateId: id,
          sortOrder: ++order,
          itemId: target.itemId,
          section: r.section,
          kind: r.kind,
          normId: r.normId,
          priceTableId: r.priceTableId,
          code: r.code,
          name: r.name,
          unit: r.unit,
          quantity: r.quantity,
          quantityNote: r.note,
          components: r.comps,
          source: r.source,
          unitVl: r.calc.unitVl,
          unitNc: r.calc.unitNc,
          unitM: r.calc.unitM,
          amountVl: r.calc.amountVl,
          amountNc: r.calc.amountNc,
          amountM: r.calc.amountM,
        },
      })
    }
    await audit(tx, { userId: user.id, action: 'THEM_MAU_CAU_KIEN', entity: 'Estimate', entityId: id, detail: `${t.name}: ${n} ${t.inputUnit}, ${rows.length} dòng` })
  })
  return done(id, `Đã thêm ${rows.length} dòng theo mẫu ${t.name}.${noPrice.length ? ` Chưa có giá: ${noPrice.join(', ')}.` : ''}`)
}

/** Thông số giá bán, lãi lỗ: không làm đổi chi phí dự toán nên sửa được ở mọi trạng thái */
export async function savePricingOptions(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  const e = await visibleEstimate(user, id)
  if (!can.estimate(user) || !can.editEstimate(user, e)) return { error: 'Bạn không có quyền sửa dự toán này' }
  if (e.archivedAt) return { error: 'Dự toán đã lưu trữ. Mở lại trước khi thao tác.' }
  const segmentId = str(fd, 'segmentId')
  if (segmentId && !(await prisma.segment.findUnique({ where: { id: segmentId }, select: { id: true } }))) return { error: 'Mảng kinh doanh không hợp lệ' }
  const level = str(fd, 'priceLevel') ?? 'MID'
  if (!(QUICK_LEVELS as readonly string[]).includes(level)) return { error: 'Mức giá không hợp lệ' }
  await prisma.$transaction(async (tx) => {
    await tx.estimate.update({ where: { id }, data: { segmentId, priceLevel: level, hasBroker: bool(fd, 'hasBroker'), isRenewal: bool(fd, 'isRenewal'), warranty: bool(fd, 'warranty') } })
    await audit(tx, { userId: user.id, action: 'SUA_THONG_SO_GIA', entity: 'Estimate', entityId: id, detail: `${segmentId ?? 'mặc định'} ${level}` })
  })
  return done(id, 'Đã lưu thông số giá bán')
}

/**
 * Báo giá gửi khách (Ken yêu cầu 21/12/2026): mức giá, cách trình bày, nội dung đầu thư, ghi chú. Không làm đổi dự toán
 * nên sửa được cả khi dự toán đã duyệt. Tổng giá nhập tay lưu theo phạm vi (cả công trình hoặc từng hạng mục).
 */
export async function saveQuoteDoc(id: string, scopeKey: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  const e = await visibleEstimate(user, id)
  if (!can.estimate(user) || !can.editEstimate(user, e)) return { error: 'Bạn không có quyền sửa dự toán này' }
  if (e.archivedAt) return { error: 'Dự toán đã lưu trữ. Mở lại trước khi thao tác.' }
  if (scopeKey !== 'ALL' && !(await prisma.estimateItem.findFirst({ where: { id: scopeKey, estimateId: id }, select: { id: true } }))) return { error: 'Hạng mục không thuộc dự toán này' }
  const basis = str(fd, 'basis') ?? 'RECOMMENDED'
  const mode = str(fd, 'mode') ?? 'LINE'
  const step = Number(str(fd, 'step') ?? '100')
  if (!(QUOTE_BASES as readonly string[]).includes(basis)) return { error: 'Mức giá không hợp lệ' }
  if (!(QUOTE_MODES as readonly string[]).includes(mode)) return { error: 'Cách trình bày không hợp lệ' }
  if (!(QUOTE_STEPS as readonly number[]).includes(step)) return { error: 'Bước làm tròn đơn giá không hợp lệ' }
  const manualRaw = decimalField(fd, 'manualAmount')
  if (manualRaw === 'invalid' || (typeof manualRaw === 'number' && manualRaw <= 0)) return { error: 'Tổng giá nhập tay không hợp lệ' }
  if (basis === 'MANUAL' && manualRaw === null) return { error: 'Nhập tổng giá chưa VAT cho phạm vi này' }
  const old = await prisma.estimate.findUniqueOrThrow({ where: { id }, select: { quoteDoc: true } })
  const prev = parseQuoteDoc(old.quoteDoc)
  const manual = { ...prev.manual }
  if (manualRaw === null) delete manual[scopeKey]
  else manual[scopeKey] = roundVnd(manualRaw)
  const doc = {
    basis: basis as QuoteBasis,
    manual,
    mode: mode as QuoteMode,
    step: step as QuoteStep,
    roundTotal: bool(fd, 'roundTotal'),
    subtitle: str(fd, 'subtitle'),
    recipient: str(fd, 'recipient'),
    project: str(fd, 'project'),
    location: str(fd, 'location'),
    number: str(fd, 'number'),
    intro: str(fd, 'intro'),
    notes: str(fd, 'notes'),
    contactName: str(fd, 'contactName'),
    contactPhone: str(fd, 'contactPhone'),
  }
  await prisma.$transaction(async (tx) => {
    await tx.estimate.update({ where: { id }, data: { quoteDoc: doc } })
    await audit(tx, { userId: user.id, action: 'SUA_BAO_GIA_GUI_KHACH', entity: 'Estimate', entityId: id, detail: `${basis}${manualRaw !== null ? ` ${roundVnd(manualRaw)}` : ''} ${mode} ${step}` })
  })
  return done(id, 'Đã lưu thông số báo giá')
}

/** Tổng mức đầu tư tham khảo: các khoản ngoài chi phí xây dựng nhập tay, ghi căn cứ */
export async function saveInvestorCosts(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  const e = await visibleEstimate(user, id)
  if (!can.estimate(user) || !can.editEstimate(user, e)) return { error: 'Bạn không có quyền sửa dự toán này' }
  if (e.archivedAt) return { error: 'Dự toán đã lưu trữ. Mở lại trước khi thao tác.' }
  const data: Record<string, { amount: number | null; note: string | null }> = {}
  for (const k of INVESTOR_COST_KEYS) {
    const v = decimalField(fd, `${k}Amount`)
    if (v === 'invalid' || (typeof v === 'number' && v < 0)) return { error: `${INVESTOR_COST_LABEL[k]}: số tiền không hợp lệ` }
    const note = str(fd, `${k}Note`)
    if (v !== null && v > 0 && !note) return { error: `${INVESTOR_COST_LABEL[k]}: ghi căn cứ (văn bản, báo giá, tỷ lệ)` }
    data[k] = { amount: v === null ? null : roundVnd(v), note }
  }
  await prisma.$transaction(async (tx) => {
    await tx.estimate.update({ where: { id }, data: { investorCosts: data } })
    await audit(tx, { userId: user.id, action: 'SUA_TMDT', entity: 'Estimate', entityId: id })
  })
  return done(id, 'Đã lưu tổng mức đầu tư')
}

/** Xóa dự toán nháp (kể cả bị trả lại) chưa lập báo giá, chưa đổ vào dự toán công trình. Dự toán đã duyệt không xóa, chỉ lưu trữ */
export async function deleteEstimate(id: string, _prev?: ActionState, fd?: FormData): Promise<ActionState> {
  const user = await requireUser()
  const e = await visibleEstimate(user, id)
  if (!can.estimate(user) || !can.editEstimate(user, e)) return { error: 'Bạn không có quyền xóa dự toán này' }
  if (e.status !== 'NHAP') return { error: 'Chỉ xóa được dự toán nháp. Dự toán đã trình hoặc đã duyệt thì lưu trữ.' }
  if (e.quoteId) return { error: 'Dự toán đã lập báo giá, không xóa được' }
  const budgets = await prisma.projectBudget.count({ where: { estimateId: id } })
  if (budgets) return { error: 'Dự toán đã đổ vào dự toán công trình, không xóa được' }
  await prisma.$transaction(async (tx) => {
    await tx.estimate.delete({ where: { id } })
    await audit(tx, { userId: user.id, action: 'XOA', entity: 'Estimate', entityId: id, detail: `${e.number} lần ${e.version}: ${e.title}` })
  })
  revalidatePath('/du-toan')
  // Xóa từ danh sách thì ở lại danh sách; xóa trong trang dự toán thì về phiên bản trước (nếu có)
  redirect(fd?.get('ve') !== 'danh-sach' && e.previousId ? `/du-toan/${e.previousId}` : '/du-toan')
}

/** Lưu trữ dự toán đã hoàn thành (đã duyệt hoặc đã thay thế): ẩn khỏi danh sách đang dùng, chỉ xem */
export async function archiveEstimate(id: string): Promise<ActionState> {
  const user = await requireUser()
  const e = await visibleEstimate(user, id)
  if (!can.estimate(user) || !can.editEstimate(user, e)) return { error: 'Bạn không có quyền lưu trữ dự toán này' }
  if (e.status !== 'DA_DUYET' && e.status !== 'THAY_THE') return { error: 'Chỉ lưu trữ dự toán đã duyệt hoặc đã thay thế. Dự toán nháp không dùng nữa thì xóa.' }
  if (e.archivedAt) return { error: 'Dự toán đã lưu trữ' }
  await prisma.$transaction(async (tx) => {
    await tx.estimate.update({ where: { id }, data: { archivedAt: new Date(), archivedById: user.id } })
    await audit(tx, { userId: user.id, action: 'LUU_TRU', entity: 'Estimate', entityId: id })
  })
  return done(id, 'Đã lưu trữ dự toán')
}

/** Mở lại dự toán đã lưu trữ: Giám đốc hoặc người đã lưu trữ */
export async function unarchiveEstimate(id: string): Promise<ActionState> {
  const user = await requireUser()
  const e = await visibleEstimate(user, id)
  if (!e.archivedAt) return { error: 'Dự toán chưa lưu trữ' }
  if (!can.approveEstimate(user) && e.archivedById !== user.id) return { error: 'Chỉ Giám đốc hoặc người đã lưu trữ được mở lại' }
  await prisma.$transaction(async (tx) => {
    await tx.estimate.update({ where: { id }, data: { archivedAt: null, archivedById: null } })
    await audit(tx, { userId: user.id, action: 'MO_LAI', entity: 'Estimate', entityId: id })
  })
  return done(id, 'Đã mở lại dự toán')
}
