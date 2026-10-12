import type { BrokerRegistration, Prisma, User } from '@prisma/client'
import { prisma } from '../db'
import type { SessionUser } from '../auth'
import { getCompany } from '../settings'
import { brokerEntitlement, brokerFeeForApproval, brokerQuote, canApprovePayout, canConfirmRegistration, needsChairApproval, type BrokerParty } from '../rules/brokerage'

type RegistrationWithUser = BrokerRegistration & { user: Pick<User, 'id' | 'role' | 'isChairman'> | null }

export function brokerParty(r: RegistrationWithUser): BrokerParty {
  return { kind: r.kind, userId: r.userId, userRole: r.user?.role ?? null, userIsChairman: r.user?.isChairman ?? false }
}

/** Chi phí môi giới, biên sau môi giới, biên LNĐG của một báo giá theo phiếu BM-KD-13 của cơ hội */
export async function computeQuoteBroker(input: { subtotal: number; costTotal: number; isRenewal: boolean; segmentId: string; opportunityId: string | null }) {
  const [company, segment, registration] = await Promise.all([
    getCompany(),
    prisma.segment.findUniqueOrThrow({ where: { id: input.segmentId } }),
    input.opportunityId ? prisma.brokerRegistration.findUnique({ where: { opportunityId: input.opportunityId } }) : null,
  ])
  const result = brokerQuote({ subtotal: input.subtotal, costTotal: input.costTotal, isRenewal: input.isRenewal, hasBroker: !!registration }, segment, company)
  return { result, segment, registration }
}

/** Tình hình chi môi giới của một hợp đồng (QC-KD-01 Điều 6) */
export async function contractBrokerStatus(contractId: string) {
  const [company, contract] = await Promise.all([
    getCompany(),
    prisma.contract.findUniqueOrThrow({
      where: { id: contractId },
      include: {
        brokerRegistration: {
          include: { user: { select: { id: true, name: true, role: true, isChairman: true } }, opportunity: { select: { expectedValue: true, segment: true } } },
        },
        receivables: { select: { amount: true, paidAmount: true, isAdvance: true } },
        brokerPayouts: {
          orderBy: { requestedAt: 'asc' },
          include: { requestedBy: { select: { name: true } }, approvedBy: { select: { name: true } } },
        },
      },
    }),
  ])
  const deposit = contract.receivables.filter((r) => r.isAdvance).reduce((s, r) => s + r.paidAmount, 0)
  const collected = contract.receivables.reduce((s, r) => s + r.paidAmount, 0)
  const { first, entitled } = brokerEntitlement({ fee: contract.brokerFee, contractTotal: contract.total, deposit, collected }, company)
  const active = contract.brokerPayouts.filter((p) => p.status !== 'HUY')
  const requested = active.reduce((s, p) => s + p.amount, 0)
  const paid = active.filter((p) => p.status === 'DA_CHI').reduce((s, p) => s + p.amount, 0)
  const r = contract.brokerRegistration
  const chairNeeded = !!r && needsChairApproval(r.kind, brokerFeeForApproval(r.opportunity.segment, r.opportunity.expectedValue, [contract.brokerFee]), company)
  const chairMissing = chairNeeded && !r?.chairApprovedAt
  return { company, contract, registration: r, deposit, collected, first, entitled, requested, paid, available: Math.max(0, entitled - requested), chairMissing }
}

/** Phiếu BM-KD-13 chờ người dùng xác nhận / chấp thuận */
export async function registrationsAwaiting(user: SessionUser) {
  if (user.role !== 'GIAM_DOC' && !user.isChairman) return []
  const company = await getCompany()
  const rows = await prisma.brokerRegistration.findMany({
    where: { OR: [{ confirmedAt: null }, { kind: 'BEN_NGOAI', chairApprovedAt: null }] },
    include: {
      user: { select: { id: true, role: true, isChairman: true } },
      opportunity: { select: { expectedValue: true, segment: true } },
      contracts: { where: { status: { not: 'HUY' } }, select: { brokerFee: true } },
    },
  })
  return rows.filter((r) => {
    const party = brokerParty(r)
    if (!r.confirmedAt && canConfirmRegistration(user, party)) return true
    if (!r.chairApprovedAt && user.isChairman) {
      return needsChairApproval(r.kind, brokerFeeForApproval(r.opportunity.segment, r.opportunity.expectedValue, r.contracts.map((c) => c.brokerFee)), company)
    }
    return false
  })
}

/** Khoản chi môi giới chờ người dùng duyệt (Giám đốc, CT HĐTV) hoặc chờ ghi chuyển khoản (kế toán) */
export async function payoutsAwaiting(user: SessionUser) {
  if (user.role === 'KE_TOAN') return prisma.brokerPayout.findMany({ where: { status: 'DA_DUYET' }, select: { id: true } })
  if (user.role !== 'GIAM_DOC' && !user.isChairman) return []
  const rows = await prisma.brokerPayout.findMany({
    where: { status: 'DE_NGHI' },
    include: { contract: { include: { brokerRegistration: { include: { user: { select: { id: true, role: true, isChairman: true } } } } } } },
  })
  return rows.filter((p) => p.contract.brokerRegistration && canApprovePayout(user, brokerParty(p.contract.brokerRegistration)))
}

export const registrationInclude = {
  user: { select: { id: true, name: true, title: true, role: true, isChairman: true } },
  confirmedBy: { select: { name: true } },
  chairApprovedBy: { select: { name: true } },
} satisfies Prisma.BrokerRegistrationInclude
