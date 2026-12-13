import { cache } from 'react'
import { prisma } from './db'
import type { ApprovalSettings } from './rules/approval'

export const getCompany = cache(async () => {
  const company = await prisma.companySetting.findUnique({ where: { id: 1 } })
  if (!company) throw new Error('Chưa khởi tạo thông tin công ty. Chạy: npm run db:seed')
  return company
})

/**
 * Tham số phê duyệt: ngưỡng tại Thiết lập > Thông tin công ty, kèm việc đã bổ nhiệm PGĐ Kinh doanh hay chưa.
 * Chưa bổ nhiệm (không có tài khoản PGĐ Kinh doanh đang hoạt động): Giám đốc duyệt báo giá, ký hợp đồng.
 */
export const getApprovalSettings = cache(async (): Promise<ApprovalSettings & Awaited<ReturnType<typeof getCompany>>> => {
  const [company, pgd] = await Promise.all([getCompany(), prisma.user.count({ where: { role: 'PGD_KINH_DOANH', active: true } })])
  return { ...company, hasPgdKinhDoanh: pgd > 0 }
})
