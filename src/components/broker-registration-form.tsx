'use client'

import { useState } from 'react'
import type { ActionState } from '@/lib/action'
import { ActionForm } from './action-form'
import { Checkbox, Field, FormGrid, Input, Select } from './form'

/** BM-KD-13 Phiếu đăng ký khách hàng - người mang công trình về */
export function BrokerRegistrationForm({
  action,
  users,
  defaultUserId,
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>
  users: Array<{ id: string; name: string; title: string }>
  defaultUserId: string
}) {
  const [kind, setKind] = useState<'NOI_BO' | 'BEN_NGOAI'>('NOI_BO')
  return (
    <ActionForm action={action} submitLabel="Lập phiếu đăng ký" size="sm">
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="inline-flex items-center gap-2">
          <input type="radio" name="kind" value="NOI_BO" checked={kind === 'NOI_BO'} onChange={() => setKind('NOI_BO')} className="accent-brand" />
          Người lao động, thành viên Ban Giám đốc
        </label>
        <label className="inline-flex items-center gap-2">
          <input type="radio" name="kind" value="BEN_NGOAI" checked={kind === 'BEN_NGOAI'} onChange={() => setKind('BEN_NGOAI')} className="accent-brand" />
          Bên môi giới ngoài Công ty
        </label>
      </div>
      <FormGrid>
        {kind === 'NOI_BO' ? (
          <Field label="Người mang về" required className="sm:col-span-2">
            <Select name="userId" defaultValue={defaultUserId} options={users.map((u) => ({ value: u.id, label: `${u.name} - ${u.title}` }))} />
          </Field>
        ) : (
          <>
            <Field label="Họ tên / tên tổ chức bên môi giới" required><Input name="name" /></Field>
            <Field label="Số định danh / mã số thuế" required><Input name="idNumber" /></Field>
            <Field label="Số hợp đồng môi giới" required hint="Ký trước khi giới thiệu khách hàng"><Input name="agreementNo" placeholder="..../2026/HĐMG/VDR" /></Field>
            <div className="pt-6"><Checkbox name="externalOrg" label="Là tổ chức, hộ kinh doanh (xuất hóa đơn)" /></div>
          </>
        )}
        <Field label="Tài khoản nhận chuyển khoản, ngân hàng" hint="Đứng tên người nhận; không chi tiền mặt"><Input name="bankAccount" /></Field>
        <Field label="Chia hoa hồng (nếu nhiều người cùng mang về)"><Input name="shareNote" /></Field>
      </FormGrid>
      <Checkbox name="attested" label="Xác nhận người mang về không phải cán bộ, công chức, người có thẩm quyền lựa chọn nhà thầu, người quản lý, nhân viên của khách hàng hoặc người thân của họ (Điều 3 QC-KD-01)" />
    </ActionForm>
  )
}
