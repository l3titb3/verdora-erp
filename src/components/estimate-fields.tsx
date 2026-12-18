import { Field, FormGrid, Input, Select, Textarea } from '@/components/form'
import { toInputDate } from '@/lib/rules/dates'
import { VAT_RATES } from '@/lib/labels'
import { formatDate } from '@/lib/rules/dates'

type Table = { id: string; name: string; kind: string; region: string | null; effectiveDate: Date; isTest: boolean }
type Option = { id: string; label: string }

export type EstimateDefaults = {
  title?: string
  item?: string | null
  location?: string | null
  region?: string | null
  estimateDate?: Date
  vatRate?: number
  opportunityId?: string | null
  contractId?: string | null
  laborTableId?: string | null
  machineTableId?: string | null
  materialTableId?: string | null
  note?: string | null
}

function tableOptions(tables: Table[], kind: string) {
  return tables
    .filter((t) => t.kind === kind)
    .map((t) => ({ value: t.id, label: `${t.name}${t.region ? ` (${t.region})` : ''} · áp dụng ${formatDate(t.effectiveDate)}${t.isTest ? ' · THỬ NGHIỆM' : ''}` }))
}

/** Thông tin chung của dự toán: công trình, ngày lập, bảng giá áp dụng */
export function EstimateFields({ d, tables, opportunities, contracts }: { d: EstimateDefaults; tables: Table[]; opportunities: Option[]; contracts: Option[] }) {
  return (
    <FormGrid>
      <Field label="Tên công trình" required className="sm:col-span-2"><Input name="title" defaultValue={d.title ?? ''} required /></Field>
      <Field label="Hạng mục"><Input name="item" defaultValue={d.item ?? ''} /></Field>
      <Field label="Địa điểm xây dựng"><Input name="location" defaultValue={d.location ?? ''} /></Field>
      <Field label="Khu vực" hint="Theo QĐ 646/QĐ-SXD: KV2, KV3, KV4"><Input name="region" defaultValue={d.region ?? ''} /></Field>
      <Field label="Ngày lập" required><Input type="date" name="estimateDate" defaultValue={toInputDate(d.estimateDate)} required /></Field>
      <Field label="Thuế suất GTGT (%)" required>
        <Select name="vatRate" defaultValue={String(d.vatRate ?? 8)} options={VAT_RATES.map((v) => ({ value: String(v), label: `${v}%` }))} />
      </Field>
      <Field label="Cơ hội bán hàng" hint="Cần để lập báo giá từ dự toán">
        <Select name="opportunityId" defaultValue={d.opportunityId ?? ''} placeholder="Không gắn" options={opportunities.map((o) => ({ value: o.id, label: o.label }))} />
      </Field>
      <Field label="Hợp đồng" hint="Cần để đổ chi phí vào dự toán công trình">
        <Select name="contractId" defaultValue={d.contractId ?? ''} placeholder="Không gắn" options={contracts.map((o) => ({ value: o.id, label: o.label }))} />
      </Field>
      <Field label="Bảng giá nhân công"><Select name="laborTableId" defaultValue={d.laborTableId ?? ''} placeholder="Chưa chọn" options={tableOptions(tables, 'NHAN_CONG')} /></Field>
      <Field label="Bảng giá ca máy"><Select name="machineTableId" defaultValue={d.machineTableId ?? ''} placeholder="Chưa chọn" options={tableOptions(tables, 'CA_MAY')} /></Field>
      <Field label="Bảng giá vật liệu"><Select name="materialTableId" defaultValue={d.materialTableId ?? ''} placeholder="Chưa chọn" options={tableOptions(tables, 'VAT_LIEU')} /></Field>
      <Field label="Ghi chú" className="sm:col-span-2"><Textarea name="note" defaultValue={d.note ?? ''} rows={2} /></Field>
    </FormGrid>
  )
}
