import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { ButtonLink, Card, EmptyState, PageHeader } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { getCasualPolicy, openProjects } from '@/lib/queries/casual'
import { PaymentFields } from '../payment-fields'
import { createCasualPayment } from '../actions'

export const metadata = { title: 'Lập phiếu thanh toán tiền công' }

export default async function NewCasualPaymentPage() {
  const user = await requireUser()
  if (!can.manageHr(user)) redirect('/cong-nhat')
  const [workers, projects, policy] = await Promise.all([
    prisma.casualWorker.findMany({ where: { active: true }, orderBy: { fullName: 'asc' }, select: { id: true, fullName: true } }),
    openProjects(),
    getCasualPolicy(),
  ])
  return (
    <>
      <PageHeader
        title="Lập phiếu thanh toán tiền công"
        back={{ href: '/cong-nhat', label: 'Công nhật, khoán' }}
        description="Phần mềm tính tiền công, khoản trả thêm thay bảo hiểm (công nhật), thuế TNCN khấu trừ và số thực nhận theo tham số tiền lương."
      />
      <Card>
        {workers.length ? (
          <ActionForm action={createCasualPayment} submitLabel="Lưu phiếu">
            <PaymentFields workers={workers} projects={projects} policy={policy} />
          </ActionForm>
        ) : (
          <EmptyState title="Chưa có người làm">
            <div className="mt-2"><ButtonLink href="/cong-nhat/nguoi-lam">Thêm người làm</ButtonLink></div>
          </EmptyState>
        )}
      </Card>
    </>
  )
}
