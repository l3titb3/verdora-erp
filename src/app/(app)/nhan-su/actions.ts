'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/db'
import { requireUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { audit } from '@/lib/audit'
import { bool, num, str, type ActionState } from '@/lib/action'
import { parseDateOnly, todayVN } from '@/lib/rules/dates'
import { roundVnd } from '@/lib/rules/money'
import { toLaborDoc as toDoc } from '@/lib/queries/hr'
import {
  checkContract,
  contractSalary,
  effectiveEnd,
  effectiveTerms,
  formatLaborNumber,
  LABOR_KINDS,
  laborCounterKey,
  laborSigner,
  overlappingDoc,
  PROBATION_LEVELS,
  TERMINATION_REASONS,
  type LaborKind,
  type ProbationLevel,
} from '@/lib/rules/labor'

function revalidate(id?: string) {
  revalidatePath('/nhan-su')
  if (id) revalidatePath(`/nhan-su/${id}`)
}

/** Thông tin hồ sơ nhân viên: chỉ những trường cần cho quản lý lao động, tiền lương */
async function employeeFields(fd: FormData) {
  const fullName = str(fd, 'fullName')
  const positionId = str(fd, 'positionId')
  const startDate = parseDateOnly(str(fd, 'startDate'))
  if (!fullName) return { error: 'Nhập họ tên' }
  if (!positionId || !(await prisma.jobPosition.findUnique({ where: { id: positionId } }))) return { error: 'Chọn chức danh' }
  if (!startDate) return { error: 'Nhập ngày vào làm' }
  const birthRaw = str(fd, 'birthDate')
  const birthDate = parseDateOnly(birthRaw)
  if (birthRaw && !birthDate) return { error: 'Ngày sinh không hợp lệ' }
  const gender = str(fd, 'gender')
  if (gender && gender !== 'NAM' && gender !== 'NU') return { error: 'Giới tính không hợp lệ' }
  const userId = str(fd, 'userId')
  const dependents = num(fd, 'dependents') ?? 0
  if (!Number.isInteger(dependents) || dependents < 0 || dependents > 20) return { error: 'Số người phụ thuộc không hợp lệ' }
  return {
    data: { fullName, positionId, startDate, birthDate, gender, phone: str(fd, 'phone'), userId, relatedToMember: bool(fd, 'relatedToMember'), dependents, taxCommitment: bool(fd, 'taxCommitment'), note: str(fd, 'note') },
  }
}

export async function createEmployee(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageHr(user)) return { error: 'Chỉ Giám đốc, Phòng Hành chính - Kế toán lập hồ sơ nhân viên' }
  const { data, error } = await employeeFields(fd)
  if (!data) return { error }
  if (data.userId && (await prisma.employee.findUnique({ where: { userId: data.userId } }))) return { error: 'Tài khoản đã gắn với nhân viên khác' }
  const e = await prisma.$transaction(async (tx) => {
    const c = await tx.counter.upsert({ where: { key: 'NV' }, create: { key: 'NV', value: 1 }, update: { value: { increment: 1 } } })
    const e = await tx.employee.create({ data: { ...data, code: `NV-${String(c.value).padStart(4, '0')}` } })
    await audit(tx, { userId: user.id, action: 'TAO', entity: 'Employee', entityId: e.id, detail: e.code })
    return e
  })
  revalidate()
  redirect(`/nhan-su/${e.id}`)
}

export async function updateEmployee(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageHr(user)) return { error: 'Bạn không có quyền sửa hồ sơ nhân viên' }
  const { data, error } = await employeeFields(fd)
  if (!data) return { error }
  if (data.userId && (await prisma.employee.findFirst({ where: { userId: data.userId, id: { not: id } } }))) return { error: 'Tài khoản đã gắn với nhân viên khác' }
  const leftRaw = str(fd, 'leftDate')
  const leftDate = parseDateOnly(leftRaw)
  if (leftRaw && !leftDate) return { error: 'Ngày nghỉ việc không hợp lệ' }
  if (leftDate && leftDate < data.startDate) return { error: 'Ngày nghỉ việc trước ngày vào làm' }
  await prisma.$transaction(async (tx) => {
    await tx.employee.update({ where: { id }, data: { ...data, leftDate } })
    await audit(tx, { userId: user.id, action: 'SUA', entity: 'Employee', entityId: id })
  })
  revalidate(id)
  return { ok: 'Đã lưu hồ sơ' }
}

/** Soạn hợp đồng thử việc, hợp đồng lao động, phụ lục (bộ mẫu 02.6); lương theo thang lương 02.4 */
export async function createLaborContract(employeeId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageHr(user)) return { error: 'Chỉ Giám đốc, Phòng Hành chính - Kế toán soạn hợp đồng lao động' }
  const employee = await prisma.employee.findUnique({ where: { id: employeeId }, include: { contracts: true } })
  if (!employee) return { error: 'Không tìm thấy nhân viên' }
  const kind = str(fd, 'kind') as LaborKind | null
  if (!kind || !(LABOR_KINDS as readonly string[]).includes(kind)) return { error: 'Chọn loại hợp đồng' }
  const positionId = str(fd, 'positionId') ?? employee.positionId
  const position = await prisma.jobPosition.findUnique({ where: { id: positionId }, include: { grade: true } })
  if (!position) return { error: 'Chọn chức danh' }
  const step = num(fd, 'step')
  if (step === null || !Number.isInteger(step) || step < 1 || step > position.grade.steps.length) return { error: `Chọn bậc lương từ 1 đến ${position.grade.steps.length} của nhóm ${position.gradeCode}` }
  const startDate = parseDateOnly(str(fd, 'startDate'))
  if (!startDate) return { error: kind === 'PHU_LUC' ? 'Nhập ngày phụ lục có hiệu lực' : 'Nhập ngày bắt đầu' }
  const endRaw = str(fd, 'endDate')
  const endDate = parseDateOnly(endRaw)
  if (endRaw && !endDate) return { error: 'Ngày kết thúc không hợp lệ' }
  const allowance = roundVnd(num(fd, 'allowance') ?? 0)
  if (allowance < 0) return { error: 'Phụ cấp không hợp lệ' }
  const probationRaw = str(fd, 'probationLevel')
  const probationLevel = probationRaw && (PROBATION_LEVELS as readonly string[]).includes(probationRaw) ? (probationRaw as ProbationLevel) : null
  const docs = employee.contracts.map(toDoc)

  let parentId: string | null = null
  if (kind === 'PHU_LUC') {
    const base = effectiveTerms(docs, startDate)
    if (!base || base.kind === 'THU_VIEC') return { error: 'Không có hợp đồng lao động đã ký hiệu lực tại ngày phụ lục có hiệu lực' }
    parentId = base.id ?? null
    if (endDate) return { error: 'Phụ lục không ghi ngày kết thúc; thời hạn theo hợp đồng' }
  } else {
    const err = checkContract({ kind, startDate, endDate, probationLevel, positionId, previous: docs })
    if (err) return { error: err }
    const clash = overlappingDoc(employee.contracts.map((c) => ({ ...toDoc(c), number: c.number })), startDate, endDate)
    if (clash) return { error: `Trùng thời gian với văn bản số ${clash.number} đã ký` }
  }
  if (kind === 'CONG_TRINH' && !str(fd, 'projectCode')) return { error: 'Nhập mã công trình (Mẫu HĐ-NS-01A Điều 1.3)' }

  const salary = contractSalary(kind, position.grade.steps[step - 1])
  const year = startDate.getUTCFullYear()
  await prisma.$transaction(async (tx) => {
    const key = laborCounterKey(kind, year)
    const c = await tx.counter.upsert({ where: { key }, create: { key, value: 1 }, update: { value: { increment: 1 } } })
    const created = await tx.laborContract.create({
      data: {
        number: formatLaborNumber(kind, c.value, year),
        year,
        seq: c.value,
        employeeId,
        kind,
        parentId,
        probationLevel: kind === 'THU_VIEC' ? probationLevel : null,
        positionId,
        gradeCode: position.gradeCode,
        step,
        salary,
        allowance,
        projectCode: kind === 'CONG_TRINH' ? str(fd, 'projectCode') : null,
        startDate,
        endDate: kind === 'KHONG_XAC_DINH' || kind === 'PHU_LUC' ? null : endDate,
        hdtvResolution: str(fd, 'hdtvResolution'),
        note: str(fd, 'note'),
        createdById: user.id,
      },
    })
    await audit(tx, { userId: user.id, action: 'SOAN_HDLD', entity: 'Employee', entityId: employeeId, detail: created.number })
  })
  revalidate(employeeId)
  return { ok: 'Đã soạn. Trình người ký phía Công ty ký, rồi ghi nhận đã ký.' }
}

/** Ghi nhận đã ký: người ký phía Công ty theo laborSigner; hợp đồng cần HĐTV thì phải có số nghị quyết */
export async function signLaborContract(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  const c = await prisma.laborContract.findUnique({ where: { id }, include: { employee: { include: { contracts: true } } } })
  if (!c) return { error: 'Không tìm thấy hợp đồng' }
  if (c.status !== 'NHAP') return { error: 'Hợp đồng đã ghi nhận ký' }
  const rule = laborSigner(c.positionId, c.employee.relatedToMember)
  if (!can.signLabor(user, rule.signer)) return { error: rule.signer === 'CHU_TICH_HDTV' ? 'Hợp đồng với Giám đốc do Chủ tịch HĐTV ký theo nghị quyết HĐTV (Điều lệ Điều 12.2.đ)' : 'Giám đốc ký hợp đồng lao động' }
  const resolution = str(fd, 'hdtvResolution') ?? c.hdtvResolution
  if (rule.needsResolution && !resolution) return { error: `Nhập số nghị quyết, quyết định HĐTV. ${rule.basis}` }
  const signedAt = parseDateOnly(str(fd, 'signedAt')) ?? todayVN()
  if (signedAt > todayVN()) return { error: 'Ngày ký không được sau hôm nay' }
  // Kiểm tra lại khi ký: hợp đồng khác có thể đã được ký sau lúc soạn
  if (c.kind !== 'PHU_LUC') {
    const others = c.employee.contracts.filter((x) => x.id !== id).map(toDoc)
    const err = checkContract({ kind: c.kind as LaborKind, startDate: c.startDate, endDate: c.endDate, probationLevel: c.probationLevel as ProbationLevel | null, positionId: c.positionId, previous: others })
    if (err) return { error: err }
    if (overlappingDoc(others, c.startDate, c.endDate)) return { error: 'Trùng thời gian với hợp đồng khác đã ký' }
  }
  await prisma.$transaction(async (tx) => {
    await tx.laborContract.update({ where: { id }, data: { status: 'DA_KY', signedAt, signedById: user.id, hdtvResolution: resolution } })
    // Chức danh hiện tại của nhân viên theo hợp đồng lao động, phụ lục vừa ký (không theo hợp đồng thử việc)
    if (c.kind !== 'THU_VIEC') await tx.employee.update({ where: { id: c.employeeId }, data: { positionId: c.positionId } })
    await audit(tx, { userId: user.id, action: 'KY_HDLD', entity: 'Employee', entityId: c.employeeId, detail: c.number })
  })
  revalidate(c.employeeId)
  return { ok: 'Đã ghi nhận ký' }
}

/** Chấm dứt hợp đồng (Điều 34 BLLĐ); tùy chọn ghi ngày nghỉ việc của nhân viên */
export async function terminateLaborContract(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageHr(user)) return { error: 'Bạn không có quyền' }
  const c = await prisma.laborContract.findUnique({ where: { id } })
  if (!c) return { error: 'Không tìm thấy hợp đồng' }
  if (c.status !== 'DA_KY' || c.kind === 'PHU_LUC') return { error: 'Chỉ chấm dứt hợp đồng đã ký' }
  const terminatedAt = parseDateOnly(str(fd, 'terminatedAt'))
  const reason = str(fd, 'terminationReason')
  if (!terminatedAt) return { error: 'Nhập ngày chấm dứt (ngày làm việc cuối cùng)' }
  if (terminatedAt < c.startDate) return { error: 'Ngày chấm dứt trước ngày bắt đầu hợp đồng' }
  const end = effectiveEnd(c)
  if (end && terminatedAt > end) return { error: 'Ngày chấm dứt sau ngày kết thúc hợp đồng' }
  if (!reason || !(TERMINATION_REASONS as readonly string[]).includes(reason)) return { error: 'Chọn lý do chấm dứt' }
  if (reason === 'THU_VIEC_KHONG_DAT' && c.kind !== 'THU_VIEC') return { error: 'Lý do chỉ dùng cho hợp đồng thử việc' }
  await prisma.$transaction(async (tx) => {
    await tx.laborContract.update({ where: { id }, data: { status: 'CHAM_DUT', terminatedAt, terminationReason: reason, note: str(fd, 'note') ?? c.note } })
    if (bool(fd, 'leave')) await tx.employee.update({ where: { id: c.employeeId }, data: { leftDate: terminatedAt } })
    await audit(tx, { userId: user.id, action: 'CHAM_DUT_HDLD', entity: 'Employee', entityId: c.employeeId, detail: `${c.number}: ${reason}` })
  })
  revalidate(c.employeeId)
  return { ok: 'Đã ghi nhận chấm dứt hợp đồng' }
}

export async function deleteLaborDraft(id: string): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageHr(user)) return { error: 'Bạn không có quyền' }
  const c = await prisma.laborContract.findUnique({ where: { id } })
  if (!c || c.status !== 'NHAP') return { error: 'Chỉ xóa bản nháp' }
  await prisma.$transaction(async (tx) => {
    await tx.laborContract.delete({ where: { id } })
    await audit(tx, { userId: user.id, action: 'XOA_NHAP_HDLD', entity: 'Employee', entityId: c.employeeId, detail: c.number })
  })
  revalidate(c.employeeId)
  return { ok: 'Đã xóa bản nháp' }
}
