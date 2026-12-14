'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/db'
import { requireUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { audit } from '@/lib/audit'
import { bool, num, str, type ActionState } from '@/lib/action'
import { getCompany } from '@/lib/settings'
import { parseDateOnly, todayVN } from '@/lib/rules/dates'
import { formatVnd, roundVnd } from '@/lib/rules/money'
import { costNeedsChairReport } from '@/lib/rules/settlement'
import {
  CASUAL_KINDS,
  casualAmounts,
  cashNotAllowed,
  cashWarning,
  checkCasual,
  insuranceEquivalentPct,
  PAY_METHODS,
  type CasualKind,
  type PayMethod,
} from '@/lib/rules/casual'
import { getCasualPolicy, otherCasualPeriods } from '@/lib/queries/casual'

function revalidate(id?: string, contractId?: string | null) {
  revalidatePath('/cong-nhat', 'layout')
  revalidatePath('/viec-can-lam')
  if (id) revalidatePath(`/cong-nhat/${id}`)
  if (contractId) {
    revalidatePath(`/hop-dong/${contractId}`)
    revalidatePath('/cong-trinh')
  }
}

/** Hồ sơ người làm: chỉ họ tên, điện thoại, tình trạng mã số thuế và bản cam kết; không lưu số căn cước, địa chỉ */
function workerFields(fd: FormData) {
  const fullName = str(fd, 'fullName')
  if (!fullName) return { error: 'Nhập họ tên' }
  const yearRaw = str(fd, 'commitmentYear')
  const commitmentYear = yearRaw ? num(fd, 'commitmentYear') : null
  if (yearRaw && (commitmentYear === null || !Number.isInteger(commitmentYear) || commitmentYear < 2026 || commitmentYear > 2100)) return { error: 'Năm nộp bản cam kết không hợp lệ' }
  const hasTaxCode = bool(fd, 'hasTaxCode')
  // Bản cam kết chỉ áp dụng cho cá nhân đã có mã số thuế (Nghị định 253/2026/NĐ-CP Điều 50 khoản 2)
  if (commitmentYear && !hasTaxCode) return { error: 'Bản cam kết chỉ áp dụng cho người đã có mã số thuế' }
  return { data: { fullName, phone: str(fd, 'phone'), hasTaxCode, commitmentYear, note: str(fd, 'note') } }
}

export async function createCasualWorker(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageHr(user)) return { error: 'Chỉ Giám đốc, Phòng Hành chính - Kế toán lập danh sách người làm' }
  const { data, error } = workerFields(fd)
  if (!data) return { error }
  await prisma.$transaction(async (tx) => {
    const w = await tx.casualWorker.create({ data })
    await audit(tx, { userId: user.id, action: 'TAO', entity: 'CasualWorker', entityId: w.id, detail: w.fullName })
  })
  revalidate()
  return { ok: `Đã thêm ${data.fullName}` }
}

export async function updateCasualWorker(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageHr(user)) return { error: 'Bạn không có quyền sửa danh sách người làm' }
  const { data, error } = workerFields(fd)
  if (!data) return { error }
  await prisma.$transaction(async (tx) => {
    await tx.casualWorker.update({ where: { id }, data: { ...data, active: !bool(fd, 'inactive') } })
    await audit(tx, { userId: user.id, action: 'SUA', entity: 'CasualWorker', entityId: id, detail: data.fullName })
  })
  revalidate()
  return { ok: 'Đã lưu' }
}

/** Đọc, kiểm tra và tính số tiền của phiếu thanh toán */
async function paymentFields(fd: FormData, excludeId?: string) {
  const workerId = str(fd, 'workerId')
  const kind = str(fd, 'kind')
  const fromDate = parseDateOnly(str(fd, 'fromDate'))
  const toDate = parseDateOnly(str(fd, 'toDate'))
  const description = str(fd, 'description')
  if (!workerId) return { error: 'Chọn người làm' }
  const worker = await prisma.casualWorker.findUnique({ where: { id: workerId } })
  if (!worker || !worker.active) return { error: 'Chọn người làm' }
  if (!kind || !(CASUAL_KINDS as readonly string[]).includes(kind)) return { error: 'Chọn hình thức' }
  if (!fromDate || !toDate) return { error: 'Nhập thời gian làm việc' }
  if (toDate > todayVN()) return { error: 'Chỉ lập phiếu cho công việc đã làm (ngày kết thúc không sau hôm nay)' }
  if (!description) return { error: 'Nhập nội dung công việc' }
  const contractId = str(fd, 'contractId')
  let budgetApproved = false
  if (contractId) {
    const c = await prisma.contract.findUnique({ where: { id: contractId }, select: { status: true, projectCode: true, budget: { select: { status: true, settledAt: true } } } })
    if (!c || !c.projectCode || !['DA_KY', 'HOAN_THANH'].includes(c.status)) return { error: 'Công trình không hợp lệ' }
    if (c.budget?.settledAt) return { error: 'Công trình đã chốt quyết toán' }
    budgetApproved = c.budget?.status === 'DA_DUYET'
  }
  const k = kind as CasualKind
  const round2 = (v: number | null) => (v === null ? null : Math.round(v * 100) / 100)
  const days = k === 'CONG_NHAT' ? round2(num(fd, 'days')) : null
  const dayRate = k === 'CONG_NHAT' ? num(fd, 'dayRate') : null
  const quantity = k === 'KHOAN' ? round2(num(fd, 'quantity')) : null
  const unitPrice = k === 'KHOAN' ? num(fd, 'unitPrice') : null
  const policy = await getCasualPolicy()
  const commitment = worker.commitmentYear === toDate.getUTCFullYear()
  const input = { kind: k, days, dayRate: dayRate === null ? null : roundVnd(dayRate), quantity, unitPrice: unitPrice === null ? null : roundVnd(unitPrice), commitment }
  const others = k === 'CONG_NHAT' ? await otherCasualPeriods(workerId, excludeId) : []
  const { errors, warnings } = checkCasual({ ...input, from: fromDate, to: toDate, others }, policy)
  if (errors.length) return { error: errors.join('; ') }
  const a = casualAmounts(input, policy)
  return {
    data: {
      workerId, kind: k, contractId, fromDate, toDate, description,
      days: input.days, dayRate: input.dayRate, quantity: input.quantity, unit: k === 'KHOAN' ? str(fd, 'unit') : null, unitPrice: input.unitPrice,
      inBudget: budgetApproved && bool(fd, 'inBudget'),
      commitment,
      gross: a.gross, insurance: a.insurance, taxable: a.taxable, pit: a.pit, net: a.net,
      insurancePct: k === 'CONG_NHAT' ? insuranceEquivalentPct(policy) : 0,
      taxPct: a.pit ? policy.shortTermTaxPct : 0,
      warnings,
      note: str(fd, 'note'),
    },
  }
}

/** Phòng HCKT lập phiếu thanh toán tiền công nhật, khoán sau khi có bảng chấm công hoặc biên bản nghiệm thu khối lượng */
export async function createCasualPayment(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageHr(user)) return { error: 'Chỉ Giám đốc, Phòng Hành chính - Kế toán lập phiếu thanh toán' }
  const { data, error } = await paymentFields(fd)
  if (!data) return { error }
  const p = await prisma.$transaction(async (tx) => {
    const year = data.toDate.getUTCFullYear()
    const c = await tx.counter.upsert({ where: { key: `CN-${year}` }, create: { key: `CN-${year}`, value: 1 }, update: { value: { increment: 1 } } })
    const p = await tx.casualPayment.create({ data: { ...data, ref: `CN-${year}-${String(c.value).padStart(4, '0')}`, createdById: user.id } })
    await audit(tx, { userId: user.id, action: 'TAO', entity: 'CasualPayment', entityId: p.id, detail: `${p.ref}: ${p.net}` })
    return p
  })
  revalidate(p.id, p.contractId)
  redirect(`/cong-nhat/${p.id}`)
}

export async function updateCasualPayment(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageHr(user)) return { error: 'Bạn không có quyền sửa phiếu thanh toán' }
  const p = await prisma.casualPayment.findUnique({ where: { id } })
  if (!p) return { error: 'Không tìm thấy phiếu' }
  if (p.status !== 'NHAP') return { error: 'Phiếu đã duyệt; Giám đốc mở lại trước khi sửa' }
  const { data, error } = await paymentFields(fd, id)
  if (!data) return { error }
  await prisma.$transaction(async (tx) => {
    await tx.casualPayment.update({ where: { id }, data })
    await audit(tx, { userId: user.id, action: 'SUA', entity: 'CasualPayment', entityId: id, detail: `${p.ref}: ${data.net}` })
  })
  revalidate(id, data.contractId ?? p.contractId)
  return { ok: 'Đã lưu phiếu' }
}

export async function deleteCasualPayment(id: string): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageHr(user)) return { error: 'Bạn không có quyền xóa phiếu' }
  const p = await prisma.casualPayment.findUnique({ where: { id } })
  if (!p) return { error: 'Không tìm thấy phiếu' }
  if (p.status !== 'NHAP') return { error: 'Chỉ xóa được phiếu chưa duyệt' }
  await prisma.$transaction(async (tx) => {
    await tx.casualPayment.delete({ where: { id } })
    await audit(tx, { userId: user.id, action: 'XOA', entity: 'CasualPayment', entityId: id, detail: p.ref })
  })
  revalidate(undefined, p.contractId)
  redirect('/cong-nhat')
}

/**
 * Giám đốc duyệt phiếu (02.4 Điều 7a; tiền lương, tiền công do Giám đốc duyệt theo 02.4 Điều 11.3). Phiếu gắn công trình thì
 * ghi chi phí nhân công của công trình = tiền công + khoản trả thêm thay bảo hiểm (02.4 Điều 7a.6).
 */
export async function approveCasualPayment(id: string): Promise<ActionState> {
  const user = await requireUser()
  if (!can.approvePayroll(user)) return { error: 'Chỉ Giám đốc duyệt phiếu thanh toán tiền công' }
  const p = await prisma.casualPayment.findUnique({ where: { id }, include: { worker: true, contract: { select: { budget: { select: { settledAt: true } } } } } })
  if (!p) return { error: 'Không tìm thấy phiếu' }
  if (p.status !== 'NHAP') return { error: 'Phiếu đã được duyệt' }
  if (p.contract?.budget?.settledAt) return { error: 'Công trình đã chốt quyết toán; không ghi thêm chi phí' }
  const amount = p.gross + p.insurance
  await prisma.$transaction(async (tx) => {
    let projectCostId: string | null = null
    if (p.contractId) {
      const cost = await tx.projectCost.create({
        data: {
          contractId: p.contractId, date: p.toDate, category: 'NHAN_CONG',
          description: `${p.kind === 'CONG_NHAT' ? 'Công nhật' : 'Khoán việc'}: ${p.worker.fullName} - ${p.description}`,
          amount, inBudget: p.inBudget, docRef: p.ref, status: 'DA_DUYET',
          createdById: p.createdById, approvedById: user.id, approvedAt: new Date(),
        },
      })
      projectCostId = cost.id
    }
    await tx.casualPayment.update({ where: { id }, data: { status: 'DA_DUYET', approvedById: user.id, approvedAt: new Date(), projectCostId } })
    await audit(tx, { userId: user.id, action: 'DUYET', entity: 'CasualPayment', entityId: id, detail: `${p.ref}: ${amount}` })
  })
  revalidate(id, p.contractId)
  const company = await getCompany()
  if (p.contractId && costNeedsChairReport({ inBudget: p.inBudget, amount }, company)) {
    return { ok: `Đã duyệt, ghi chi phí công trình. Chi ngoài dự toán từ ${formatVnd(company.offBudgetChairReport)} đồng: lập tờ trình, báo cáo Chủ tịch HĐTV.` }
  }
  return { ok: p.contractId ? 'Đã duyệt, ghi chi phí nhân công của công trình' : 'Đã duyệt' }
}

/** Giám đốc mở lại phiếu đã duyệt, chưa chi: xóa khoản chi phí công trình đã ghi */
export async function reopenCasualPayment(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.approvePayroll(user)) return { error: 'Chỉ Giám đốc mở lại phiếu' }
  const reason = str(fd, 'reason')
  if (!reason) return { error: 'Nhập lý do mở lại' }
  const p = await prisma.casualPayment.findUnique({ where: { id }, include: { contract: { select: { budget: { select: { settledAt: true } } } } } })
  if (!p) return { error: 'Không tìm thấy phiếu' }
  if (p.status !== 'DA_DUYET') return { error: 'Chỉ mở lại phiếu đã duyệt, chưa chi' }
  if (p.contract?.budget?.settledAt) return { error: 'Công trình đã chốt quyết toán' }
  await prisma.$transaction(async (tx) => {
    await tx.casualPayment.update({ where: { id }, data: { status: 'NHAP', approvedById: null, approvedAt: null, projectCostId: null } })
    if (p.projectCostId) await tx.projectCost.delete({ where: { id: p.projectCostId } })
    await audit(tx, { userId: user.id, action: 'MO_LAI', entity: 'CasualPayment', entityId: id, detail: `${p.ref}: ${reason}` })
  })
  revalidate(id, p.contractId)
  return { ok: 'Đã mở lại phiếu' }
}

/** Phòng HCKT ghi nhận đã chi. Từ ngưỡng phải chuyển khoản (Nghị định 320/2025/NĐ-CP Điều 9; 02.4 Điều 7a.3) */
export async function markCasualPaid(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.manageHr(user)) return { error: 'Chỉ Phòng Hành chính - Kế toán, Giám đốc ghi nhận đã chi' }
  const p = await prisma.casualPayment.findUnique({ where: { id } })
  if (!p) return { error: 'Không tìm thấy phiếu' }
  if (p.status !== 'DA_DUYET') return { error: 'Phiếu chưa được Giám đốc duyệt hoặc đã chi' }
  const method = str(fd, 'payMethod')
  if (!method || !(PAY_METHODS as readonly string[]).includes(method)) return { error: 'Chọn hình thức chi' }
  const paidAt = parseDateOnly(str(fd, 'paidAt'))
  if (!paidAt) return { error: 'Nhập ngày chi' }
  if (paidAt > todayVN()) return { error: 'Ngày chi không được sau hôm nay' }
  if (paidAt < p.toDate) return { error: 'Ngày chi trước ngày kết thúc công việc' }
  const policy = await getCasualPolicy()
  if (cashNotAllowed(method as PayMethod, p.net, policy)) {
    return { error: `Khoản chi từ ${formatVnd(policy.cashPayLimit)} đồng phải chuyển khoản (Nghị định 320/2025/NĐ-CP Điều 9; 02.4 Điều 7a.3)` }
  }
  const warn = cashWarning(method as PayMethod)
  const payNote = str(fd, 'payNote')
  if (warn && !payNote) return { error: `${warn}` }
  await prisma.$transaction(async (tx) => {
    await tx.casualPayment.update({ where: { id }, data: { status: 'DA_CHI', payMethod: method, paidAt, payNote, paidById: user.id } })
    await audit(tx, { userId: user.id, action: 'DA_CHI', entity: 'CasualPayment', entityId: id, detail: `${p.ref}: ${p.net} ${method}` })
  })
  revalidate(id, p.contractId)
  return { ok: 'Đã ghi nhận đã chi' }
}
