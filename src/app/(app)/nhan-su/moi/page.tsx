import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { Card, PageHeader } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { EmployeeFields } from '@/components/employee-fields'
import { createEmployee } from '../actions'

export const metadata = { title: 'Nhân viên mới' }

export default async function NewEmployeePage() {
  const user = await requireUser()
  if (!can.manageHr(user)) redirect('/nhan-su')
  const [positions, users] = await Promise.all([
    prisma.jobPosition.findMany({ where: { active: true }, orderBy: { sortOrder: 'asc' } }),
    prisma.user.findMany({ where: { active: true, employee: null }, orderBy: { name: 'asc' }, select: { id: true, name: true, email: true } }),
  ])
  return (
    <>
      <PageHeader title="Lập hồ sơ nhân viên" back={{ href: '/nhan-su', label: 'Nhân sự' }} />
      <Card>
        <ActionForm action={createEmployee} submitLabel="Lưu hồ sơ">
          <EmployeeFields positions={positions} users={users} />
        </ActionForm>
      </Card>
    </>
  )
}
