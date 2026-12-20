'use server'

import { revalidatePath } from 'next/cache'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { requireUser, type SessionUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { audit } from '@/lib/audit'
import { str, type ActionState } from '@/lib/action'
import { visibleEstimate } from '@/lib/queries/access'
import { computeLine } from '@/lib/rules/estimate'
import { displayBlock, selectedCount, type CadArea } from '@/lib/rules/cad-analysis'
import { CAD_DECISIONS, cadPushPlan, suggestPriceItem } from '@/lib/rules/cad-push'
import { anthropicKeyStatus, getAnthropicKey, saveAnthropicKey } from '@/lib/cad/ai-key'
import { CAD_AI_MAX_SYMBOLS, CadAiError, classifyWithClaude } from '@/lib/cad/ai-classify'
import { priceTablePlantNames } from '@/lib/cad/save'

function refresh(): void {
  revalidatePath('/du-toan/[id]', 'layout')
}

/** Bản vẽ thuộc dự toán nháp mà người dùng được sửa */
async function editableDrawing(user: SessionUser, drawingId: string) {
  const d = await prisma.cadDrawing.findUnique({ where: { id: drawingId }, select: { id: true, estimateId: true, fileName: true, areas: true } })
  if (!d) return { error: 'Bản vẽ không tồn tại' }
  const e = await visibleEstimate(user, d.estimateId)
  if (!can.estimate(user) || !can.editEstimate(user, e)) return { error: 'Bạn không có quyền sửa dự toán này' }
  if (e.status !== 'NHAP' || e.archivedAt) return { error: 'Chỉ sửa được dự toán nháp. Dự toán đã duyệt thì tạo phiên bản mới.' }
  return { d, e }
}

const areasOf = (v: Prisma.JsonValue) => v as unknown as CadArea[]
const counts = (v: Prisma.JsonValue) => v as unknown as Record<string, number>

export async function saveCadAreas(drawingId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  const { d, error } = await editableDrawing(user, drawingId)
  if (!d) return { error }
  const picked = new Set(fd.getAll('area').map(String))
  const areas = areasOf(d.areas).map((a) => ({ ...a, selected: picked.has(a.key) }))
  if (!areas.some((a) => a.selected)) return { error: 'Chọn ít nhất một khu vực (bản vẽ) để đếm' }
  await prisma.$transaction(async (tx) => {
    await tx.cadDrawing.update({ where: { id: d.id }, data: { areas: areas as unknown as Prisma.InputJsonValue } })
    await audit(tx, { userId: user.id, action: 'CHON_KHU_VUC_BAN_VE', entity: 'Estimate', entityId: d.estimateId, detail: `${d.fileName}: ${areas.filter((a) => a.selected).map((a) => a.key).join(', ')}` })
  })
  refresh()
  return { ok: 'Đã lưu khu vực đếm' }
}

/** Lưu xác nhận từng ký hiệu: loại (cây / không phải cây / bỏ qua), tên cây, hạng mục báo giá */
export async function saveCadSymbols(drawingId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  const { d, error } = await editableDrawing(user, drawingId)
  if (!d) return { error }
  const symbols = await prisma.cadSymbol.findMany({ where: { drawingId }, select: { id: true, decision: true, plantName: true, priceItemId: true, pushedLineId: true } })
  const priceIds = [...new Set(symbols.map((s) => str(fd, `price_${s.id}`)).filter((x): x is string => !!x))]
  const valid = new Set(
    (await prisma.priceItem.findMany({ where: { id: { in: priceIds }, priceTable: { kind: 'BAO_GIA', status: 'DA_DUYET' } }, select: { id: true } })).map((p) => p.id),
  )
  const updates: Prisma.PrismaPromise<unknown>[] = []
  let changed = 0
  for (const s of symbols) {
    if (!fd.has(`decision_${s.id}`)) continue
    const raw = str(fd, `decision_${s.id}`)
    const decision = raw && (CAD_DECISIONS as readonly string[]).includes(raw) ? raw : null
    const plantName = decision === 'CAY' ? str(fd, `name_${s.id}`)?.slice(0, 200) ?? null : null
    const price = decision === 'CAY' ? str(fd, `price_${s.id}`) : null
    if (decision === 'CAY' && !plantName) return { error: 'Ký hiệu xác nhận là cây phải có tên cây' }
    if (price && !valid.has(price)) return { error: 'Hạng mục báo giá không hợp lệ hoặc chưa được Giám đốc duyệt' }
    if (decision === s.decision && plantName === s.plantName && price === s.priceItemId) continue
    if (s.pushedLineId) return { error: 'Ký hiệu đã đưa vào dự toán không sửa được. Xóa dòng tương ứng ở Dự toán hạng mục rồi sửa lại.' }
    changed++
    updates.push(prisma.cadSymbol.update({ where: { id: s.id }, data: { decision, plantName, priceItemId: price, confirmedAt: decision ? new Date() : null } }))
  }
  if (!changed) return { ok: 'Không có thay đổi' }
  await prisma.$transaction([
    ...updates,
    prisma.auditLog.create({ data: { userId: user.id, action: 'XAC_NHAN_KY_HIEU', entity: 'Estimate', entityId: d.estimateId, detail: `${d.fileName}: ${changed} ký hiệu` } }),
  ])
  refresh()
  return { ok: `Đã lưu ${changed} ký hiệu` }
}

/** Tạo dòng báo giá trong dự toán từ số lượng đếm được ở các khu vực đã chọn */
export async function pushCadToEstimate(drawingId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  const { d, error } = await editableDrawing(user, drawingId)
  if (!d) return { error }
  const itemId = str(fd, 'itemId')
  if (itemId) {
    const item = await prisma.estimateItem.findUnique({ where: { id: itemId }, select: { estimateId: true } })
    if (!item || item.estimateId !== d.estimateId) return { error: 'Hạng mục không thuộc dự toán này' }
  }
  const areas = areasOf(d.areas)
  const selected = new Set(areas.filter((a) => a.selected).map((a) => a.key))
  const symbols = await prisma.cadSymbol.findMany({ where: { drawingId }, orderBy: { sortOrder: 'asc' }, include: { pushedLine: { select: { id: true } } } })
  const plan = cadPushPlan(
    symbols.map((s) => ({
      id: s.id,
      label: s.parent ? `${s.parent} > ${displayBlock(s.block)}` : displayBlock(s.block),
      decision: s.decision,
      plantName: s.plantName,
      priceItemId: s.priceItemId,
      areaCounts: counts(s.areaCounts),
      pushed: !!s.pushedLine,
    })),
    selected,
  )
  if (plan.undecided.length) {
    return { error: `Còn ${plan.undecided.length} ký hiệu chưa xác nhận trong khu vực đã chọn (${plan.undecided.slice(0, 5).map((s) => s.label).join(', ')}${plan.undecided.length > 5 ? '...' : ''}). Xác nhận hết rồi mới đưa vào dự toán.` }
  }
  if (plan.missingPrice.length) {
    return { error: `Còn ${plan.missingPrice.length} ký hiệu là cây nhưng chưa chọn hạng mục báo giá (${plan.missingPrice.slice(0, 5).map((s) => s.label).join(', ')}).` }
  }
  if (!plan.lines.length) return { error: plan.alreadyPushed.length ? 'Các ký hiệu đã được đưa vào dự toán trước đó' : 'Không có ký hiệu cây nào trong khu vực đã chọn' }
  const prices = await prisma.priceItem.findMany({ where: { id: { in: plan.lines.map((l) => l.priceItemId) } }, include: { resource: true, priceTable: true } })
  const byId = new Map(prices.map((p) => [p.id, p]))
  for (const l of plan.lines) {
    const p = byId.get(l.priceItemId)
    if (!p || p.priceTable.kind !== 'BAO_GIA' || p.priceTable.status !== 'DA_DUYET') return { error: 'Có hạng mục báo giá không còn hiệu lực. Chọn lại giá cho ký hiệu.' }
  }
  const areaNames = areas.filter((a) => a.selected).map((a) => a.title).join('; ')
  await prisma.$transaction(async (tx) => {
    const last = await tx.estimateLine.aggregate({ where: { estimateId: d.estimateId }, _max: { sortOrder: true } })
    let order = last._max.sortOrder ?? 0
    for (const l of plan.lines) {
      const p = byId.get(l.priceItemId)!
      const t = p.priceTable
      const comps = [{ code: p.resource.code, name: p.resource.name, unit: p.resource.unit, kind: 'VL' as const, qty: 1, price: p.price }]
      const calc = computeLine(comps, l.quantity, { vl: 1, nc: 1, m: 1 })
      const source = [t.supplier, t.quoteRef ? `số ${t.quoteRef}` : null, t.quoteDate ? `ngày ${t.quoteDate.toISOString().slice(0, 10).split('-').reverse().join('/')}` : null, t.includes ? `giá gồm ${t.includes}` : null]
        .filter(Boolean)
        .join(', ')
      const line = await tx.estimateLine.create({
        data: {
          estimateId: d.estimateId,
          sortOrder: ++order,
          itemId,
          section: str(fd, 'section'),
          kind: 'BAO_GIA',
          priceTableId: t.id,
          code: 'BG',
          name: p.resource.name,
          unit: p.resource.unit,
          quantity: l.quantity,
          quantityNote: `Đếm từ bản vẽ ${d.fileName} (${areaNames}): ${l.labels.join('; ')}`.slice(0, 1000),
          components: comps,
          source: source || t.name,
          unitVl: calc.unitVl,
          unitNc: 0,
          unitM: 0,
          amountVl: calc.amountVl,
          amountNc: 0,
          amountM: 0,
        },
      })
      await tx.cadSymbol.updateMany({ where: { id: { in: l.symbolIds } }, data: { pushedLineId: line.id } })
    }
    await audit(tx, { userId: user.id, action: 'DUA_BAN_VE_VAO_DU_TOAN', entity: 'Estimate', entityId: d.estimateId, detail: `${d.fileName}: ${plan.lines.length} dòng` })
  })
  refresh()
  return { ok: `Đã thêm ${plan.lines.length} dòng vào dự toán${plan.alreadyPushed.length ? `; ${plan.alreadyPushed.length} ký hiệu đã đưa vào trước đó nên bỏ qua` : ''}` }
}

export async function deleteCadDrawing(drawingId: string, _prev: ActionState, _fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  const { d, error } = await editableDrawing(user, drawingId)
  if (!d) return { error }
  // Dòng dự toán đã tạo vẫn giữ nguyên (chỉ mất liên kết tới bản vẽ)
  await prisma.$transaction(async (tx) => {
    await tx.cadDrawing.delete({ where: { id: d.id } })
    await audit(tx, { userId: user.id, action: 'XOA_BAN_VE', entity: 'Estimate', entityId: d.estimateId, detail: d.fileName })
  })
  refresh()
  return { ok: `Đã xóa kết quả đọc ${d.fileName}` }
}

/** Gợi ý hạng mục báo giá cho các ký hiệu đã có tên cây mà chưa chọn giá */
export async function suggestCadPrices(drawingId: string, _prev: ActionState, _fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  const { d, error } = await editableDrawing(user, drawingId)
  if (!d) return { error }
  const items = (
    await prisma.priceItem.findMany({ where: { priceTable: { kind: 'BAO_GIA', status: 'DA_DUYET' } }, select: { id: true, resource: { select: { name: true } } } })
  ).map((i) => ({ id: i.id, name: i.resource.name }))
  const symbols = await prisma.cadSymbol.findMany({ where: { drawingId, decision: 'CAY', priceItemId: null, pushedLineId: null } })
  let n = 0
  for (const s of symbols) {
    const id = suggestPriceItem(s.plantName, items)
    if (id) {
      await prisma.cadSymbol.update({ where: { id: s.id }, data: { priceItemId: id } })
      n++
    }
  }
  refresh()
  return n ? { ok: `Đã gợi ý giá cho ${n} ký hiệu. Soát lại trước khi đưa vào dự toán.` } : { error: 'Không tìm được hạng mục báo giá trùng tên duy nhất. Chọn giá thủ công.' }
}

/** Phần AI tùy chọn: nhờ Claude phân loại ký hiệu chưa nhận ra; kết quả luôn ở trạng thái cần xác nhận */
export async function classifyCadWithAi(drawingId: string, _prev: ActionState, _fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  const { d, error } = await editableDrawing(user, drawingId)
  if (!d) return { error }
  const key = await getAnthropicKey()
  if (!key) return { error: 'Chưa có khóa API Anthropic. Giám đốc nhập khóa ở cuối trang này để dùng AI.' }
  const selected = new Set(areasOf(d.areas).filter((a) => a.selected).map((a) => a.key))
  const all = await prisma.cadSymbol.findMany({ where: { drawingId }, orderBy: { sortOrder: 'asc' } })
  const todo = all
    .filter((s) => !s.decision && !s.pushedLineId && s.confidence !== 'CHAC' && selectedCount(counts(s.areaCounts), selected) > 0)
    .slice(0, CAD_AI_MAX_SYMBOLS)
  if (!todo.length) return { ok: 'Không còn ký hiệu chưa xác nhận trong khu vực đã chọn' }
  const legend = [...new Set(all.map((s) => (s.evidence as { legend?: string } | null)?.legend).filter((x): x is string => !!x))]
  try {
    const { results, model } = await classifyWithClaude(key.key, {
      symbols: todo.map((s) => ({
        key: s.key,
        block: s.block,
        parent: s.parent,
        layers: s.layers as string[],
        count: selectedCount(counts(s.areaCounts), selected),
        nearTexts: ((s.evidence as { nearTexts?: string[] } | null)?.nearTexts ?? []).slice(0, 5),
        current: s.suggestedName,
      })),
      legend,
      priceNames: await priceTablePlantNames(),
    })
    const byKey = new Map(todo.map((s) => [s.key, s]))
    await prisma.$transaction([
      ...results.flatMap((r) => {
        const s = byKey.get(r.key)
        if (!s) return []
        const confidence = r.kind === 'KHONG_PHAI_CAY' ? 'KHONG_PHAI_CAY' : r.kind === 'CAY' ? 'CAN_XAC_NHAN' : 'CHUA_NHAN_RA'
        return [
          prisma.cadSymbol.update({
            where: { id: s.id },
            data: { source: r.kind === 'CHUA_RO' ? s.source : 'AI', confidence, suggestedName: r.kind === 'CAY' ? r.name : r.kind === 'CHUA_RO' ? s.suggestedName : null, note: `AI: ${r.reason}`.slice(0, 500) },
          }),
        ]
      }),
      prisma.cadDrawing.update({ where: { id: d.id }, data: { aiAt: new Date(), aiModel: model } }),
      prisma.auditLog.create({ data: { userId: user.id, action: 'AI_PHAN_LOAI_KY_HIEU', entity: 'Estimate', entityId: d.estimateId, detail: `${d.fileName}: ${results.length} ký hiệu, ${model}` } }),
    ])
    refresh()
    return { ok: `AI đã gợi ý ${results.length} ký hiệu. Kết quả ở trạng thái "Cần xác nhận": soát và chọn lại từng dòng.` }
  } catch (e) {
    if (e instanceof CadAiError) return { error: e.message }
    console.error('AI phân loại ký hiệu lỗi', e)
    return { error: 'Gọi dịch vụ AI không thành công. Thử lại sau.' }
  }
}

/** Giám đốc nhập hoặc xóa khóa API Anthropic (không lưu trong cơ sở dữ liệu, không hiển thị lại) */
export async function saveCadAiKey(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.approveEstimate(user)) return { error: 'Chỉ Giám đốc nhập khóa API' }
  if (str(fd, 'clear') === '1') {
    const status = await anthropicKeyStatus()
    if (status.from === 'ENV') return { error: 'Khóa đang đặt trong biến môi trường ANTHROPIC_API_KEY của máy chủ; xóa ở đó.' }
    await saveAnthropicKey(null)
    await prisma.auditLog.create({ data: { userId: user.id, action: 'XOA_KHOA_AI', entity: 'CompanySetting', entityId: 'cad-ai' } })
    revalidatePath('/du-toan/[id]/doc-ban-ve', 'page')
    return { ok: 'Đã xóa khóa API' }
  }
  const key = str(fd, 'apiKey')
  if (!key || !/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(key)) return { error: 'Khóa API Anthropic có dạng sk-ant-...; kiểm tra lại' }
  await saveAnthropicKey(key)
  await prisma.auditLog.create({ data: { userId: user.id, action: 'LUU_KHOA_AI', entity: 'CompanySetting', entityId: 'cad-ai', detail: `...${key.slice(-4)}` } })
  revalidatePath('/du-toan/[id]/doc-ban-ve', 'page')
  return { ok: 'Đã lưu khóa API' }
}
