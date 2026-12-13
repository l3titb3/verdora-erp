import type { Tender, TenderStatus } from '@prisma/client'
import type { Tone } from '@/components/ui'
import { Checkbox, Field, FormGrid, Input, Select } from '@/components/form'
import { toInputDate } from '@/lib/rules/dates'
import { TENDER_METHOD_LABEL, toVnDateTimeInput } from '@/lib/rules/tender'

export const TENDER_STATUS_TONE: Record<TenderStatus, Tone> = {
  THEO_DOI: 'blue',
  THAM_DU: 'indigo',
  KHONG_THAM_DU: 'gray',
  DA_NOP: 'orange',
  TRUNG_THAU: 'green',
  KHONG_TRUNG: 'gray',
  HUY: 'gray',
}

type Option = { id: string; name: string }

/** Thông tin gói thầu ghi vào Sổ theo dõi gói thầu (QT-KD-02 bước 1) */
export function TenderFields({
  tender,
  customers,
  segments,
  owners,
}: {
  tender?: Tender
  customers: Array<Option & { code: string }>
  segments: Option[]
  owners: Option[]
}) {
  return (
    <>
      <FormGrid>
        <Field label="Tên gói thầu" required><Input name="name" defaultValue={tender?.name ?? ''} required /></Field>
        <Field label="Bên mời thầu" required><Input name="inviter" defaultValue={tender?.inviter ?? ''} required /></Field>
        <Field label="Chủ đầu tư" hint="Ghi khi khác bên mời thầu"><Input name="investor" defaultValue={tender?.investor ?? ''} /></Field>
        <Field label="Khách hàng trong danh mục">
          <Select name="customerId" defaultValue={tender?.customerId ?? ''} placeholder="Chưa có trong danh mục" options={customers.map((c) => ({ value: c.id, label: `${c.code} · ${c.name}` }))} />
        </Field>
        <Field label="Mảng kinh doanh" required>
          <Select name="segmentId" required defaultValue={tender?.segmentId ?? ''} placeholder="Chọn mảng" options={segments.map((s) => ({ value: s.id, label: s.name }))} />
        </Field>
        <Field label="Hình thức lựa chọn nhà thầu" required>
          <Select name="method" required defaultValue={tender?.method ?? ''} placeholder="Chọn" options={Object.entries(TENDER_METHOD_LABEL).map(([value, label]) => ({ value, label }))} />
        </Field>
        <Field label="Số thông báo mời thầu, mã gói thầu"><Input name="noticeNo" defaultValue={tender?.noticeNo ?? ''} /></Field>
        <Field label="Đường dẫn thông báo"><Input name="link" type="url" defaultValue={tender?.link ?? ''} /></Field>
        <Field label="Giá gói thầu (đồng)"><Input name="packageValue" inputMode="numeric" defaultValue={tender?.packageValue != null ? String(tender.packageValue) : ''} /></Field>
        <Field label="Ngày phát hành hồ sơ mời thầu" hint="Đánh giá sơ bộ trong 02 ngày từ ngày này (bước 2)">
          <Input name="issuedDate" type="date" defaultValue={toInputDate(tender?.issuedDate)} />
        </Field>
        <Field label="Thời điểm đóng thầu (giờ Việt Nam)" hint="Hoàn thành hồ sơ trước đóng thầu tối thiểu 01 ngày (bước 5)">
          <Input name="closingAt" type="datetime-local" defaultValue={toVnDateTimeInput(tender?.closingAt)} />
        </Field>
        <Field label="Người phụ trách">
          <Select name="ownerId" defaultValue={tender?.ownerId ?? ''} placeholder="Người lập" options={owners.map((o) => ({ value: o.id, label: o.name }))} />
        </Field>
      </FormGrid>
      <div className="flex flex-col gap-2">
        <Checkbox name="stateFunded" defaultChecked={tender?.stateFunded ?? false} label="Gói thầu sử dụng vốn nhà nước, dịch vụ công ích (không áp sàn chung; không chi môi giới ngoài)" />
        <Checkbox name="eProcurement" defaultChecked={tender?.eProcurement ?? true} label="Đấu thầu qua Hệ thống mạng đấu thầu quốc gia" />
      </div>
    </>
  )
}
