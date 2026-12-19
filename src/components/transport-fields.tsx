import { Field, Input, Select } from '@/components/form'
import { TRANSPORT_METHOD_LABEL, TRANSPORT_METHODS, TRANSPORT_SECTION, type TransportParams } from '@/lib/rules/transport'

const dec = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n).replace('.', ','))

/**
 * Ô nhập thông số cước vận chuyển (Ken chốt 19/12/2026): mọi số do người lập nhập tay, phần mềm không điền sẵn
 * đơn giá cước, cự ly, loại xe.
 */
export function TransportFields({
  materials,
  value,
}: {
  materials: Array<{ code: string; name: string; unit: string; quantity: number }>
  value?: { params: TransportParams; unit: string; quantity: number; quantityNote: string | null; source: string | null; section: string | null }
}) {
  const p = value?.params
  return (
    <div className="space-y-2">
      <div className="grid gap-2 md:grid-cols-3">
        <Field label="Vật liệu trong bảng tổng hợp" hint="Để trống ô khối lượng thì lấy khối lượng vật liệu này x hệ số đổi">
          <Select
            name="sourceCode"
            defaultValue={p?.sourceCode ?? ''}
            placeholder="Không chọn (nhập khối lượng)"
            options={materials.map((m) => ({ value: m.code, label: `${m.code} - ${m.name}: ${m.quantity.toLocaleString('vi-VN', { maximumFractionDigits: 4 })} ${m.unit}` }))}
          />
        </Field>
        <Field label="Tên vật liệu vận chuyển" hint="Để trống thì lấy tên vật liệu đã chọn">
          <Input name="material" defaultValue={p?.material ?? ''} />
        </Field>
        <Field label="Nhóm, hạng mục">
          <Input name="section" defaultValue={value?.section ?? TRANSPORT_SECTION} />
        </Field>
        <Field label="Đơn vị tính cước" hint="Ví dụ tấn, m³; để trống thì lấy đơn vị vật liệu">
          <Input name="unit" defaultValue={value?.unit ?? ''} />
        </Field>
        <Field label="Hệ số đổi đơn vị" hint="Đổi đơn vị vật liệu sang đơn vị tính cước theo hồ sơ; cùng đơn vị thì để 1">
          <Input name="factor" defaultValue={dec(p?.factor ?? 1)} inputMode="decimal" />
        </Field>
        <Field label="Khối lượng vận chuyển" hint="Không tự cập nhật khi sửa công tác: xóa số này rồi lưu để tính lại">
          <Input name="quantity" defaultValue={dec(value?.quantity)} inputMode="decimal" />
        </Field>
        <Field label="Loại xe" required>
          <Input name="vehicle" defaultValue={p?.vehicle ?? ''} />
        </Field>
        <Field label="Cự ly (km)" hint="Bắt buộc khi tính theo km">
          <Input name="distanceKm" defaultValue={dec(p?.distanceKm)} inputMode="decimal" />
        </Field>
        <Field label="Cách tính cước" required>
          <Select name="method" defaultValue={p?.method ?? 'TRUC_TIEP'} options={TRANSPORT_METHODS.map((m) => ({ value: m, label: TRANSPORT_METHOD_LABEL[m] }))} />
        </Field>
        <Field label="Đơn giá cước" hint="Trọn gói: đồng/đơn vị. Theo km: đồng/đơn vị/km">
          <Input name="rate" defaultValue={dec(p?.rate)} inputMode="decimal" />
        </Field>
        <Field label="Giá ca xe (đồng/ca)" hint="Chỉ dùng khi tính theo ca xe">
          <Input name="shiftPrice" defaultValue={dec(p?.shiftPrice)} inputMode="decimal" />
        </Field>
        <Field label="Tải trọng mỗi chuyến" hint="Theo đơn vị tính cước">
          <Input name="capacity" defaultValue={dec(p?.capacity)} inputMode="decimal" />
        </Field>
        <Field label="Số chuyến mỗi ca">
          <Input name="tripsPerShift" defaultValue={dec(p?.tripsPerShift)} inputMode="decimal" />
        </Field>
        <Field label="Bốc xếp (đồng/đơn vị)" hint="Không có thì để trống">
          <Input name="loading" defaultValue={p?.loading ? dec(p.loading) : ''} inputMode="decimal" />
        </Field>
        <Field label="Diễn giải khối lượng">
          <Input name="quantityNote" defaultValue={value?.quantityNote ?? ''} />
        </Field>
      </div>
      <Field label="Nguồn đơn giá cước" required hint="Báo giá nhà xe (tên, số, ngày), hợp đồng vận chuyển, bảng giá ca máy đã công bố...">
        <Input name="source" defaultValue={value?.source ?? ''} />
      </Field>
    </div>
  )
}
