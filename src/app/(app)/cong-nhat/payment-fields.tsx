import { Checkbox, Field, FormGrid, Input, Select, Textarea } from '@/components/form'
import { toInputDate } from '@/lib/rules/dates'
import { formatVnd } from '@/lib/rules/money'
import { CASUAL_KIND_LABEL, CASUAL_KINDS, type CasualPolicy, minDayRate } from '@/lib/rules/casual'

type Payment = {
  workerId: string
  kind: string
  contractId: string | null
  fromDate: Date
  toDate: Date
  description: string
  days: number | null
  dayRate: number | null
  quantity: number | null
  unit: string | null
  unitPrice: number | null
  inBudget: boolean
  note: string | null
}

/** Ô nhập của phiếu thanh toán tiền công nhật, khoán việc */
export function PaymentFields({
  workers,
  projects,
  policy,
  p,
}: {
  workers: Array<{ id: string; fullName: string }>
  projects: Array<{ id: string; label: string; budgetApproved: boolean }>
  policy: CasualPolicy
  p?: Payment
}) {
  const n = (v: number | null | undefined) => (v === null || v === undefined ? '' : v.toLocaleString('vi-VN'))
  return (
    <>
      <FormGrid>
        <Field label="Người làm" required>
          <Select name="workerId" defaultValue={p?.workerId ?? ''} placeholder="Chọn" options={workers.map((w) => ({ value: w.id, label: w.fullName }))} required />
        </Field>
        <Field label="Hình thức" required hint="Công nhật: Công ty chấm công, trả theo ngày công. Khoán việc: thanh toán theo khối lượng nghiệm thu, không chấm công.">
          <Select name="kind" defaultValue={p?.kind ?? 'CONG_NHAT'} options={CASUAL_KINDS.map((k) => ({ value: k, label: CASUAL_KIND_LABEL[k] }))} />
        </Field>
        <Field label="Công trình" hint="Phiếu gắn công trình được ghi vào chi phí nhân công khi Giám đốc duyệt">
          <Select name="contractId" defaultValue={p?.contractId ?? ''} placeholder="Không gắn công trình" options={projects.map((c) => ({ value: c.id, label: c.label }))} />
        </Field>
        <Field label="Nội dung công việc" required>
          <Input name="description" defaultValue={p?.description ?? ''} required />
        </Field>
        <Field label="Từ ngày" required>
          <Input name="fromDate" type="date" defaultValue={toInputDate(p?.fromDate)} required />
        </Field>
        <Field label="Đến ngày" required hint={`Công nhật: mỗi kỳ trả không quá ${policy.casualPayPeriodDays} ngày (02.4 Điều 7a.3)`}>
          <Input name="toDate" type="date" defaultValue={toInputDate(p?.toDate)} required />
        </Field>
      </FormGrid>
      <fieldset className="space-y-3">
        <legend className="mb-2 text-sm font-semibold text-brand">Công nhật</legend>
        <FormGrid>
          <Field label="Số ngày công thực tế" hint="Theo bảng chấm công">
            <Input name="days" inputMode="decimal" defaultValue={n(p?.days)} />
          </Field>
          <Field label="Đơn giá ngày công (đồng)" hint={`Không thấp hơn ${formatVnd(minDayRate(policy))} đồng (lương tối thiểu giờ x 8 giờ, 02.4 Điều 7.9)`}>
            <Input name="dayRate" inputMode="numeric" defaultValue={n(p?.dayRate)} />
          </Field>
        </FormGrid>
      </fieldset>
      <fieldset className="space-y-3">
        <legend className="mb-2 text-sm font-semibold text-brand">Khoán việc</legend>
        <FormGrid>
          <Field label="Khối lượng nghiệm thu" hint="Theo biên bản nghiệm thu khối lượng">
            <Input name="quantity" inputMode="decimal" defaultValue={n(p?.quantity)} />
          </Field>
          <Field label="Đơn vị tính">
            <Input name="unit" defaultValue={p?.unit ?? ''} placeholder="m2, cây, công trình..." />
          </Field>
          <Field label="Đơn giá khoán (đồng)" hint="Theo Bảng đơn giá khoán do Giám đốc ban hành (02.4 Điều 7a.2)">
            <Input name="unitPrice" inputMode="numeric" defaultValue={n(p?.unitPrice)} />
          </Field>
        </FormGrid>
      </fieldset>
      <Checkbox name="inBudget" defaultChecked={p?.inBudget ?? true} label="Thuộc dự toán công trình đã duyệt" />
      <Field label="Ghi chú">
        <Textarea name="note" rows={2} defaultValue={p?.note ?? ''} />
      </Field>
    </>
  )
}
