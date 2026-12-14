import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { Badge, Card, PageHeader, Table, Td, Th } from '@/components/ui'
import { KPI_KIND_LABEL } from '@/lib/rules/kpi'
import { asKind, BOARD_KPI_NOTE, usableTemplate } from '@/lib/queries/kpi'

export const metadata = { title: 'Bộ chỉ tiêu KPI mẫu' }

/** Bộ chỉ tiêu mẫu theo vị trí (02.5 Chương III; 02.9 sheet "Bo chi tieu"). Chỉ xem; điều chỉnh trên từng phiếu khi soạn chỉ tiêu. */
export default async function KpiTemplatesPage() {
  const user = await requireUser()
  if (!can.viewHr(user)) redirect('/')
  const templates = await prisma.kpiTemplate.findMany({
    orderBy: { sortOrder: 'asc' },
    include: { items: { orderBy: { sortOrder: 'asc' } }, positions: { select: { id: true, name: true, department: true }, orderBy: { id: 'asc' } } },
  })
  return (
    <>
      <PageHeader
        title="Bộ chỉ tiêu KPI mẫu"
        back={{ href: '/kpi', label: 'KPI cá nhân' }}
        description="Nạp nguyên văn từ tệp 02.9, sheet “Bo chi tieu” (02.5 Chương III). Khi lập phiếu, phần mềm sao chép bộ chỉ tiêu theo vị trí; Phòng HCKT điều chỉnh trên phiếu trước khi giao."
      />
      <div className="space-y-6">
        {templates.map((t) => (
          <Card key={t.code} title={`${t.code} - ${t.name}`} badge={usableTemplate(t) ? undefined : <Badge tone="amber">Chưa áp dụng</Badge>}>
            <p className="mb-3 text-sm text-muted">
              Vị trí áp dụng mặc định: {t.positions.length ? t.positions.map((p) => p.name).join(', ') : 'chưa gán'}
              {!usableTemplate(t) && `. ${BOARD_KPI_NOTE}.`}
            </p>
            <Table>
              <thead>
                <tr><Th>STT</Th><Th>Chỉ tiêu</Th><Th>Loại</Th><Th className="text-right">Trọng số</Th></tr>
              </thead>
              <tbody>
                {t.items.map((i, k) => (
                  <tr key={i.id} className="border-t border-line">
                    <Td>{k + 1}</Td>
                    <Td>{i.name}</Td>
                    <Td className="text-sm">{KPI_KIND_LABEL[asKind(i.kind)]}</Td>
                    <Td className="num text-right">{i.weightPct.toLocaleString('vi-VN')}%</Td>
                  </tr>
                ))}
                <tr className="border-t-2 border-line font-semibold">
                  <Td /><Td>Tổng</Td><Td /><Td className="num text-right">{t.items.reduce((s, i) => s + i.weightPct, 0).toLocaleString('vi-VN')}%</Td>
                </tr>
              </tbody>
            </Table>
          </Card>
        ))}
      </div>
    </>
  )
}
