'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import type { Prisma, TenderMethod } from '@prisma/client'
import { prisma } from '@/lib/db'
import { requireUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { audit } from '@/lib/audit'
import { roundVnd } from '@/lib/rules/money'
import { parseDateOnly } from '@/lib/rules/dates'
import { assess, parseCriteria, parseVnDateTime, TENDER_CRITERIA, TENDER_METHOD_LABEL, type Criterion } from '@/lib/rules/tender'
import { bool, num, str, type ActionState } from '@/lib/action'
import { visibleTender } from '@/lib/queries/access'

function revalidate(id?: string) {
  revalidatePath('/dau-thau')
  if (id) revalidatePath(`/dau-thau/${id}`)
}

function money(fd: FormData, key: string): number | null {
  const v = num(fd, key)
  return v === null ? null : roundVnd(v)
}

/** Thông tin gói thầu (bước 1: sổ theo dõi gói thầu) */
function tenderFields(fd: FormData): { data?: Omit<Prisma.TenderUncheckedCreateInput, 'createdById'>; error?: string } {
  const name = str(fd, 'name')
  const inviter = str(fd, 'inviter')
  const segmentId = str(fd, 'segmentId')
  const method = str(fd, 'method') as TenderMethod | null
  if (!name) return { error: 'Nhập tên gói thầu' }
  if (!inviter) return { error: 'Nhập bên mời thầu' }
  if (!segmentId) return { error: 'Chọn mảng kinh doanh' }
  if (!method || !(method in TENDER_METHOD_LABEL)) return { error: 'Chọn hình thức lựa chọn nhà thầu' }
  const closingRaw = str(fd, 'closingAt')
  const closingAt = parseVnDateTime(closingRaw)
  if (closingRaw && !closingAt) return { error: 'Thời điểm đóng thầu không hợp lệ' }
  const issuedRaw = str(fd, 'issuedDate')
  const issuedDate = parseDateOnly(issuedRaw)
  if (issuedRaw && !issuedDate) return { error: 'Ngày phát hành hồ sơ mời thầu không hợp lệ' }
  const packageValue = money(fd, 'packageValue')
  if (packageValue !== null && packageValue < 0) return { error: 'Giá gói thầu không hợp lệ' }
  return {
    data: {
      name,
      inviter,
      investor: str(fd, 'investor'),
      customerId: str(fd, 'customerId'),
      segmentId,
      method,
      stateFunded: bool(fd, 'stateFunded'),
      eProcurement: bool(fd, 'eProcurement'),
      noticeNo: str(fd, 'noticeNo'),
      link: str(fd, 'link'),
      packageValue,
      issuedDate,
      closingAt,
      ownerId: str(fd, 'ownerId'),
    },
  }
}

export async function createTender(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.trackTenders(user)) return { error: 'Chỉ Giám đốc, Phòng Kinh doanh theo dõi gói thầu' }
  const { data, error } = tenderFields(fd)
  if (!data) return { error }
  const t = await prisma.$transaction(async (tx) => {
    const t = await tx.tender.create({ data: { ...data, ownerId: data.ownerId ?? user.id, createdById: user.id } })
    await audit(tx, { userId: user.id, action: 'THEO_DOI_GOI_THAU', entity: 'Tender', entityId: t.id, detail: t.name })
    return t
  })
  revalidate()
  redirect(`/dau-thau/${t.id}`)
}

export async function updateTender(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.trackTenders(user)) return { error: 'Chỉ Giám đốc, Phòng Kinh doanh theo dõi gói thầu' }
  await visibleTender(user, id)
  const { data, error } = tenderFields(fd)
  if (!data) return { error }
  await prisma.$transaction(async (tx) => {
    await tx.tender.update({ where: { id }, data })
    await audit(tx, { userId: user.id, action: 'SUA_GOI_THAU', entity: 'Tender', entityId: id })
  })
  revalidate(id)
  return { ok: 'Đã lưu thông tin gói thầu' }
}

/** Bước 2: Phiếu đánh giá gói thầu (mục 4) */
export async function saveAssessment(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.assessTenders(user)) return { error: 'PGĐ Kinh doanh, PGĐ Kỹ thuật - Thi công đánh giá; chưa bổ nhiệm thì Giám đốc đánh giá' }
  const t = await visibleTender(user, id)
  if (t.decidedAt) return { error: 'Giám đốc đã quyết định, không sửa phiếu đánh giá' }
  const criteria: Criterion[] = TENDER_CRITERIA.map((_, i) => {
    const v = str(fd, `c${i + 1}`)
    return { ok: v === 'dat' ? true : v === 'khong' ? false : null, note: str(fd, `n${i + 1}`) ?? '' }
  })
  const a = assess(criteria)
  if (!a.complete) return { error: 'Đánh giá đủ 08 tiêu chí (Đạt / Không)' }
  await prisma.$transaction(async (tx) => {
    await tx.tender.update({ where: { id }, data: { criteria, assessmentNote: str(fd, 'assessmentNote'), assessedById: user.id, assessedAt: new Date() } })
    await audit(tx, { userId: user.id, action: 'DANH_GIA_GOI_THAU', entity: 'Tender', entityId: id, detail: `${a.passed}/8 đạt` })
  })
  revalidate(id)
  return { ok: a.failed.length ? `Đã lưu phiếu. Tiêu chí không đạt: ${a.failed.join(', ')}. Trình Giám đốc quyết định.` : 'Đã lưu phiếu: đạt 08/08 tiêu chí. Trình Giám đốc quyết định.' }
}

/** Bước 3: Giám đốc quyết định tham dự (Go/No go) */
export async function decideTender(id: string, go: boolean, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.decideTenders(user)) return { error: 'Chỉ Giám đốc quyết định tham dự' }
  const t = await visibleTender(user, id)
  if (t.status !== 'THEO_DOI') return { error: 'Gói thầu không ở bước đánh giá' }
  if (!t.assessedAt) return { error: 'Chưa có Phiếu đánh giá gói thầu (bước 2)' }
  const note = str(fd, 'decisionNote')
  const a = assess(parseCriteria(t.criteria))
  if (go && a.failed.length && !note) return { error: `Tiêu chí ${a.failed.join(', ')} không đạt: ghi lý do vẫn tham dự` }
  await prisma.$transaction(async (tx) => {
    await tx.tender.update({ where: { id }, data: { status: go ? 'THAM_DU' : 'KHONG_THAM_DU', decidedById: user.id, decidedAt: new Date(), decisionNote: note } })
    await audit(tx, { userId: user.id, action: go ? 'THAM_DU_THAU' : 'KHONG_THAM_DU_THAU', entity: 'Tender', entityId: id })
  })
  revalidate(id)
  return { ok: go ? 'Đã quyết định tham dự' : 'Đã quyết định không tham dự' }
}

/** Bước 6, 7: bảo lãnh dự thầu, giá dự thầu, nộp hồ sơ (Giám đốc) */
export async function recordSubmission(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.decideTenders(user)) return { error: 'Giám đốc phê duyệt giá dự thầu và nộp hồ sơ' }
  const t = await visibleTender(user, id)
  if (t.status !== 'THAM_DU') return { error: 'Chỉ ghi nộp hồ sơ cho gói đã quyết định tham dự' }
  const bidPrice = money(fd, 'bidPrice')
  if (bidPrice === null || bidPrice <= 0) return { error: 'Nhập giá dự thầu đã phê duyệt' }
  const submittedAt = parseVnDateTime(str(fd, 'submittedAt'))
  if (!submittedAt) return { error: 'Nhập thời điểm nộp hồ sơ' }
  if (t.closingAt && submittedAt > t.closingAt) return { error: 'Thời điểm nộp sau giờ đóng thầu' }
  const submissionRef = str(fd, 'submissionRef')
  if (!submissionRef) return { error: 'Nhập số biên nhận nộp thầu' }
  const bidSecurityAmount = money(fd, 'bidSecurityAmount')
  const expiryRaw = str(fd, 'bidSecurityExpiry')
  const bidSecurityExpiry = parseDateOnly(expiryRaw)
  if (expiryRaw && !bidSecurityExpiry) return { error: 'Ngày hết hiệu lực bảo lãnh không hợp lệ' }
  await prisma.$transaction(async (tx) => {
    await tx.tender.update({
      where: { id },
      data: {
        bidPrice,
        submittedAt,
        submissionRef,
        bidSecurityAmount,
        bidSecurityBank: str(fd, 'bidSecurityBank'),
        bidSecurityRef: str(fd, 'bidSecurityRef'),
        bidSecurityExpiry,
        status: 'DA_NOP',
      },
    })
    await audit(tx, { userId: user.id, action: 'NOP_HO_SO_THAU', entity: 'Tender', entityId: id, detail: String(bidPrice) })
  })
  revalidate(id)
  return { ok: 'Đã ghi nộp hồ sơ dự thầu' }
}

/** Bước 8 - 10: kết quả, bảo lãnh thực hiện hợp đồng, hợp đồng, rút kinh nghiệm */
export async function recordResult(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.trackTenders(user)) return { error: 'Chỉ Giám đốc, Phòng Kinh doanh ghi kết quả' }
  const t = await visibleTender(user, id)
  const result = str(fd, 'result')
  if (result !== 'TRUNG_THAU' && result !== 'KHONG_TRUNG' && result !== 'HUY') return { error: 'Chọn kết quả' }
  if (result !== 'HUY' && t.status !== 'DA_NOP' && t.status !== 'TRUNG_THAU' && t.status !== 'KHONG_TRUNG') return { error: 'Chưa ghi nộp hồ sơ dự thầu' }
  const resultDate = parseDateOnly(str(fd, 'resultDate'))
  if (!resultDate) return { error: 'Nhập ngày có kết quả' }
  const contractId = str(fd, 'contractId')
  if (contractId && result !== 'TRUNG_THAU') return { error: 'Chỉ gắn hợp đồng khi trúng thầu' }
  const perfRaw = str(fd, 'perfSecurityExpiry')
  const perfSecurityExpiry = parseDateOnly(perfRaw)
  if (perfRaw && !perfSecurityExpiry) return { error: 'Ngày hết hiệu lực bảo lãnh thực hiện hợp đồng không hợp lệ' }
  await prisma.$transaction(async (tx) => {
    await tx.tender.update({
      where: { id },
      data: {
        status: result,
        resultDate,
        winnerName: str(fd, 'winnerName'),
        winnerPrice: money(fd, 'winnerPrice'),
        perfSecurityAmount: money(fd, 'perfSecurityAmount'),
        perfSecurityExpiry,
        contractId,
        lessons: str(fd, 'lessons'),
      },
    })
    await audit(tx, { userId: user.id, action: 'KET_QUA_THAU', entity: 'Tender', entityId: id, detail: result })
  })
  revalidate(id)
  return { ok: 'Đã ghi kết quả gói thầu' }
}
