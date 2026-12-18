import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { getCompany } from '@/lib/settings'
import { Card, Notice, PageHeader } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { EstimateFields } from '@/components/estimate-fields'
import { estimateFormOptions } from '@/lib/queries/estimate'
import { todayVN } from '@/lib/rules/dates'
import { createEstimate } from '../actions'

export const metadata = { title: 'Lập dự toán' }

export default async function NewEstimatePage() {
  const user = await requireUser()
  if (!can.estimate(user)) redirect('/du-toan')
  const [company, opts] = await Promise.all([getCompany(), estimateFormOptions(user)])
  return (
    <>
      <PageHeader title="Lập dự toán theo định mức" back={{ href: '/du-toan', label: 'Dự toán' }} description="Bước 1: thông tin chung và bảng giá áp dụng. Sau khi lưu, thêm công tác theo mã định mức hoặc theo báo giá nhà cung cấp." />
      {!opts.tables.length && (
        <div className="mb-4">
          <Notice>Chưa có bảng giá nào được Giám đốc duyệt. Dự toán vẫn lưu được nhưng các dòng định mức sẽ thiếu giá. Nhập bảng giá tại Định mức, bảng giá.</Notice>
        </div>
      )}
      <Card>
        <ActionForm action={createEstimate} submitLabel="Lưu và thêm công tác">
          <EstimateFields d={{ estimateDate: todayVN(), vatRate: company.defaultVatRate }} {...opts} />
        </ActionForm>
      </Card>
    </>
  )
}
