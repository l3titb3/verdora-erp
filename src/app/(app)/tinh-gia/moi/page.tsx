import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { getCompany } from '@/lib/settings'
import { Card, Notice, PageHeader } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { QuickPriceFields } from '@/components/quick-price-fields'
import { quickPriceFormOptions } from '@/lib/queries/quick-price'
import { todayVN } from '@/lib/rules/dates'
import { createQuickPrice } from '../actions'

export const metadata = { title: 'Lập phiếu tính giá nhanh' }

export default async function NewQuickPricePage() {
  const user = await requireUser()
  if (!can.quickPrice(user)) redirect('/tinh-gia')
  const [company, opts] = await Promise.all([getCompany(), quickPriceFormOptions(user)])
  return (
    <>
      <PageHeader
        title="Lập phiếu tính giá nhanh"
        back={{ href: '/tinh-gia', label: 'Tính giá nhanh' }}
        description="Bước 1: thông tin chung. Sau khi lưu, nhập các khoản chi phí sơ bộ (cây, vật tư, nhân công, vận chuyển, máy, chi phí khác); phần mềm tự tính giá vốn, giá sàn, giá khuyến nghị và cảnh báo."
      />
      <div className="mb-4">
        <Notice tone="indigo">Mọi số liệu do người lập nhập tay. Phần mềm không tự điền đơn giá, tỷ lệ hao hụt hay dự phòng; chỉ áp các tỷ lệ đã có trong quy chế (biên lợi nhuận, chi phí chung, môi giới, bảo hành).</Notice>
      </div>
      <Card>
        <ActionForm action={createQuickPrice} submitLabel="Lưu và nhập chi phí">
          <QuickPriceFields d={{ priceDate: todayVN(), vatRate: company.defaultVatRate, level: 'MID' }} {...opts} />
        </ActionForm>
      </Card>
    </>
  )
}
