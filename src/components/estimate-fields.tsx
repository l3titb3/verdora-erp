import Link from 'next/link'
import type { ReactNode } from 'react'
import { Field, FormGrid, Input, Select, Textarea } from '@/components/form'
import { toInputDate } from '@/lib/rules/dates'
import { VAT_RATES } from '@/lib/labels'
import { formatDate } from '@/lib/rules/dates'

type Table = { id: string; name: string; kind: string; region: string | null; effectiveDate: Date; isTest: boolean }
type Option = { id: string; label: string }

export type EstimateDefaults = {
  title?: string
  projectName?: string | null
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

const link = (href: string, text: string) => (
  <Link className="text-brand underline" href={href}>
    {text}
  </Link>
)

/** Danh sách trống: chỉ chỗ nhập dữ liệu nguồn (bảng giá, cơ hội, hợp đồng không nhập tay tại đây) */
function emptyHint(count: number, normal: ReactNode, empty: ReactNode): ReactNode {
  return count > 0 ? normal : <span className="text-orange-700">{empty}</span>
}

/** Thông tin chung của dự toán: công trình, ngày lập, bảng giá áp dụng */
export function EstimateFields({ d, tables, opportunities, contracts }: { d: EstimateDefaults; tables: Table[]; opportunities: Option[]; contracts: Option[] }) {
  const tableHint = (kind: string, label: string) =>
    emptyHint(tableOptions(tables, kind).length, undefined, <>Chưa có bảng giá {label} đã duyệt. Lập và duyệt tại {link('/du-toan/danh-muc?tab=bang-gia', 'Định mức, bảng giá')}; có thể bỏ trống.</>)
  return (
    <FormGrid>
      <Field label="Dự án" hint="Tầng trên cùng: Dự án > Công trình > Hạng mục; có thể bỏ trống"><Input name="projectName" defaultValue={d.projectName ?? ''} /></Field>
      <Field label="Tên công trình" required><Input name="title" defaultValue={d.title ?? ''} required /></Field>
      <Field label="Địa điểm xây dựng"><Input name="location" defaultValue={d.location ?? ''} /></Field>
      <Field label="Khu vực" hint="Theo QĐ 646/QĐ-SXD: KV2, KV3, KV4"><Input name="region" defaultValue={d.region ?? ''} /></Field>
      <Field label="Ngày lập" required><Input type="date" name="estimateDate" defaultValue={toInputDate(d.estimateDate)} required /></Field>
      <Field label="Thuế suất GTGT (%)" required>
        <Select name="vatRate" defaultValue={String(d.vatRate ?? 8)} options={VAT_RATES.map((v) => ({ value: String(v), label: `${v}%` }))} />
      </Field>
      <Field label="Cơ hội bán hàng" hint={emptyHint(opportunities.length, 'Cần để lập báo giá từ dự toán', <>Chưa có cơ hội bán hàng. Tạo tại {link('/co-hoi', 'Cơ hội bán hàng')}; có thể bỏ trống.</>)}>
        <Select name="opportunityId" defaultValue={d.opportunityId ?? ''} placeholder="Không gắn" options={opportunities.map((o) => ({ value: o.id, label: o.label }))} />
      </Field>
      <Field label="Hợp đồng" hint={emptyHint(contracts.length, 'Cần để đổ chi phí vào dự toán công trình', <>Chưa có hợp đồng. Hợp đồng lập từ báo giá đã duyệt; có thể bỏ trống.</>)}>
        <Select name="contractId" defaultValue={d.contractId ?? ''} placeholder="Không gắn" options={contracts.map((o) => ({ value: o.id, label: o.label }))} />
      </Field>
      <Field label="Bảng giá nhân công" hint={tableHint('NHAN_CONG', 'nhân công')}><Select name="laborTableId" defaultValue={d.laborTableId ?? ''} placeholder="Chưa chọn" options={tableOptions(tables, 'NHAN_CONG')} /></Field>
      <Field label="Bảng giá ca máy" hint={tableHint('CA_MAY', 'ca máy')}><Select name="machineTableId" defaultValue={d.machineTableId ?? ''} placeholder="Chưa chọn" options={tableOptions(tables, 'CA_MAY')} /></Field>
      <Field label="Bảng giá vật liệu" hint={tableHint('VAT_LIEU', 'vật liệu')}><Select name="materialTableId" defaultValue={d.materialTableId ?? ''} placeholder="Chưa chọn" options={tableOptions(tables, 'VAT_LIEU')} /></Field>
      <Field label="Ghi chú" className="sm:col-span-2"><Textarea name="note" defaultValue={d.note ?? ''} rows={2} /></Field>
    </FormGrid>
  )
}
