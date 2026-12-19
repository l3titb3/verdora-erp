import Link from 'next/link'
import { Checkbox, Field, FormGrid, Input, Select, Textarea } from '@/components/form'
import { toInputDate } from '@/lib/rules/dates'
import { VAT_RATES } from '@/lib/labels'
import { QUICK_LEVELS, QUICK_LEVEL_LABEL } from '@/lib/rules/quick-price'

type Option = { id: string; label: string }
export type QuickSegmentOption = { id: string; name: string; targetMarginMin: number | null; targetMarginMax: number | null; floorMargin: number | null; contributionFloor: number | null }

export type QuickPriceDefaults = {
  title?: string
  location?: string | null
  priceDate?: Date
  segmentId?: string
  customerId?: string | null
  customerName?: string | null
  opportunityId?: string | null
  contingencyPct?: number
  hasBroker?: boolean
  isRenewal?: boolean
  warranty?: boolean
  vatRate?: number
  level?: string
  note?: string | null
}

function segmentLabel(s: QuickSegmentOption) {
  const parts: string[] = []
  if (s.targetMarginMin !== null && s.targetMarginMax !== null) parts.push(`biên mục tiêu ${s.targetMarginMin}-${s.targetMarginMax}%`)
  if (s.floorMargin !== null) parts.push(`sàn gộp ${s.floorMargin}%`)
  if (s.contributionFloor !== null) parts.push(`sàn LNĐG ${s.contributionFloor}%`)
  return `${s.name}${parts.length ? ` (${parts.join(', ')})` : ''}`
}

/** Thông tin chung của phiếu tính giá nhanh: mọi ô đều nhập tay hoặc chọn từ danh mục có sẵn; khách hàng, cơ hội không bắt buộc */
export function QuickPriceFields({ d, segments, customers, opportunities }: { d: QuickPriceDefaults; segments: QuickSegmentOption[]; customers: Option[]; opportunities: Option[] }) {
  return (
    <FormGrid>
      <Field label="Tên công trình, đơn hàng" required className="sm:col-span-2"><Input name="title" defaultValue={d.title ?? ''} required placeholder="Ví dụ: Trồng cây xanh dải phân cách đường N1" /></Field>
      <Field label="Địa điểm"><Input name="location" defaultValue={d.location ?? ''} /></Field>
      <Field label="Ngày lập" required><Input type="date" name="priceDate" defaultValue={toInputDate(d.priceDate)} required /></Field>
      <Field label="Mảng kinh doanh" required hint="Quyết định biên lợi nhuận mục tiêu, giá sàn và tỷ lệ môi giới theo QT-KD-01, QC-KD-01">
        <Select name="segmentId" defaultValue={d.segmentId ?? ''} placeholder="Chọn mảng" required options={segments.map((s) => ({ value: s.id, label: segmentLabel(s) }))} />
      </Field>
      <Field label="Mức giá khuyến nghị" hint="Chọn điểm trong khoảng biên lợi nhuận mục tiêu của mảng">
        <Select name="level" defaultValue={d.level ?? 'MID'} options={QUICK_LEVELS.map((l) => ({ value: l, label: `Biên lợi nhuận ${QUICK_LEVEL_LABEL[l]}` }))} />
      </Field>
      <Field label="Dự phòng phát sinh (%)" hint="Tính trên tổng chi phí trực tiếp. Người lập tự nhập theo mức rủi ro của công trình; để trống là 0%">
        <Input name="contingencyPct" inputMode="decimal" defaultValue={d.contingencyPct ? String(d.contingencyPct).replace('.', ',') : ''} placeholder="Ví dụ: 5" />
      </Field>
      <Field label="Thuế suất GTGT (%)" required>
        <Select name="vatRate" defaultValue={String(d.vatRate ?? 8)} options={VAT_RATES.map((v) => ({ value: String(v), label: `${v}%` }))} />
      </Field>
      <div className="flex flex-col gap-2 sm:col-span-2">
        <Checkbox name="warranty" defaultChecked={d.warranty ?? false} label="Có cam kết bảo hành cây (trích dự phòng bảo hành 3% theo 01.3)" />
        <Checkbox name="hasBroker" defaultChecked={d.hasBroker ?? false} label="Có người môi giới giới thiệu khách (trừ chi phí môi giới theo QC-KD-01 Điều 4)" />
        <Checkbox name="isRenewal" defaultChecked={d.isRenewal ?? false} label="Hợp đồng gia hạn, tái ký với khách cũ (áp tỷ lệ môi giới gia hạn)" />
      </div>
      <Field
        label="Khách hàng (không bắt buộc)"
        hint={
          customers.length ? 'Cần khi lập báo giá từ phiếu này' : (
            <span className="text-orange-700">
              Chưa có khách hàng. Ghi tên vào ô bên cạnh, hoặc tạo tại{' '}
              <Link className="text-brand underline" href="/khach-hang/moi">Khách hàng</Link> khi cần lập báo giá.
            </span>
          )
        }
      >
        <Select name="customerId" defaultValue={d.customerId ?? ''} placeholder="Chưa chọn" options={customers.map((c) => ({ value: c.id, label: c.label }))} />
      </Field>
      <Field label="Tên khách hàng (ghi tay)" hint="Dùng khi khách chưa có trong danh sách"><Input name="customerName" defaultValue={d.customerName ?? ''} /></Field>
      <Field label="Cơ hội bán hàng (không bắt buộc)" className="sm:col-span-2" hint={opportunities.length ? undefined : 'Chưa có cơ hội bán hàng; có thể bỏ trống.'}>
        <Select name="opportunityId" defaultValue={d.opportunityId ?? ''} placeholder="Không gắn" options={opportunities.map((o) => ({ value: o.id, label: o.label }))} />
      </Field>
      <Field label="Ghi chú" className="sm:col-span-2"><Textarea name="note" defaultValue={d.note ?? ''} rows={2} /></Field>
    </FormGrid>
  )
}
