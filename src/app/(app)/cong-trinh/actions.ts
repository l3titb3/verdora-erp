'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/db'
import { requireUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { audit } from '@/lib/audit'
import { num, str, type ActionState } from '@/lib/action'
import { visibleContract } from '@/lib/queries/access'
import { instantToDateOnly, parseDateOnly, todayVN } from '@/lib/rules/dates'
import { PROJECT_STEPS, belowSurvivalStandard, survivalRate } from '@/lib/rules/project'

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

/** Kiểm tra bảo hành định kỳ 15 ngày/lần, ghi tỷ lệ cây sống (QT-KT-01 bước 9; BM-KD-07) */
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
  return done(contractId, belowSurvivalStandard(rate) ? `Đã lưu. Tỷ lệ cây sống ${rate}% dưới mức 95%: thay cây trong thời hạn cam kết.` : `Đã lưu. Tỷ lệ cây sống ${rate}%.`)
}
