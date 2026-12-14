import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { Card, DescList, Notice, PageHeader, Table, Td, Th } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Field, FormGrid, Input, Select } from '@/components/form'
import { formatDateTime } from '@/lib/rules/dates'
import { formatVnd } from '@/lib/rules/money'
import { PAY_DAYS_METHOD_LABEL, PAY_DAYS_METHODS, PAYROLL_POLICY_FIELDS, PAYROLL_POLICY_GROUPS, type PayDaysMethod } from '@/lib/rules/payroll'
import { getPayrollPolicy } from '@/lib/queries/payroll'
import { savePayrollPolicy, savePositionAllowances } from '../actions'

export const metadata = { title: 'Tham số tính lương' }

type FieldKey = keyof typeof PAYROLL_POLICY_FIELDS

/** Tham số tính lương theo 02.4, 02.5, 02.8 (sheet "Tham so") và pháp luật hiện hành; Giám đốc sửa khi quy chế, pháp luật thay đổi */
export default async function PayrollPolicyPage() {
  const user = await requireUser()
  if (!can.viewHr(user)) redirect('/')
  const [policy, positions] = await Promise.all([getPayrollPolicy(), prisma.jobPosition.findMany({ orderBy: { sortOrder: 'asc' } })])
  const edit = can.manageSettings(user)
  const fields = Object.entries(PAYROLL_POLICY_FIELDS) as Array<[FieldKey, (typeof PAYROLL_POLICY_FIELDS)[FieldKey]]>
  const show = (k: FieldKey) => {
    const f = PAYROLL_POLICY_FIELDS[k]
    const val = policy[k]
    return 'money' in f ? formatVnd(val) : val.toLocaleString('vi-VN')
  }
  const brackets = policy.taxBrackets.map((b) => b.toLocaleString('vi-VN')).join('; ')
  return (
    <>
      <PageHeader
        title="Tham số tính lương"
        back={{ href: '/bang-luong', label: 'Bảng lương' }}
        description={`Giá trị lấy theo Quy chế tiền lương 02.4, Quy chế KPI 02.5 và bảng 02.8 (sheet "Tham so"). Cập nhật lần cuối ${formatDateTime(policy.updatedAt)}.`}
      />
      <div className="mb-4">
        <Notice tone="amber">
          Chỉ sửa khi quy chế được sửa đổi hoặc pháp luật thay đổi (lương tối thiểu vùng, mức đóng bảo hiểm, giảm trừ gia cảnh, biểu thuế). Bảng lương nháp phải bấm Tính lại sau khi đổi tham số;
          bảng lương đã duyệt không đổi. Mọi lần sửa được ghi nhật ký.
        </Notice>
      </div>
      {edit ? (
        <Card title="Tham số" className="mb-6">
          <ActionForm action={savePayrollPolicy} submitLabel="Lưu tham số" key={policy.updatedAt.toISOString()}>
            {Object.entries(PAYROLL_POLICY_GROUPS).map(([g, title]) => (
              <fieldset key={g} className="space-y-3">
                <legend className="mb-2 text-sm font-semibold text-brand">{title}</legend>
                <FormGrid>
                  {fields
                    .filter(([, f]) => f.group === g)
                    .map(([k, f]) => (
                      <Field key={k} label={f.label} required>
                        <Input name={k} inputMode="decimal" defaultValue={policy[k]} required />
                      </Field>
                    ))}
                </FormGrid>
              </fieldset>
            ))}
            <FormGrid>
              <Field label="Ngưỡng trên các bậc thuế (đồng/tháng)" hint="Cách nhau bằng dấu chấm phẩy" required>
                <Input name="taxBrackets" defaultValue={policy.taxBrackets.join('; ')} required />
              </Field>
              <Field label="Thuế suất từng bậc (%)" hint="Nhiều hơn số ngưỡng 01 bậc" required>
                <Input name="taxRates" defaultValue={policy.taxRates.join('; ')} required />
              </Field>
              <Field label="Cách tính ngày công tính lương" required>
                <Select name="payDaysMethod" defaultValue={policy.payDaysMethod} options={PAY_DAYS_METHODS.map((m) => ({ value: m, label: PAY_DAYS_METHOD_LABEL[m] }))} />
              </Field>
            </FormGrid>
          </ActionForm>
        </Card>
      ) : (
        <Card title="Tham số" className="mb-6">
          <DescList
            items={[
              ...fields.map(([k, f]) => [f.label, show(k)] as [string, string]),
              ['Ngưỡng các bậc thuế', brackets],
              ['Thuế suất', policy.taxRates.join('%; ') + '%'],
              ['Cách tính ngày công', PAY_DAYS_METHOD_LABEL[policy.payDaysMethod as PayDaysMethod]],
            ]}
          />
        </Card>
      )}
      <Card title="Hỗ trợ điện thoại, xăng xe theo vị trí (02.4 Điều 6)">
        <p className="mb-3 text-sm text-muted">
          Khoản hỗ trợ tháng tính theo tỷ lệ ngày công, không tính đóng bảo hiểm. Hỗ trợ xăng xe công trình ngoài 10 km tính theo số ngày ghi trên bảng chấm công cho các vị trí được đánh dấu.
        </p>
        {edit && (
        <ActionForm action={savePositionAllowances} submitLabel="Lưu hỗ trợ theo vị trí" size="sm" key={policy.updatedAt.toISOString()}>
          <Table>
            <thead>
              <tr><Th>Vị trí</Th><Th>Điện thoại (đồng/tháng)</Th><Th>Xăng xe thị trường (đồng/tháng)</Th><Th>Xăng xe công trình ngoài 10 km</Th></tr>
            </thead>
            <tbody>
              {positions.map((p) => (
                <tr key={p.id} className="border-t border-line">
                  <Td className="text-sm">{p.name}</Td>
                  <Td><Input name={`phone-${p.id}`} aria-label={`Điện thoại ${p.name}`} inputMode="numeric" defaultValue={p.phoneAllowance} className="w-32" /></Td>
                  <Td><Input name={`fuel-${p.id}`} aria-label={`Xăng xe ${p.name}`} inputMode="numeric" defaultValue={p.fuelAllowance} className="w-32" /></Td>
                  <Td><input type="checkbox" name={`far-${p.id}`} aria-label={`Công trình ngoài 10 km ${p.name}`} defaultChecked={p.farSiteEligible} className="size-4 accent-brand" /></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </ActionForm>
        )}
        {!edit && (
          <Table>
            <thead>
              <tr><Th>Vị trí</Th><Th className="text-right">Điện thoại</Th><Th className="text-right">Xăng xe thị trường</Th><Th>Công trình ngoài 10 km</Th></tr>
            </thead>
            <tbody>
              {positions.map((p) => (
                <tr key={p.id} className="border-t border-line">
                  <Td className="text-sm">{p.name}</Td>
                  <Td className="num text-right">{p.phoneAllowance ? formatVnd(p.phoneAllowance) : '-'}</Td>
                  <Td className="num text-right">{p.fuelAllowance ? formatVnd(p.fuelAllowance) : '-'}</Td>
                  <Td>{p.farSiteEligible ? 'Có' : '-'}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  )
}
