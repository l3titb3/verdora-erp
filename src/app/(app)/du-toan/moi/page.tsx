import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { prisma } from '@/lib/db'
import { getCompany } from '@/lib/settings'
import { Card, Notice, PageHeader } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { EstimateFields } from '@/components/estimate-fields'
import { Field, Textarea } from '@/components/form'
import { estimateFormOptions } from '@/lib/queries/estimate'
import { todayVN } from '@/lib/rules/dates'
import { createEstimate } from '../actions'

export const metadata = { title: 'Lập dự toán' }

/** Mở từ hợp đồng hoặc cơ hội (?contractId=, ?opportunityId=): điền sẵn liên kết và tên công trình */
export default async function NewEstimatePage({ searchParams }: { searchParams: Promise<{ contractId?: string; opportunityId?: string }> }) {
  const user = await requireUser()
  if (!can.estimate(user)) redirect('/du-toan')
  const sp = await searchParams
  const [company, opts] = await Promise.all([getCompany(), estimateFormOptions(user)])
  const contractId = opts.contracts.some((c) => c.id === sp.contractId) ? sp.contractId! : null
  const opportunityId = opts.opportunities.some((o) => o.id === sp.opportunityId) ? sp.opportunityId! : null
  const contract = contractId ? await prisma.contract.findUnique({ where: { id: contractId }, select: { title: true, quote: { select: { opportunityId: true } } } }) : null
  const opportunity = opportunityId ? await prisma.opportunity.findUnique({ where: { id: opportunityId }, select: { title: true } }) : null
  const title = contract?.title ?? opportunity?.title ?? ''
  const linkedOpportunity = opportunityId ?? (contract?.quote?.opportunityId && opts.opportunities.some((o) => o.id === contract.quote!.opportunityId) ? contract.quote.opportunityId : null)
  return (
    <>
      <PageHeader title="Lập dự toán theo định mức" back={{ href: '/du-toan', label: 'Dự toán' }} description="Bước 1: thông tin chung và bảng giá áp dụng. Sau khi lưu, thêm công tác theo mã định mức, báo giá nhà cung cấp hoặc mẫu cấu kiện cây xanh cho từng hạng mục." />
      {!opts.tables.length && (
        <div className="mb-4">
          <Notice>Chưa có bảng giá nào được Giám đốc duyệt. Dự toán vẫn lưu được nhưng các dòng định mức sẽ thiếu giá. Nhập bảng giá tại Định mức, bảng giá.</Notice>
        </div>
      )}
      <Card>
        <ActionForm action={createEstimate} submitLabel="Lưu và thêm công tác">
          <EstimateFields d={{ estimateDate: todayVN(), vatRate: company.defaultVatRate, title, contractId, opportunityId: linkedOpportunity }} {...opts} />
          <div className="mt-4">
            <Field label="Các hạng mục (mỗi dòng một hạng mục)" hint="Ví dụ: Tuyến N1 (gồm đảo vòng xoay) / Tuyến D2. Có thể bỏ trống, thêm sau tại màn hình Dự toán hạng mục.">
              <Textarea name="items" rows={3} />
            </Field>
          </div>
        </ActionForm>
      </Card>
    </>
  )
}
