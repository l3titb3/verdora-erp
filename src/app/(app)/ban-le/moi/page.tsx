import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { getCompany } from '@/lib/settings'
import { Card, Notice, PageHeader } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Checkbox, Field, FormGrid, Input, Select } from '@/components/form'
import { RetailLines } from '@/components/retail-lines'
import { PAYMENT_METHOD_LABEL, RETAIL_CHANNEL_LABEL, VAT_RATES } from '@/lib/labels'
import { toInputDate, todayVN } from '@/lib/rules/dates'
import { suggestWarrantyGroup, warrantyDaysFor, WARRANTY_GROUP_LABEL } from '@/lib/rules/retail'
import type { RetailWarrantyGroup } from '@prisma/client'
import { createRetailOrder } from '../actions'

export const metadata = { title: 'Bán lẻ' }

export default async function NewRetailOrderPage() {
  const user = await requireUser()
  if (!can.sellRetail(user)) redirect('/ban-le')
  const [company, products] = await Promise.all([
    getCompany(),
    prisma.product.findMany({ where: { active: true, group: { not: 'DV' } }, orderBy: [{ group: 'asc' }, { name: 'asc' }] }),
  ])
  const groups = (Object.keys(WARRANTY_GROUP_LABEL) as RetailWarrantyGroup[]).map((g) => {
    const days = warrantyDaysFor(g, company)
    return { value: g, label: `${WARRANTY_GROUP_LABEL[g]}: ${days ? `bảo hành ${days} ngày` : g === 'CHAU_VAT_TU' ? 'theo nhà sản xuất' : 'không bảo hành sống lâu dài'}` }
  })

  return (
    <>
      <PageHeader title="Bán lẻ cho khách cá nhân" back={{ href: '/ban-le', label: 'Bán lẻ' }} description="Chính sách QC-KD-02: lập khi giao hàng; cấp số Phiếu bảo hành cây giao kèm hàng." />
      <div className="mb-4">
        <Notice tone="indigo">
          Trước khi thanh toán, thông báo cho khách: sản phẩm đã mua không đổi, trả, hoàn tiền vì lý do của khách hàng (Điều 5.1). Nhận chuyển khoản vào tài khoản của Công ty, không nhận vào tài khoản cá nhân của nhân viên (Điều 3.2).
          Đơn của tổ chức từ {company.retailOrderMax.toLocaleString('vi-VN')} đồng (chưa VAT) ký hợp đồng mua bán Mẫu 03.1 (Điều 1.2).
        </Notice>
      </div>
      <Card>
        <ActionForm action={createRetailOrder} submitLabel="Lưu đơn và cấp Phiếu bảo hành">
          <FormGrid>
            <Field label="Ngày giao hàng" required><Input name="deliveryDate" type="date" defaultValue={toInputDate(todayVN())} required /></Field>
            <Field label="Kênh bán" required><Select name="channel" required placeholder="Chọn kênh" options={Object.entries(RETAIL_CHANNEL_LABEL).map(([value, label]) => ({ value, label }))} /></Field>
            <Field label="Tên khách hàng" required><Input name="customerName" required /></Field>
            <Field label="Số điện thoại" required><Input name="phone" inputMode="tel" required /></Field>
            <Field label="Địa chỉ giao hàng"><Input name="address" /></Field>
            <Field label="Hình thức thanh toán" required hint="Thu tiền khi giao (COD) chọn Tiền mặt"><Select name="paymentMethod" required placeholder="Chọn" options={Object.entries(PAYMENT_METHOD_LABEL).map(([value, label]) => ({ value, label }))} /></Field>
            <Field label="Thuế suất GTGT (%)"><Select name="vatRate" defaultValue={String(company.defaultVatRate)} options={VAT_RATES.map((v) => ({ value: String(v), label: `${v}%` }))} /></Field>
            <Field label="Số hóa đơn điện tử" hint="Lập hóa đơn cho mọi lần bán, kể cả khách không lấy (Điều 2.3); có thể ghi sau"><Input name="invoiceNo" /></Field>
          </FormGrid>
          <div className="flex flex-col gap-2">
            <Checkbox name="organization" label="Khách là tổ chức mua cây Tết, khai trương, quà tặng (Điều 1.2)" />
            <Checkbox name="marketingConsent" label="Khách đồng ý nhận thông tin khuyến mại (Phụ lục 01)" />
          </div>
          <h3 className="text-sm font-semibold text-ink">Cây, sản phẩm</h3>
          <RetailLines
            groups={groups}
            products={products.map((p) => ({ id: p.id, label: `${p.code} · ${p.name}${p.spec ? ` (${p.spec})` : ''}`, name: p.name, spec: p.spec ?? '', unit: p.unit, price: p.listPrice, group: suggestWarrantyGroup(p.group) }))}
          />
          <h3 className="text-sm font-semibold text-ink">Hướng dẫn chăm sóc (in trên Phiếu bảo hành)</h3>
          <FormGrid>
            <Field label="Ánh sáng"><Input name="careLight" /></Field>
            <Field label="Tưới"><Input name="careWater" /></Field>
            <Field label="Bón phân"><Input name="careFertilizer" /></Field>
            <Field label="Lưu ý khác"><Input name="careNote" /></Field>
          </FormGrid>
          <Checkbox name="noReturnInformed" required label="Đã thông báo cho khách chính sách không đổi trả trước khi thanh toán" />
        </ActionForm>
      </Card>
    </>
  )
}
