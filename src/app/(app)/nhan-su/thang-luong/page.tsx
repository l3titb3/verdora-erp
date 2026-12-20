import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { Card, Notice, PageHeader, Table, Td, Th } from '@/components/ui'
import { formatVnd } from '@/lib/rules/money'
import { DEPARTMENT_LABEL } from '@/lib/rules/labor'

export const metadata = { title: 'Thang lương, chức danh' }

/** Thang lương, bảng lương (02.4 Điều 3a, Phụ lục 01) và Lương chức danh (02.4 Điều 3b) */
export default async function PayScalePage() {
  const user = await requireUser()
  if (!can.viewHr(user)) redirect('/')
  const [grades, positions] = await Promise.all([
    prisma.payGrade.findMany({ orderBy: { code: 'asc' } }),
    prisma.jobPosition.findMany({ orderBy: { sortOrder: 'asc' }, include: { grade: true } }),
  ])
  const maxSteps = Math.max(0, ...grades.map((g) => g.steps.length))
  return (
    <>
      <PageHeader title="Thang lương, bảng lương và Lương chức danh" back={{ href: '/nhan-su', label: 'Nhân sự' }} description="Quy chế tiền lương, tiền thưởng, phúc lợi (02.4): lương tối thiểu vùng II 5.080.000 đồng/tháng từ 01/01/2027." />
      <div className="mb-4">
        <Notice tone="indigo">
          Lớp 1 - thang lương, bảng lương: căn cứ ghi lương trong hợp đồng lao động và đóng BHXH. Lớp 2 - Lương chức danh: mức chi trả theo KPI hằng tháng (02.4 Điều 7).
          Lương chức danh của Ban Giám đốc do HĐTV chấp thuận; các chức danh khác do Giám đốc quyết định (02.4 Điều 3b khoản 2). Khi Nhà nước điều chỉnh lương tối thiểu vùng, cập nhật theo quy chế sửa đổi.
        </Notice>
      </div>
      <Card title="Thang lương, bảng lương (Phụ lục 01, đồng/tháng)" className="mb-6">
        <Table>
          <thead>
            <tr><Th>Mã</Th><Th>Nhóm, chức danh</Th>{Array.from({ length: maxSteps }, (_, i) => <Th key={i} className="text-right">Bậc {i + 1}</Th>)}</tr>
          </thead>
          <tbody>
            {grades.map((g) => (
              <tr key={g.code} className="border-t border-line align-top">
                <Td className="font-semibold">{g.code}</Td>
                <Td className="text-sm">{g.name}</Td>
                {Array.from({ length: maxSteps }, (_, i) => <Td key={i} className="num text-right">{g.steps[i] != null ? formatVnd(g.steps[i]) : ''}</Td>)}
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
      <Card title="Lương chức danh (Điều 3b)">
        <Table>
          <thead>
            <tr><Th>Khối</Th><Th>Chức danh</Th><Th className="text-right">Hệ số</Th><Th className="text-right">Lương chức danh</Th><Th>Mã thang lương</Th><Th className="text-right">Lương HĐLĐ bậc 1</Th><Th className="text-right">Chênh lệch</Th></tr>
          </thead>
          <tbody>
            {positions.map((p) => (
              <tr key={p.id} className="border-t border-line">
                <Td className="text-sm">{DEPARTMENT_LABEL[p.department] ?? p.department}</Td>
                <Td className="text-sm">{p.name}</Td>
                <Td className="num text-right">{p.coefficient.toLocaleString('vi-VN')}</Td>
                <Td className="num text-right">{formatVnd(p.titleSalary)}</Td>
                <Td>{p.gradeCode}</Td>
                <Td className="num text-right">{formatVnd(p.grade.steps[0])}</Td>
                <Td className="num text-right">{formatVnd(p.titleSalary - p.grade.steps[0])}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </>
  )
}
