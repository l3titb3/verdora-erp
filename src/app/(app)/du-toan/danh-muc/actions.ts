'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import type { PriceTableKind, ResourceKind, VerifyLevel } from '@prisma/client'
import { prisma } from '@/lib/db'
import { requireUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { audit } from '@/lib/audit'
import { bool, num, str, type ActionState } from '@/lib/action'
import { parseDateOnly } from '@/lib/rules/dates'
import { roundVnd } from '@/lib/rules/money'
import { parseComponentLines, parseDecimal } from '@/lib/rules/estimate'
import { planCatalogSeed, seedPriceRows } from '@/lib/rules/catalog-seed'
import { SEED_NORMS, SEED_PLANT_QUOTE, SEED_PRICES, SEED_RESOURCES, SEED_SOURCE } from '@/lib/catalog/doc-da-trang-1111'

const NO_RIGHT = 'Chỉ Giám đốc, PGĐ Kỹ thuật - Thi công nhập định mức, bảng giá'
const KINDS: ResourceKind[] = ['VL', 'NC', 'MAY']
const TABLE_KINDS: PriceTableKind[] = ['NHAN_CONG', 'CA_MAY', 'VAT_LIEU', 'BAO_GIA']
const TABLE_RESOURCE_KIND: Record<PriceTableKind, ResourceKind> = { NHAN_CONG: 'NC', CA_MAY: 'MAY', VAT_LIEU: 'VL', BAO_GIA: 'VL' }

function splitRow(line: string): string[] {
  return line.split(/\t|\|/).map((p) => p.trim())
}

function refresh(path?: string) {
  revalidatePath('/du-toan/danh-muc')
  if (path) revalidatePath(path)
}

/** Văn bản căn cứ: thêm hoặc sửa */
export async function saveLegalBasis(id: string | null, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageNorms(user)) return { error: NO_RIGHT }
  const code = str(fd, 'code')
  const title = str(fd, 'title')
  const verify = str(fd, 'verify') as VerifyLevel | null
  if (!code || !title) return { error: 'Nhập số hiệu và trích yếu văn bản' }
  if (!verify || !['A', 'B', 'C'].includes(verify)) return { error: 'Chọn mức xác minh' }
  const data = {
    code,
    title,
    issuer: str(fd, 'issuer'),
    issuedDate: parseDateOnly(str(fd, 'issuedDate')),
    effectiveDate: parseDateOnly(str(fd, 'effectiveDate')),
    expiredDate: parseDateOnly(str(fd, 'expiredDate')),
    url: str(fd, 'url'),
    verify,
    note: str(fd, 'note'),
  }
  const dup = await prisma.legalBasis.findFirst({ where: { code, ...(id ? { id: { not: id } } : {}) } })
  if (dup) return { error: 'Số hiệu văn bản đã có' }
  await prisma.$transaction(async (tx) => {
    const lb = id ? await tx.legalBasis.update({ where: { id }, data }) : await tx.legalBasis.create({ data })
    await audit(tx, { userId: user.id, action: id ? 'SUA' : 'TAO', entity: 'LegalBasis', entityId: lb.id, detail: code })
  })
  refresh()
  return { ok: id ? 'Đã lưu văn bản' : 'Đã thêm văn bản' }
}

/** Tài nguyên dán từ bảng: mỗi dòng "mã | tên | đơn vị | loại (VL, NC, MAY)"; mã đã có thì cập nhật tên, đơn vị */
export async function saveResources(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageNorms(user)) return { error: NO_RIGHT }
  const text = str(fd, 'rows') ?? ''
  const rows: Array<{ code: string; name: string; unit: string; kind: ResourceKind }> = []
  const errors: string[] = []
  text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .forEach((line, i) => {
      const [code, name, unit, kindRaw] = splitRow(line)
      const kind = (kindRaw ?? '').toUpperCase() as ResourceKind
      if (!code || !name || !unit || !KINDS.includes(kind)) errors.push(`Dòng ${i + 1}: cần "mã | tên | đơn vị | VL/NC/MAY"`)
      else rows.push({ code, name, unit, kind })
    })
  if (errors.length) return { error: errors.slice(0, 3).join('; ') }
  if (!rows.length) return { error: 'Chưa có dòng nào' }
  const existing = await prisma.costResource.findMany({ where: { code: { in: rows.map((r) => r.code) } } })
  const conflict = existing.find((e) => rows.some((r) => r.code === e.code && r.kind !== e.kind))
  if (conflict) return { error: `Mã ${conflict.code} đã có với loại ${conflict.kind}` }
  // Đổi đơn vị của tài nguyên đã nằm trong định mức đã duyệt làm sai nghĩa hao phí: phải lập mã tài nguyên mới
  const unitChanged = existing.filter((e) => rows.some((r) => r.code === e.code && r.unit !== e.unit)).map((e) => e.id)
  if (unitChanged.length) {
    const locked = await prisma.normComponent.findFirst({ where: { resourceId: { in: unitChanged }, norm: { status: 'DA_DUYET' } }, select: { resource: { select: { code: true } } } })
    if (locked) return { error: `Tài nguyên ${locked.resource.code} đã dùng trong định mức đã duyệt, không đổi được đơn vị` }
  }
  await prisma.$transaction(async (tx) => {
    for (const r of rows) await tx.costResource.upsert({ where: { code: r.code }, create: r, update: { name: r.name, unit: r.unit } })
    await audit(tx, { userId: user.id, action: 'NHAP_TAI_NGUYEN', entity: 'CostResource', entityId: '-', detail: `${rows.length} dòng` })
  })
  refresh()
  return { ok: `Đã lưu ${rows.length} tài nguyên` }
}

async function readNormComponents(text: string) {
  const parsed = parseComponentLines(text)
  if (parsed.errors.length) return { error: parsed.errors.slice(0, 3).join('; ') }
  if (!parsed.rows.length) return { error: 'Nhập hao phí: mỗi dòng "mã tài nguyên | hao phí"' }
  const codes = [...new Set(parsed.rows.map((r) => r.code))]
  if (codes.length !== parsed.rows.length) return { error: 'Một mã tài nguyên xuất hiện hai lần' }
  const resources = await prisma.costResource.findMany({ where: { code: { in: codes } } })
  const missing = codes.filter((c) => !resources.some((r) => r.code === c))
  if (missing.length) return { error: `Chưa có tài nguyên: ${missing.join(', ')}. Thêm ở thẻ Tài nguyên trước.` }
  return { components: parsed.rows.map((r, i) => ({ resourceId: resources.find((x) => x.code === r.code)!.id, quantity: r.qty, sortOrder: i })) }
}

/** Mã định mức: nhập nguyên văn hao phí theo phụ lục gốc; Giám đốc duyệt sau khi đối chiếu */
export async function createNorm(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageNorms(user)) return { error: NO_RIGHT }
  const normSetId = str(fd, 'normSetId')
  const code = str(fd, 'code')
  const name = str(fd, 'name')
  const unit = str(fd, 'unit')
  if (!normSetId || !code || !name || !unit) return { error: 'Nhập đủ bộ định mức, mã hiệu, tên công tác, đơn vị' }
  if (!(await prisma.normSet.findUnique({ where: { id: normSetId }, select: { id: true } }))) return { error: 'Bộ định mức không tồn tại' }
  if (await prisma.norm.findUnique({ where: { normSetId_code: { normSetId, code } } })) return { error: `Mã ${code} đã có trong bộ định mức này` }
  const c = await readNormComponents(str(fd, 'components') ?? '')
  if (!c.components) return { error: c.error }
  const norm = await prisma.$transaction(async (tx) => {
    const n = await tx.norm.create({ data: { normSetId, code, name, unit, note: str(fd, 'note'), enteredById: user.id, components: { create: c.components } } })
    await audit(tx, { userId: user.id, action: 'TAO', entity: 'Norm', entityId: n.id, detail: code })
    return n
  })
  refresh()
  redirect(`/du-toan/danh-muc/dinh-muc/${norm.id}`)
}

export async function updateNorm(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageNorms(user)) return { error: NO_RIGHT }
  const norm = await prisma.norm.findUnique({ where: { id } })
  if (!norm) return { error: 'Mã định mức không tồn tại' }
  if (norm.status === 'DA_DUYET') return { error: 'Định mức đã duyệt bị khóa' }
  const name = str(fd, 'name')
  const unit = str(fd, 'unit')
  if (!name || !unit) return { error: 'Nhập tên công tác, đơn vị' }
  const c = await readNormComponents(str(fd, 'components') ?? '')
  if (!c.components) return { error: c.error }
  await prisma.$transaction(async (tx) => {
    await tx.normComponent.deleteMany({ where: { normId: id } })
    await tx.norm.update({ where: { id }, data: { name, unit, note: str(fd, 'note'), enteredById: user.id, components: { create: c.components } } })
    await audit(tx, { userId: user.id, action: 'SUA', entity: 'Norm', entityId: id, detail: norm.code })
  })
  refresh(`/du-toan/danh-muc/dinh-muc/${id}`)
  return { ok: 'Đã lưu định mức' }
}

export async function approveNorm(id: string): Promise<ActionState> {
  const user = await requireUser()
  if (!can.approveEstimate(user)) return { error: 'Chỉ Giám đốc duyệt định mức' }
  const norm = await prisma.norm.findUnique({ where: { id }, include: { _count: { select: { components: true } } } })
  if (!norm) return { error: 'Mã định mức không tồn tại' }
  if (norm.status === 'DA_DUYET') return { error: 'Định mức đã duyệt' }
  if (!norm._count.components) return { error: 'Định mức chưa có hao phí' }
  await prisma.$transaction(async (tx) => {
    await tx.norm.update({ where: { id }, data: { status: 'DA_DUYET', approvedById: user.id, approvedAt: new Date() } })
    await audit(tx, { userId: user.id, action: 'DUYET', entity: 'Norm', entityId: id, detail: norm.enteredById === user.id ? `${norm.code}: tự nhập, tự duyệt` : norm.code })
  })
  refresh(`/du-toan/danh-muc/dinh-muc/${id}`)
  return { ok: norm.enteredById === user.id ? 'Đã duyệt (người nhập đồng thời là người duyệt, đã ghi lịch sử)' : 'Đã duyệt định mức' }
}

export async function deleteNorm(id: string): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageNorms(user)) return { error: NO_RIGHT }
  const norm = await prisma.norm.findUnique({ where: { id }, include: { _count: { select: { lines: true } } } })
  if (!norm) return { error: 'Mã định mức không tồn tại' }
  if (norm.status === 'DA_DUYET') return { error: 'Định mức đã duyệt không xóa được' }
  if (norm._count.lines) return { error: 'Định mức đã dùng trong dự toán' }
  await prisma.$transaction(async (tx) => {
    await tx.norm.delete({ where: { id } })
    await audit(tx, { userId: user.id, action: 'XOA', entity: 'Norm', entityId: id, detail: norm.code })
  })
  refresh()
  redirect('/du-toan/danh-muc?tab=dinh-muc')
}

export async function createPriceTable(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageNorms(user)) return { error: NO_RIGHT }
  const name = str(fd, 'name')
  const kind = str(fd, 'kind') as PriceTableKind | null
  const effectiveDate = parseDateOnly(str(fd, 'effectiveDate'))
  if (!name) return { error: 'Nhập tên bảng giá' }
  if (!kind || !TABLE_KINDS.includes(kind)) return { error: 'Chọn loại bảng giá' }
  if (!effectiveDate) return { error: 'Chọn ngày áp dụng (ngày công bố hoặc ngày báo giá)' }
  const supplier = str(fd, 'supplier')
  if (kind === 'BAO_GIA' && !supplier) return { error: 'Báo giá nhà cung cấp cần tên nhà cung cấp' }
  const legalBasisId = str(fd, 'legalBasisId')
  if (kind !== 'BAO_GIA' && !legalBasisId && !bool(fd, 'isTest')) return { error: 'Bảng giá nhân công, ca máy, vật liệu cần văn bản công bố làm căn cứ' }
  const t = await prisma.$transaction(async (tx) => {
    const t = await tx.priceTable.create({
      data: {
        name,
        kind,
        region: str(fd, 'region'),
        legalBasisId,
        supplier,
        quoteRef: str(fd, 'quoteRef'),
        quoteDate: parseDateOnly(str(fd, 'quoteDate')),
        effectiveDate,
        validUntil: parseDateOnly(str(fd, 'validUntil')),
        includes: str(fd, 'includes'),
        isTest: bool(fd, 'isTest'),
        note: str(fd, 'note'),
        createdById: user.id,
      },
    })
    await audit(tx, { userId: user.id, action: 'TAO', entity: 'PriceTable', entityId: t.id, detail: name })
    return t
  })
  refresh()
  redirect(`/du-toan/danh-muc/bang-gia/${t.id}`)
}

/**
 * Dán giá: bảng nhân công, ca máy, vật liệu mỗi dòng "mã | giá" (mã đã có ở danh mục tài nguyên).
 * Báo giá nhà cung cấp mỗi dòng "mã | tên | đơn vị | giá"; mã chưa có thì thêm vào tài nguyên loại vật liệu.
 */
export async function savePriceItems(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageNorms(user)) return { error: NO_RIGHT }
  const t = await prisma.priceTable.findUnique({ where: { id } })
  if (!t) return { error: 'Bảng giá không tồn tại' }
  if (t.status === 'DA_DUYET') return { error: 'Bảng giá đã duyệt bị khóa; lập bảng mới' }
  const resourceKind = TABLE_RESOURCE_KIND[t.kind]
  const rows: Array<{ code: string; name?: string; unit?: string; price: number }> = []
  const errors: string[] = []
  ;(str(fd, 'rows') ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .forEach((line, i) => {
      const parts = splitRow(line).filter((p) => p !== '')
      const price = parseDecimal(parts[parts.length - 1] ?? '')
      if (t.kind === 'BAO_GIA' ? parts.length < 4 : parts.length < 2) errors.push(`Dòng ${i + 1}: cần ${t.kind === 'BAO_GIA' ? '"mã | tên | đơn vị | giá"' : '"mã | giá"'}`)
      else if (price === null || price < 0) errors.push(`Dòng ${i + 1}: giá không hợp lệ`)
      else rows.push(t.kind === 'BAO_GIA' ? { code: parts[0], name: parts[1], unit: parts[2], price: roundVnd(price) } : { code: parts[0], price: roundVnd(price) })
    })
  if (errors.length) return { error: errors.slice(0, 3).join('; ') }
  if (!rows.length) return { error: 'Chưa có dòng nào' }
  const resources = await prisma.costResource.findMany({ where: { code: { in: rows.map((r) => r.code) } } })
  for (const r of rows) {
    const res = resources.find((x) => x.code === r.code)
    if (!res && t.kind !== 'BAO_GIA') return { error: `Chưa có tài nguyên ${r.code}` }
    if (res && res.kind !== resourceKind) return { error: `Tài nguyên ${r.code} là loại ${res.kind}, không thuộc bảng giá này` }
  }
  await prisma.$transaction(async (tx) => {
    for (const r of rows) {
      const res = r.name && r.unit ? await tx.costResource.upsert({ where: { code: r.code }, create: { code: r.code, name: r.name, unit: r.unit, kind: 'VL' }, update: {} }) : resources.find((x) => x.code === r.code)!
      await tx.priceItem.upsert({ where: { priceTableId_resourceId: { priceTableId: id, resourceId: res.id } }, create: { priceTableId: id, resourceId: res.id, price: r.price }, update: { price: r.price } })
    }
    await audit(tx, { userId: user.id, action: 'NHAP_GIA', entity: 'PriceTable', entityId: id, detail: `${rows.length} dòng` })
  })
  refresh(`/du-toan/danh-muc/bang-gia/${id}`)
  return { ok: `Đã lưu ${rows.length} dòng giá` }
}

export async function deletePriceItem(itemId: string): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageNorms(user)) return { error: NO_RIGHT }
  const item = await prisma.priceItem.findUnique({ where: { id: itemId }, include: { priceTable: true, resource: { select: { code: true } } } })
  if (!item) return { error: 'Dòng giá không tồn tại' }
  if (item.priceTable.status === 'DA_DUYET') return { error: 'Bảng giá đã duyệt bị khóa' }
  await prisma.$transaction(async (tx) => {
    await tx.priceItem.delete({ where: { id: itemId } })
    await audit(tx, { userId: user.id, action: 'XOA_GIA', entity: 'PriceTable', entityId: item.priceTableId, detail: item.resource.code })
  })
  refresh(`/du-toan/danh-muc/bang-gia/${item.priceTableId}`)
  return { ok: 'Đã xóa dòng giá' }
}

export async function approvePriceTable(id: string): Promise<ActionState> {
  const user = await requireUser()
  if (!can.approveEstimate(user)) return { error: 'Chỉ Giám đốc duyệt bảng giá' }
  const t = await prisma.priceTable.findUnique({ where: { id }, include: { _count: { select: { items: true } } } })
  if (!t) return { error: 'Bảng giá không tồn tại' }
  if (t.status === 'DA_DUYET') return { error: 'Bảng giá đã duyệt' }
  if (!t._count.items) return { error: 'Bảng giá chưa có dòng giá' }
  await prisma.$transaction(async (tx) => {
    await tx.priceTable.update({ where: { id }, data: { status: 'DA_DUYET', approvedById: user.id, approvedAt: new Date() } })
    await audit(tx, { userId: user.id, action: 'DUYET', entity: 'PriceTable', entityId: id, detail: t.createdById === user.id ? `${t.name}: tự lập, tự duyệt` : t.name })
  })
  refresh(`/du-toan/danh-muc/bang-gia/${id}`)
  return { ok: 'Đã duyệt bảng giá' }
}

/** Sửa tỷ lệ chi phí khi Bộ Xây dựng sửa đổi Phụ lục III; ghi lịch sử */
export async function updateCostRate(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageNorms(user)) return { error: NO_RIGHT }
  const rate = num(fd, 'rate')
  if (rate === null || rate < 0 || rate > 100) return { error: 'Tỷ lệ từ 0 đến 100%' }
  const r = await prisma.costRate.findUnique({ where: { id } })
  if (!r) return { error: 'Dòng tỷ lệ không tồn tại' }
  await prisma.$transaction(async (tx) => {
    await tx.costRate.update({ where: { id }, data: { rate } })
    await audit(tx, { userId: user.id, action: 'SUA_TY_LE', entity: 'CostRate', entityId: id, detail: `${r.kind} ${r.category} ${r.upToBillion ?? 'trên'}: ${r.rate} -> ${rate}` })
  })
  refresh()
  return { ok: 'Đã lưu' }
}

/** Văn bản căn cứ của bảng giá nạp sẵn: hồ sơ tư vấn, mức xác minh C (dự toán dùng sẽ có cảnh báo) */
const SEED_BASIS = {
  code: 'HSDT-DDT-11.11',
  title: 'Hồ sơ dự toán KCN Dốc Đá Trắng của đơn vị tư vấn (file "11.11 Copy of Tien luong cay xanh.xls")',
  issuer: 'Đơn vị tư vấn lập dự toán',
  note: 'Giá nhân công, ca máy, vật liệu (đến hiện trường) và hao phí đơn vị tư vấn đã dùng. Chưa đối chiếu công bố giá của Sở Xây dựng và phụ lục gốc TT 38/2026/TT-BXD.',
}
const SEED_TABLE_NAMES = {
  NHAN_CONG: 'Giá nhân công theo hồ sơ dự toán KCN Dốc Đá Trắng (file 11.11)',
  CA_MAY: 'Giá ca máy theo hồ sơ dự toán KCN Dốc Đá Trắng (file 11.11)',
  VAT_LIEU: 'Giá vật liệu đến hiện trường KCN Dốc Đá Trắng (file 11.11)',
  BAO_GIA: 'Báo giá cây xanh Khát Vọng Trẻ Ninh Sơn (file 11.11)',
} as const

/**
 * Nạp sẵn danh mục từ file 11.11 (Ken yêu cầu 21/12/2026): 49 tài nguyên, 18 mã định mức kèm hao phí, 3 bảng giá
 * nhân công, ca máy, vật liệu và báo giá cây xanh 16 dòng. Tất cả ở trạng thái nháp; Giám đốc đối chiếu rồi duyệt.
 * Chạy lại được: phần đã có thì bỏ qua, không ghi đè.
 */
export async function loadSeedCatalog(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageNorms(user)) return { error: NO_RIGHT }
  const effectiveDate = parseDateOnly(str(fd, 'effectiveDate'))
  if (!effectiveDate) return { error: 'Chọn ngày áp dụng của giá trong file 11.11' }
  const [resources, norms, sets, tables] = await Promise.all([
    prisma.costResource.findMany({ where: { code: { in: SEED_RESOURCES.map((r) => r.code).concat(SEED_PLANT_QUOTE.items.map((i) => i[0])) } }, select: { id: true, code: true, kind: true, unit: true } }),
    prisma.norm.findMany({ where: { code: { in: SEED_NORMS.map((n) => n.code) } }, select: { code: true, normSet: { select: { code: true } } } }),
    prisma.normSet.findMany({ select: { id: true, code: true } }),
    prisma.priceTable.findMany({ where: { name: { in: Object.values(SEED_TABLE_NAMES) } }, select: { name: true } }),
  ])
  const plantResources = SEED_PLANT_QUOTE.items.map(([code, name, unit]) => ({ code, name, unit, kind: 'VL' as const }))
  const plan = planCatalogSeed(
    { resources: [...SEED_RESOURCES, ...plantResources], norms: SEED_NORMS },
    { resources, norms: norms.map((n) => ({ setCode: n.normSet.code, code: n.code })), setCodes: sets.map((s) => s.code) },
  )
  if (plan.errors.length) return { error: plan.errors.slice(0, 3).join('; ') }
  const doneTables = new Set(tables.map((t) => t.name))
  const counts = { resources: plan.newResources.length, norms: plan.newNorms.length, tables: 0 }
  await prisma.$transaction(async (tx) => {
    const basis = await tx.legalBasis.upsert({ where: { code: SEED_BASIS.code }, create: { ...SEED_BASIS, verify: 'C' }, update: {} })
    if (plan.newResources.length) await tx.costResource.createMany({ data: plan.newResources })
    const ids = new Map((await tx.costResource.findMany({ where: { code: { in: [...SEED_RESOURCES, ...plantResources].map((r) => r.code) } }, select: { id: true, code: true } })).map((r) => [r.code, r.id]))
    const setId = new Map(sets.map((s) => [s.code, s.id]))
    for (const n of plan.newNorms) {
      await tx.norm.create({
        data: {
          normSetId: setId.get(n.setCode)!,
          code: n.code,
          name: n.name,
          unit: n.unit,
          note: `Nạp sẵn từ ${SEED_SOURCE}, ${n.source}. Hao phí theo hồ sơ tư vấn, chưa đối chiếu phụ lục gốc TT 38/2026/TT-BXD.`,
          enteredById: user.id,
          components: { create: n.components.map(([code, quantity], i) => ({ resourceId: ids.get(code)!, quantity, sortOrder: i })) },
        },
      })
    }
    const tableSpecs: Array<{ kind: PriceTableKind; rows: { code: string; price: number }[] }> = [
      { kind: 'NHAN_CONG', rows: seedPriceRows(SEED_PRICES.NC) },
      { kind: 'CA_MAY', rows: seedPriceRows(SEED_PRICES.MAY) },
      { kind: 'VAT_LIEU', rows: seedPriceRows(SEED_PRICES.VL) },
      { kind: 'BAO_GIA', rows: seedPriceRows(SEED_PLANT_QUOTE.items.map((i) => [i[0], i[3]])) },
    ]
    for (const t of tableSpecs) {
      const name = SEED_TABLE_NAMES[t.kind]
      if (doneTables.has(name)) continue
      const quote = t.kind === 'BAO_GIA'
      await tx.priceTable.create({
        data: {
          name,
          kind: t.kind,
          legalBasisId: quote ? null : basis.id,
          supplier: quote ? SEED_PLANT_QUOTE.supplier : null,
          quoteRef: quote ? 'Theo file 11.11, sheet Công trình' : null,
          includes: quote ? SEED_PLANT_QUOTE.includes : null,
          effectiveDate,
          note: quote ? `Nạp sẵn từ ${SEED_SOURCE}; tên cây giữ nguyên văn file` : `Nạp sẵn từ ${SEED_SOURCE}${t.kind === 'VAT_LIEU' ? '; giá đã gồm cước đến hiện trường Dốc Đá Trắng, công trình khác cần lập bảng mới' : ''}`,
          createdById: user.id,
          items: { create: t.rows.map((r) => ({ resourceId: ids.get(r.code)!, price: r.price })) },
        },
      })
      counts.tables++
    }
    await audit(tx, { userId: user.id, action: 'NAP_DANH_MUC_MAU', entity: 'Norm', entityId: '-', detail: `${SEED_SOURCE}: ${counts.resources} tài nguyên, ${counts.norms} định mức, ${counts.tables} bảng giá` })
  })
  refresh()
  if (!counts.resources && !counts.norms && !counts.tables) return { ok: 'Danh mục đã nạp từ trước, không có gì mới' }
  return { ok: `Đã nạp ${counts.resources} tài nguyên, ${counts.norms} mã định mức, ${counts.tables} bảng giá (nháp). Giám đốc đối chiếu rồi duyệt.` }
}

/** Duyệt một lần mọi định mức nháp đã có hao phí (Giám đốc), ghi lịch sử từng mã */
export async function approveDraftNorms(): Promise<ActionState> {
  const user = await requireUser()
  if (!can.approveEstimate(user)) return { error: 'Chỉ Giám đốc duyệt định mức' }
  const drafts = await prisma.norm.findMany({ where: { status: 'NHAP', components: { some: {} } }, select: { id: true, code: true, enteredById: true } })
  if (!drafts.length) return { error: 'Không có định mức nháp nào có hao phí' }
  await prisma.$transaction(async (tx) => {
    await tx.norm.updateMany({ where: { id: { in: drafts.map((d) => d.id) } }, data: { status: 'DA_DUYET', approvedById: user.id, approvedAt: new Date() } })
    for (const d of drafts) await audit(tx, { userId: user.id, action: 'DUYET', entity: 'Norm', entityId: d.id, detail: d.enteredById === user.id ? `${d.code}: tự nhập, tự duyệt (duyệt hàng loạt)` : `${d.code} (duyệt hàng loạt)` })
  })
  refresh()
  return { ok: `Đã duyệt ${drafts.length} mã định mức` }
}

/** Duyệt một lần mọi bảng giá nháp đã có dòng giá (Giám đốc), ghi lịch sử từng bảng */
export async function approveDraftPriceTables(): Promise<ActionState> {
  const user = await requireUser()
  if (!can.approveEstimate(user)) return { error: 'Chỉ Giám đốc duyệt bảng giá' }
  const drafts = await prisma.priceTable.findMany({ where: { status: 'NHAP', items: { some: {} } }, select: { id: true, name: true, createdById: true } })
  if (!drafts.length) return { error: 'Không có bảng giá nháp nào có dòng giá' }
  await prisma.$transaction(async (tx) => {
    await tx.priceTable.updateMany({ where: { id: { in: drafts.map((d) => d.id) } }, data: { status: 'DA_DUYET', approvedById: user.id, approvedAt: new Date() } })
    for (const d of drafts) await audit(tx, { userId: user.id, action: 'DUYET', entity: 'PriceTable', entityId: d.id, detail: d.createdById === user.id ? `${d.name}: tự lập, tự duyệt (duyệt hàng loạt)` : `${d.name} (duyệt hàng loạt)` })
  })
  refresh()
  return { ok: `Đã duyệt ${drafts.length} bảng giá` }
}
