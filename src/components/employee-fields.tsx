import type { Employee } from '@prisma/client'
import { Checkbox, Field, FormGrid, Input, Select, Textarea } from '@/components/form'
import { toInputDate } from '@/lib/rules/dates'
import { DEPARTMENT_LABEL } from '@/lib/rules/labor'

type Position = { id: string; name: string; department: string; gradeCode: string }

/** Hồ sơ nhân viên: chỉ thông tin cần cho quản lý lao động, tiền lương (không lưu số định danh, nơi cư trú) */
export function EmployeeFields({ employee, positions, users }: { employee?: Employee; positions: Position[]; users: Array<{ id: string; name: string; email: string }> }) {
  return (
    <>
      <FormGrid>
        <Field label="Họ và tên" required><Input name="fullName" defaultValue={employee?.fullName ?? ''} required /></Field>
        <Field label="Chức danh" required hint="Theo bảng Lương chức danh 02.4 Điều 3b">
          <Select name="positionId" required defaultValue={employee?.positionId ?? ''} placeholder="Chọn chức danh" options={positions.map((p) => ({ value: p.id, label: `${DEPARTMENT_LABEL[p.department] ?? p.department} · ${p.name} (${p.gradeCode})` }))} />
        </Field>
        <Field label="Ngày vào làm" required><Input name="startDate" type="date" defaultValue={toInputDate(employee?.startDate)} required /></Field>
        <Field label="Giới tính">
          <Select name="gender" defaultValue={employee?.gender ?? ''} placeholder="Không ghi" options={[{ value: 'NAM', label: 'Nam' }, { value: 'NU', label: 'Nữ' }]} />
        </Field>
        <Field label="Ngày sinh"><Input name="birthDate" type="date" defaultValue={toInputDate(employee?.birthDate)} /></Field>
        <Field label="Điện thoại"><Input name="phone" defaultValue={employee?.phone ?? ''} /></Field>
        <Field label="Tài khoản phần mềm" hint="Gắn khi nhân viên có tài khoản đăng nhập">
          <Select name="userId" defaultValue={employee?.userId ?? ''} placeholder="Không có" options={users.map((u) => ({ value: u.id, label: `${u.name} (${u.email})` }))} />
        </Field>
        <Field label="Số người phụ thuộc" hint="Đã đăng ký giảm trừ gia cảnh với cơ quan thuế"><Input name="dependents" type="number" min={0} step={1} defaultValue={employee?.dependents ?? 0} /></Field>
        {employee && <Field label="Ngày nghỉ việc" hint="Ghi khi đã chấm dứt hợp đồng cuối cùng"><Input name="leftDate" type="date" defaultValue={toInputDate(employee.leftDate)} /></Field>}
      </FormGrid>
      <Checkbox name="relatedToMember" defaultChecked={employee?.relatedToMember ?? false} label="Là thành viên công ty hoặc người có liên quan của thành viên (hợp đồng Phó Giám đốc cần HĐTV chấp thuận, 02.4 Điều 3c khoản 4)" />
      <Checkbox name="taxCommitment" defaultChecked={employee?.taxCommitment ?? false} label="Đã nộp bản cam kết thu nhập theo mẫu của cơ quan thuế (hợp đồng dưới 03 tháng, thử việc: không khấu trừ 10% thuế TNCN)" />
      <Field label="Ghi chú"><Textarea name="note" rows={2} defaultValue={employee?.note ?? ''} /></Field>
      <p className="text-xs text-muted">Không nhập số định danh cá nhân, nơi cư trú, số tài khoản vào phần mềm: các thông tin này ghi trên hợp đồng giấy và hồ sơ nhân sự lưu tại Phòng HCKT (Luật Bảo vệ dữ liệu cá nhân 91/2025).</p>
    </>
  )
}
