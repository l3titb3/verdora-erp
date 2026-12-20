'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/db'
import { requireUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { audit } from '@/lib/audit'
import { num, str, type ActionState } from '@/lib/action'
import { visibleContract } from '@/lib/queries/access'
import { getCompany } from '@/lib/settings'
import { formatVnd } from '@/lib/rules/money'
import { instantToDateOnly, parseDateOnly, todayVN } from '@/lib/rules/dates'
import { PROJECT_STEPS, belowSurvivalStandard, survivalRate } from '@/lib/rules/project'
import { parseDecimal, roundQuantity } from '@/lib/rules/estimate'
import { COST_CATEGORIES, costNeedsApproval, costNeedsChairReport } from '@/lib/rules/settlement'

/** Công trình theo QT-KT-01: hợp đồng có mã công trình, đã ký */
async function loadProject(id: string) {
  const user = await requireUser()
  const contract = await visibleContract(user, id)
  if (!contract.projectCode) return { error: 'Hợp đồng chưa có mã công trình (QT-KT-01 áp dụng cho công trình, dịch vụ có mã công trình)' as const }
  if (!['DA_KY', 'HOAN_THANH', 'THANH_LY'].includes(contract.status)) return { error: 'Hợp đồng chưa ký' as const }
  if (!can.updateProject(user, contract)) return { error: 'Bạn không có quyền cập nhật công trình này' as const }
  return { user, contract }
}

function done(id: string, ok: string): ActionState {
  revalidatePath(`/hop-dong/${id}`)
  revalidatePath('/cong-trinh')
  return { ok }
}

/** Lập kế hoạch (ngày dự kiến) hoặc ghi nhận hoàn thành một bước QT-KT-01 */
export async function saveStep(contractId: string, step: number, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const loaded = await loadProject(contractId)
  if ('error' in loaded) return { error: loaded.error }
  const { user } = loaded
  if (!PROJECT_STEPS.some((s) => s.step === step)) return { error: 'Bước không hợp lệ' }
  const plannedRaw = str(fd, 'plannedDate')
  const doneRaw = str(fd, 'doneDate')
  const plannedDate = parseDateOnly(plannedRaw)
  const doneDate = parseDateOnly(doneRaw)
  if (plannedRaw && !plannedDate) return { error: 'Ngày dự kiến không hợp lệ' }
  if (doneRaw && !doneDate) return { error: 'Ngày hoàn thành không hợp lệ' }
  if (doneDate && doneDate > todayVN()) return { error: 'Ngày hoàn thành không được sau hôm nay' }
  const data = { plannedDate, doneDate, doneById: doneDate ? user.id : null, docRef: str(fd, 'docRef'), note: str(fd, 'note') }
  await prisma.$transaction(async (tx) => {
    await tx.projectStep.upsert({ where: { contractId_step: { contractId, step } }, create: { contractId, step, ...data }, update: data })
    await audit(tx, { userId: user.id, action: doneDate ? 'BUOC_XONG' : 'BUOC_KE_HOACH', entity: 'Contract', entityId: contractId, detail: `QT-KT-01 bước ${step}` })
  })
  return done(contractId, doneDate ? `Đã ghi nhận hoàn thành bước ${step}` : `Đã lưu kế hoạch bước ${step}`)
}

/** Báo cáo tiến độ, nhật ký công trình (QT-KT-01 bước 5) */
export async function addProgressReport(contractId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const loaded = await loadProject(contractId)
  if ('error' in loaded) return { error: loaded.error }
  const { user } = loaded
  const date = parseDateOnly(str(fd, 'date'))
  const percent = num(fd, 'percent')
  const content = str(fd, 'content')
  if (!date) return { error: 'Chọn ngày báo cáo' }
  if (date > todayVN()) return { error: 'Ngày báo cáo không được sau hôm nay' }
  if (percent === null || percent < 0 || percent > 100) return { error: 'Phần trăm hoàn thành từ 0 đến 100' }
  if (!content) return { error: 'Nhập nội dung công việc trong ngày' }
  await prisma.$transaction(async (tx) => {
    await tx.progressReport.create({ data: { contractId, date, percent, content, photosLink: str(fd, 'photosLink'), createdById: user.id } })
    await audit(tx, { userId: user.id, action: 'BAO_CAO_TIEN_DO', entity: 'Contract', entityId: contractId, detail: `${percent}%` })
  })
  return done(contractId, 'Đã lưu báo cáo tiến độ')
}

/** Kiểm tra bảo hành định kỳ (QT-KT-01 bước 9: 15 ngày/lần), ghi tỷ lệ cây sống (QT-KT-01 bước 9; BM-KD-07) */
export async function addWarrantyCheck(contractId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const loaded = await loadProject(contractId)
  if ('error' in loaded) return { error: loaded.error }
  const { user, contract } = loaded
  if (!contract.completedAt) return { error: 'Chưa ghi nhận nghiệm thu hoàn thành: chưa bắt đầu tính bảo hành' }
  const checkDate = parseDateOnly(str(fd, 'checkDate'))
  const checkedQty = num(fd, 'checkedQty')
  const abnormalQty = num(fd, 'abnormalQty') ?? 0
  if (!checkDate) return { error: 'Chọn ngày kiểm tra' }
  if (checkDate > todayVN()) return { error: 'Ngày kiểm tra không được sau hôm nay' }
  if (checkDate < instantToDateOnly(contract.completedAt)) return { error: 'Ngày kiểm tra trước ngày nghiệm thu hoàn thành' }
  if (checkedQty === null || !Number.isInteger(checkedQty) || checkedQty <= 0) return { error: 'Nhập số lượng cây kiểm tra (số nguyên lớn hơn 0)' }
  if (!Number.isInteger(abnormalQty) || abnormalQty < 0 || abnormalQty > checkedQty) return { error: 'Số cây bất thường không hợp lệ' }
  const rate = survivalRate(checkedQty, abnormalQty)
  const replaceBy = parseDateOnly(str(fd, 'replaceBy'))
  await prisma.$transaction(async (tx) => {
    await tx.warrantyCheck.create({ data: { contractId, checkDate, checkedQty, abnormalQty, survivalRate: rate, replaceBy, note: str(fd, 'note'), createdById: user.id } })
    await audit(tx, { userId: user.id, action: 'KIEM_TRA_BAO_HANH', entity: 'Contract', entityId: contractId, detail: `Tỷ lệ sống ${rate}%` })
  })
  const company = await getCompany()
  return done(contractId, belowSurvivalStandard(rate, company) ? `Đã lưu. Tỷ lệ cây sống ${rate}% dưới mức ${company.minSurvivalRate}%: thay cây trong thời hạn cam kết.` : `Đã lưu. Tỷ lệ cây sống ${rate}%.`)
}

// ---------------------------------------------------------------------------------------------
// Dự toán - quyết toán (Quy chế 05.1 Điều 4.3; QT-KT-01 bước 8, mục 4; Quy chế tài chính 01.3 Điều 8)

function money(fd: FormData, key: string): number | null {
  const v = num(fd, key)
  return v === null ? null : Math.round(v)
}

/** Lập hoặc điều chỉnh dự toán; điều chỉnh dự toán đã duyệt thì phải trình duyệt lại */
export async function saveBudget(contractId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const loaded = await loadProject(contractId)
  if ('error' in loaded) return { error: loaded.error }
  const { user } = loaded
  const existing = await prisma.projectBudget.findUnique({ where: { contractId } })
  if (existing?.settledAt) return { error: 'Công trình đã chốt quyết toán' }
  const values = { materials: money(fd, 'materials') ?? 0, labor: money(fd, 'labor') ?? 0, machinery: money(fd, 'machinery') ?? 0, other: money(fd, 'other') ?? 0 }
  if (Object.values(values).some((v) => v < 0)) return { error: 'Chi phí dự toán không được âm' }
  const data = { ...values, warrantyReserve: fd.get('warrantyReserve') === 'on', note: str(fd, 'note'), status: 'NHAP', approvedById: null, approvedAt: null }
  await prisma.$transaction(async (tx) => {
    await tx.projectBudget.upsert({ where: { contractId }, create: { contractId, createdById: user.id, ...data }, update: data })
    await audit(tx, { userId: user.id, action: existing ? 'DIEU_CHINH_DU_TOAN' : 'LAP_DU_TOAN', entity: 'Contract', entityId: contractId })
  })
  return done(contractId, existing?.status === 'DA_DUYET' ? 'Đã điều chỉnh dự toán. Trình Giám đốc duyệt lại.' : 'Đã lưu dự toán. Trình Giám đốc duyệt.')
}

/** Giám đốc duyệt dự toán và lợi nhuận đóng góp kế hoạch (05.1 Điều 4.3) */
export async function approveBudget(contractId: string): Promise<ActionState> {
  const user = await requireUser()
  await visibleContract(user, contractId)
  if (!can.approveBudget(user)) return { error: 'Chỉ Giám đốc duyệt dự toán' }
  const b = await prisma.projectBudget.findUnique({ where: { contractId } })
  if (!b) return { error: 'Chưa lập dự toán' }
  if (b.status === 'DA_DUYET') return { error: 'Dự toán đã được duyệt' }
  await prisma.$transaction(async (tx) => {
    await tx.projectBudget.update({ where: { contractId }, data: { status: 'DA_DUYET', approvedById: user.id, approvedAt: new Date() } })
    await audit(tx, { userId: user.id, action: 'DUYET_DU_TOAN', entity: 'Contract', entityId: contractId })
  })
  return done(contractId, 'Đã duyệt dự toán')
}

/** Ghi chi phí thực tế. Mua ngoài dự toán quá ngưỡng/lần (QT-KT-01 mục 4: 2.000.000 đồng) chờ Giám đốc duyệt */
export async function addProjectCost(contractId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const loaded = await loadProject(contractId)
  if ('error' in loaded) return { error: loaded.error }
  const { user } = loaded
  const budget = await prisma.projectBudget.findUnique({ where: { contractId } })
  if (budget?.settledAt) return { error: 'Công trình đã chốt quyết toán' }
  const date = parseDateOnly(str(fd, 'date'))
  const category = str(fd, 'category')
  const description = str(fd, 'description')
  const amount = money(fd, 'amount')
  if (!date) return { error: 'Chọn ngày chi' }
  if (date > todayVN()) return { error: 'Ngày chi không được sau hôm nay' }
  if (!category || !(COST_CATEGORIES as readonly string[]).includes(category)) return { error: 'Chọn khoản mục chi phí' }
  if (!description) return { error: 'Nhập nội dung chi' }
  if (amount === null || amount <= 0) return { error: 'Nhập số tiền chi (chưa VAT)' }
  // Gắn dòng công tác của dự toán định mức đã đổ vào công trình (không bắt buộc), kèm khối lượng thực tế
  const estimateLineId = str(fd, 'estimateLineId')
  const quantityRaw = str(fd, 'quantity')
  const quantity = quantityRaw ? parseDecimal(quantityRaw) : null
  if (estimateLineId) {
    const line = budget?.estimateId ? await prisma.estimateLine.findFirst({ where: { id: estimateLineId, estimateId: budget.estimateId }, select: { id: true } }) : null
    if (!line) return { error: 'Dòng công tác không thuộc dự toán của công trình' }
  }
  if (quantityRaw && (quantity === null || quantity <= 0)) return { error: 'Khối lượng thực tế phải lớn hơn 0' }
  if (quantity !== null && !estimateLineId) return { error: 'Ghi khối lượng thực tế thì chọn dòng công tác' }
  // Chưa có dự toán được duyệt thì mọi khoản chi đều là chi ngoài dự toán
  const inBudget = budget?.status === 'DA_DUYET' && fd.get('inBudget') === 'on'
  const company = await getCompany()
  const pending = costNeedsApproval({ inBudget, amount }, company) && !can.approveBudget(user)
  await prisma.$transaction(async (tx) => {
    await tx.projectCost.create({
      data: {
        contractId, date, category, description, amount, inBudget, docRef: str(fd, 'docRef'),
        estimateLineId, quantity: quantity === null ? null : roundQuantity(quantity),
        status: pending ? 'CHO_DUYET' : 'DA_DUYET',
        createdById: user.id,
        approvedById: pending ? null : user.id,
        approvedAt: pending ? null : new Date(),
      },
    })
    await audit(tx, { userId: user.id, action: 'GHI_CHI_PHI', entity: 'Contract', entityId: contractId, detail: `${description}: ${amount}` })
  })
  if (pending) return done(contractId, `Đã ghi khoản chi ngoài dự toán trên ${formatVnd(company.offBudgetApprovalLimit)} đồng. Chờ Giám đốc duyệt.`)
  return done(contractId, costNeedsChairReport({ inBudget, amount }, company) ? `Đã ghi. Chi ngoài dự toán từ ${formatVnd(company.offBudgetChairReport)} đồng: lập tờ trình, báo cáo Chủ tịch HĐTV.` : 'Đã ghi chi phí')
}

/** Giám đốc duyệt hoặc không duyệt khoản chi ngoài dự toán */
export async function decideProjectCost(costId: string, approve: boolean): Promise<ActionState> {
  const user = await requireUser()
  if (!can.approveBudget(user)) return { error: 'Chỉ Giám đốc duyệt khoản chi ngoài dự toán' }
  const cost = await prisma.projectCost.findUnique({ where: { id: costId } })
  if (!cost) return { error: 'Không tìm thấy khoản chi' }
  await visibleContract(user, cost.contractId)
  if (cost.status !== 'CHO_DUYET') return { error: 'Khoản chi không ở trạng thái chờ duyệt' }
  await prisma.$transaction(async (tx) => {
    await tx.projectCost.update({ where: { id: costId }, data: { status: approve ? 'DA_DUYET' : 'TU_CHOI', approvedById: user.id, approvedAt: new Date() } })
    await audit(tx, { userId: user.id, action: approve ? 'DUYET_CHI' : 'KHONG_DUYET_CHI', entity: 'Contract', entityId: cost.contractId, detail: cost.description })
  })
  return done(cost.contractId, approve ? 'Đã duyệt khoản chi' : 'Đã không duyệt khoản chi')
}

/** Chốt Bảng quyết toán công trình sau nghiệm thu (05.1 Điều 4.3; QT-KT-01 bước 8) */
export async function settleProject(contractId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  const contract = await visibleContract(user, contractId)
  if (!can.approveBudget(user)) return { error: 'Chỉ Giám đốc chốt quyết toán' }
  if (!contract.completedAt) return { error: 'Chưa ghi nhận nghiệm thu hoàn thành' }
  const budget = await prisma.projectBudget.findUnique({ where: { contractId } })
  if (!budget || budget.status !== 'DA_DUYET') return { error: 'Chưa có dự toán được duyệt' }
  if (budget.settledAt) return { error: 'Đã chốt quyết toán' }
  if (await prisma.projectCost.count({ where: { contractId, status: 'CHO_DUYET' } })) return { error: 'Còn khoản chi chờ duyệt. Xử lý trước khi chốt quyết toán.' }
  const settledRevenue = money(fd, 'settledRevenue')
  if (settledRevenue === null || settledRevenue <= 0) return { error: 'Nhập doanh thu thuần đã nghiệm thu (chưa VAT)' }
  const company = await getCompany()
  await prisma.$transaction(async (tx) => {
    await tx.projectBudget.update({
      where: { contractId },
      data: {
        settledRevenue,
        settlementNote: str(fd, 'settlementNote'),
        settledById: user.id,
        settledAt: new Date(),
        // Ghi lại tỷ lệ đang áp dụng để kết quả đã chốt không đổi khi sửa Thiết lập
        settledOverheadRate: company.overheadRate,
        settledWarrantyPct: company.warrantyReservePct,
      },
    })
    await audit(tx, { userId: user.id, action: 'CHOT_QUYET_TOAN', entity: 'Contract', entityId: contractId, detail: String(settledRevenue) })
  })
  return done(contractId, 'Đã chốt quyết toán công trình')
}
