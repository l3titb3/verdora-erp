import { prisma } from '@/lib/db'
import { requireUser } from '@/lib/auth'
import { visibleContract } from '@/lib/queries/access'
import { getCompany } from '@/lib/settings'

/** Dữ liệu chung cho các biên bản in từ hợp đồng (BM-KD-04 đến BM-KD-10): hợp đồng, khách hàng, hạng mục của báo giá gốc */
export async function contractForPrint(id: string) {
  const user = await requireUser()
  await visibleContract(user, id)
  const [company, contract] = await Promise.all([
    getCompany(),
    prisma.contract.findUniqueOrThrow({
      where: { id },
      include: {
        customer: true,
        quote: { include: { lines: { orderBy: { sortOrder: 'asc' } }, opportunity: { include: { survey: true } } } },
        receivables: { select: { amount: true, paidAmount: true } },
      },
    }),
  ])
  return { company, contract, lines: contract.quote?.lines ?? [] }
}

/** Tên công trình in trên biên bản: tên hợp đồng, kèm mã công trình nếu có */
export function projectLabel(c: { title: string; projectCode: string | null }) {
  return c.projectCode ? `${c.title} (mã ${c.projectCode})` : c.title
}

/** Số lượng in trên biểu mẫu: bỏ phần thập phân thừa */
export function qty(n: number) {
  return n.toLocaleString('vi-VN', { maximumFractionDigits: 2 })
}
