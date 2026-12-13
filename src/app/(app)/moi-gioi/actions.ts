'use server'

import { revalidatePath } from 'next/cache'
import type { BrokerKind } from '@prisma/client'
import { prisma } from '@/lib/db'
import { requireUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { audit } from '@/lib/audit'
import { getCompany } from '@/lib/settings'
import { roundVnd } from '@/lib/rules/money'
import { addDays, formatDate, parseDateOnly, todayVN } from '@/lib/rules/dates'
import { brokerFeeForApproval, canApprovePayout, canConfirmRegistration, needsChairApproval } from '@/lib/rules/brokerage'
import { bool, num, str, type ActionState } from '@/lib/action'
import { visibleContract, visibleOpportunity } from '@/lib/queries/access'
import { brokerParty, contractBrokerStatus } from '@/lib/queries/brokerage'

function revalidate(opts: { opportunityId?: string; contractId?: string }) {
  revalidatePath('/moi-gioi')
  if (opts.opportunityId) revalidatePath(`/co-hoi/${opts.opportunityId}`)
  if (opts.contractId) revalidatePath(`/hop-dong/${opts.contractId}`)
}

/** BM-KD-13: người mang về đăng ký khách hàng trước khi Công ty gửi báo giá (QC-KD-01 Điều 5.1) */
export async function createRegistration(opportunityId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.registerBroker(user)) return { error: 'Bạn không có quyền lập phiếu đăng ký khách hàng' }
  const opp = await visibleOpportunity(user, opportunityId)
  if (opp.stage === 'THANG' || opp.stage === 'THUA') return { error: 'Cơ hội đã đóng' }
  const [company, segment, existing, sentQuote] = await Promise.all([
    getCompany(),
    prisma.segment.findUniqueOrThrow({ where: { id: opp.segmentId } }),
    prisma.brokerRegistration.findUnique({ where: { opportunityId } }),
    prisma.quote.findFirst({ where: { opportunityId, sentAt: { not: null } } }),
  ])
  if (existing) return { error: 'Cơ hội đã có phiếu đăng ký người mang về' }
  if (segment.brokerRate === null) return { error: `Mảng ${segment.name} không áp dụng chi phí môi giới (QC-KD-01 Điều 4)` }
  if (sentQuote) return { error: `Công ty đã gửi báo giá ${sentQuote.number}: phiếu đăng ký phải lập trước khi gửi báo giá (QC-KD-01 Điều 5.1)` }

  const kind = str(fd, 'kind') as BrokerKind | null
  if (kind !== 'NOI_BO' && kind !== 'BEN_NGOAI') return { error: 'Chọn người mang về là nội bộ hay bên ngoài' }
  if (kind === 'BEN_NGOAI' && opp.stateFunded) {
    return { error: 'Gói thầu, hợp đồng sử dụng vốn nhà nước, dịch vụ công ích: Công ty không ký hợp đồng môi giới và không chi cho bên môi giới ngoài Công ty (QC-KD-01 Điều 3). Chỉ áp dụng thưởng phát triển khách hàng nội bộ.' }
  }
  let userId: string | null = null
  let name: string
  if (kind === 'NOI_BO') {
    userId = str(fd, 'userId')
    const broker = userId ? await prisma.user.findFirst({ where: { id: userId, active: true } }) : null
    if (!broker) return { error: 'Chọn người lao động, thành viên Ban Giám đốc mang công trình về' }
    name = `${broker.name} - ${broker.title}`
  } else {
    const n = str(fd, 'name')
    if (!n) return { error: 'Nhập họ tên / tên tổ chức bên môi giới' }
    if (!str(fd, 'idNumber')) return { error: 'Nhập số định danh hoặc mã số thuế của bên môi giới' }
    if (!str(fd, 'agreementNo')) return { error: 'Bên môi giới ngoài Công ty phải ký hợp đồng môi giới trước khi giới thiệu (QC-KD-01 Điều 5.1). Nhập số hợp đồng môi giới.' }
    name = n
  }
  if (!bool(fd, 'attested')) return { error: 'Cần xác nhận người mang về không thuộc đối tượng tại Điều 3 QC-KD-01' }

  // Bảo lưu 90 ngày: khách hàng đang được bảo lưu cho người khác thì không đăng ký trùng
  const today = todayVN()
  const reserved = await prisma.brokerRegistration.findFirst({
    where: { opportunity: { customerId: opp.customerId }, expiresAt: { gte: today } },
    orderBy: { registeredAt: 'asc' },
  })
  if (reserved && (kind === 'NOI_BO' ? reserved.userId !== userId : reserved.name !== name)) {
    return { error: `Khách hàng đang được bảo lưu cho ${reserved.name} đến ngày ${formatDate(reserved.expiresAt)} (QC-KD-01 Điều 5.1)` }
  }

  const r = await prisma.brokerRegistration.create({
    data: {
      opportunityId,
      kind,
      userId,
      name,
      externalOrg: kind === 'BEN_NGOAI' && bool(fd, 'externalOrg'),
      idNumber: kind === 'BEN_NGOAI' ? str(fd, 'idNumber') : null,
      agreementNo: kind === 'BEN_NGOAI' ? str(fd, 'agreementNo') : null,
      bankAccount: str(fd, 'bankAccount'),
      attested: true,
      shareNote: str(fd, 'shareNote'),
      registeredAt: today,
      expiresAt: addDays(today, company.brokerReserveDays),
      note: str(fd, 'note'),
      createdById: user.id,
    },
  })
  await audit(prisma, { userId: user.id, action: 'DANG_KY_NGUOI_MANG_VE', entity: 'Opportunity', entityId: opportunityId, detail: r.name })
  revalidate({ opportunityId })
  return { ok: 'Đã lập phiếu đăng ký. Chờ Giám đốc xác nhận.' }
}

async function loadRegistration(id: string) {
  const user = await requireUser()
  const r = await prisma.brokerRegistration.findUnique({
    where: { id },
    include: {
      user: { select: { id: true, role: true, isChairman: true } },
      opportunity: { include: { segment: true } },
      contracts: { where: { status: { not: 'HUY' } }, select: { id: true, brokerFee: true } },
    },
  })
  if (!r) throw new Error('Không tìm thấy phiếu đăng ký')
  await visibleOpportunity(user, r.opportunityId)
  return { user, r }
}

export async function confirmRegistration(id: string): Promise<ActionState> {
  const { user, r } = await loadRegistration(id)
  if (r.confirmedAt) return { error: 'Phiếu đã được xác nhận' }
  if (!canConfirmRegistration(user, brokerParty(r))) return { error: 'Giám đốc xác nhận phiếu đăng ký; người mang về không tự xác nhận phiếu của mình' }
  await prisma.brokerRegistration.update({ where: { id }, data: { confirmedById: user.id, confirmedAt: new Date() } })
  await audit(prisma, { userId: user.id, action: 'XAC_NHAN_NGUOI_MANG_VE', entity: 'Opportunity', entityId: r.opportunityId, detail: r.name })
  revalidate({ opportunityId: r.opportunityId })
  return { ok: 'Đã xác nhận phiếu đăng ký' }
}

/** QC-KD-01 Điều 8.1: CT HĐTV chấp thuận hợp đồng môi giới bên ngoài có khoản chi dự kiến từ 50 triệu đồng */
export async function chairApproveRegistration(id: string): Promise<ActionState> {
  const { user, r } = await loadRegistration(id)
  if (!user.isChairman) return { error: 'Chỉ Chủ tịch HĐTV chấp thuận' }
  if (r.chairApprovedAt) return { error: 'Đã chấp thuận' }
  const company = await getCompany()
  const fee = brokerFeeForApproval(r.opportunity.segment, r.opportunity.expectedValue, r.contracts.map((c) => c.brokerFee))
  if (!needsChairApproval(r.kind, fee, company)) return { error: 'Phiếu này không cần Chủ tịch HĐTV chấp thuận' }
  await prisma.brokerRegistration.update({ where: { id }, data: { chairApprovedById: user.id, chairApprovedAt: new Date() } })
  await audit(prisma, { userId: user.id, action: 'CT_HDTV_CHAP_THUAN_HDMG', entity: 'Opportunity', entityId: r.opportunityId, detail: r.name })
  revalidate({ opportunityId: r.opportunityId })
  for (const c of r.contracts) revalidate({ contractId: c.id })
  return { ok: 'Đã chấp thuận hợp đồng môi giới' }
}

export async function deleteRegistration(id: string): Promise<ActionState> {
  const { user, r } = await loadRegistration(id)
  if (await prisma.contract.count({ where: { brokerRegistrationId: id } })) return { error: 'Phiếu đã gắn với hợp đồng, không xóa được' }
  if (r.confirmedAt ? user.role !== 'GIAM_DOC' : r.createdById !== user.id && user.role !== 'GIAM_DOC') {
    return { error: 'Chỉ người lập (khi chưa xác nhận) hoặc Giám đốc được xóa phiếu' }
  }
  await prisma.brokerRegistration.delete({ where: { id } })
  await audit(prisma, { userId: user.id, action: 'XOA_NGUOI_MANG_VE', entity: 'Opportunity', entityId: r.opportunityId, detail: r.name })
  revalidate({ opportunityId: r.opportunityId })
  return { ok: 'Đã xóa phiếu đăng ký' }
}

/** QC-KD-01 Điều 6: đề nghị chi theo số được hưởng lũy kế */
export async function requestPayout(contractId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.managePayouts(user)) return { error: 'Giám đốc hoặc kế toán lập đề nghị chi' }
  await visibleContract(user, contractId)
  const st = await contractBrokerStatus(contractId)
  const { contract, registration } = st
  if (!['DA_KY', 'HOAN_THANH', 'THANH_LY'].includes(contract.status)) return { error: 'Hợp đồng chưa ký' }
  if (!registration || contract.brokerFee <= 0) return { error: 'Hợp đồng không có chi phí môi giới' }
  if (!registration.confirmedAt) return { error: 'Phiếu đăng ký BM-KD-13 chưa được Giám đốc xác nhận' }
  if (st.chairMissing) {
    return { error: 'Hợp đồng môi giới bên ngoài có khoản chi từ 50 triệu đồng chưa được Chủ tịch HĐTV chấp thuận (QC-KD-01 Điều 8.1)' }
  }
  if (st.deposit <= 0) return { error: 'Chưa nhận tiền đặt cọc / tạm ứng: chưa phát sinh quyền hưởng (QC-KD-01 Điều 5.2)' }
  const amount = num(fd, 'amount')
  if (amount === null || amount <= 0) return { error: 'Nhập số tiền đề nghị chi' }
  if (roundVnd(amount) > st.available) {
    return { error: `Vượt số được hưởng theo tiền thực thu. Còn được đề nghị: ${st.available.toLocaleString('vi-VN')} đồng (QC-KD-01 Điều 6)` }
  }
  const p = await prisma.brokerPayout.create({ data: { contractId, amount: roundVnd(amount), note: str(fd, 'note'), requestedById: user.id } })
  await audit(prisma, { userId: user.id, action: 'DE_NGHI_CHI_MOI_GIOI', entity: 'Contract', entityId: contractId, detail: `${p.amount}` })
  revalidate({ contractId })
  return { ok: 'Đã lập đề nghị chi' }
}

async function loadPayout(id: string) {
  const user = await requireUser()
  const p = await prisma.brokerPayout.findUnique({
    where: { id },
    include: { contract: { include: { brokerRegistration: { include: { user: { select: { id: true, role: true, isChairman: true } } } } } } },
  })
  if (!p || !p.contract.brokerRegistration) throw new Error('Không tìm thấy khoản chi')
  await visibleContract(user, p.contractId)
  return { user, p, party: brokerParty(p.contract.brokerRegistration) }
}

/** QC-KD-01 Điều 8.1: duyệt đúng thẩm quyền, người hưởng không tự duyệt */
export async function approvePayout(id: string): Promise<ActionState> {
  const { user, p, party } = await loadPayout(id)
  if (p.status !== 'DE_NGHI') return { error: 'Khoản chi không ở trạng thái đề nghị' }
  if (!canApprovePayout(user, party)) return { error: 'Bạn không có thẩm quyền duyệt khoản chi này' }
  await prisma.brokerPayout.update({ where: { id }, data: { status: 'DA_DUYET', approvedById: user.id, approvedAt: new Date() } })
  await audit(prisma, { userId: user.id, action: 'DUYET_CHI_MOI_GIOI', entity: 'Contract', entityId: p.contractId, detail: `${p.amount}` })
  revalidate({ contractId: p.contractId })
  return { ok: 'Đã duyệt chi' }
}

/** QC-KD-01 Điều 2.2: chỉ chuyển khoản vào tài khoản đứng tên người nhận */
export async function payPayout(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const { user, p } = await loadPayout(id)
  if (!can.managePayouts(user)) return { error: 'Giám đốc hoặc kế toán ghi nhận chuyển khoản' }
  if (p.status !== 'DA_DUYET') return { error: 'Khoản chi chưa được duyệt' }
  const paidDate = parseDateOnly(str(fd, 'paidDate'))
  const transferRef = str(fd, 'transferRef')
  if (!paidDate) return { error: 'Chọn ngày chuyển khoản' }
  if (!transferRef) return { error: 'Nhập số chứng từ chuyển khoản (không chi tiền mặt)' }
  const taxWithheld = roundVnd(num(fd, 'taxWithheld') ?? 0)
  if (taxWithheld < 0 || taxWithheld > p.amount) return { error: 'Số thuế khấu trừ không hợp lệ' }
  await prisma.brokerPayout.update({ where: { id }, data: { status: 'DA_CHI', paidDate, transferRef, taxWithheld, invoiceNo: str(fd, 'invoiceNo') } })
  await audit(prisma, { userId: user.id, action: 'DA_CHI_MOI_GIOI', entity: 'Contract', entityId: p.contractId, detail: transferRef })
  revalidate({ contractId: p.contractId })
  return { ok: 'Đã ghi nhận chuyển khoản' }
}

export async function cancelPayout(id: string): Promise<ActionState> {
  const { user, p, party } = await loadPayout(id)
  if (!['DE_NGHI', 'DA_DUYET'].includes(p.status)) return { error: 'Không hủy được khoản đã chi' }
  if (!can.managePayouts(user) && !canApprovePayout(user, party)) return { error: 'Bạn không có quyền' }
  await prisma.brokerPayout.update({ where: { id }, data: { status: 'HUY' } })
  await audit(prisma, { userId: user.id, action: 'HUY_CHI_MOI_GIOI', entity: 'Contract', entityId: p.contractId, detail: `${p.amount}` })
  revalidate({ contractId: p.contractId })
  return { ok: 'Đã hủy đề nghị chi' }
}
