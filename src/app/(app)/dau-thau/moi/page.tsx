import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can, customerScope } from '@/lib/permissions'
import { Card, Notice, PageHeader } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { TenderFields } from '@/components/tender-fields'
import { salesPeople } from '@/lib/queries/access'
import { createTender } from '../actions'

export const metadata = { title: 'Gói thầu mới' }

export default async function NewTenderPage() {
  const user = await requireUser()
  if (!can.trackTenders(user)) redirect('/dau-thau')
  const [customers, segments, owners] = await Promise.all([
    prisma.customer.findMany({ where: { AND: [customerScope(user), { status: { not: 'NGUNG' } }] }, orderBy: { name: 'asc' }, select: { id: true, name: true, code: true } }),
    prisma.segment.findMany({ orderBy: { sortOrder: 'asc' }, select: { id: true, name: true } }),
    salesPeople(),
  ])
  return (
    <>
      <PageHeader title="Ghi gói thầu vào sổ theo dõi" back={{ href: '/dau-thau', label: 'Theo dõi đấu thầu' }} description="QT-KD-02 bước 1: ghi gói thầu phù hợp ngành nghề, năng lực ngay khi phát hiện." />
      <div className="mb-4">
        <Notice tone="indigo">
          Khi chưa có báo cáo tài chính năm và hợp đồng tương tự, Công ty ưu tiên gói thầu quy mô nhỏ, chào hàng cạnh tranh, chỉ định thầu, đặt hàng dịch vụ công ích của UBND cấp xã; liên danh hoặc làm thầu phụ cho nhà thầu có năng lực để tích lũy hợp đồng tương tự (QT-KD-02 mục 4).
        </Notice>
      </div>
      <Card>
        <ActionForm action={createTender} submitLabel="Lưu gói thầu">
          <TenderFields customers={customers} segments={segments} owners={owners} />
        </ActionForm>
      </Card>
    </>
  )
}
