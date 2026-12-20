import { estimateView } from '@/lib/queries/estimate-view'
import { Card, Notice, Table, Td, Th } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Field, Input } from '@/components/form'
import { ScreenTitle } from '@/components/estimate-screen'
import { formatVnd } from '@/lib/rules/money'
import { INVESTOR_COST_KEYS, INVESTOR_COST_LABEL, investorTotal, parseInvestorCosts } from '@/lib/rules/estimate-pricing'
import { saveInvestorCosts } from '../../actions'

export const metadata = { title: 'Tổng mức đầu tư' }

/** 6B. Tổng mức đầu tư tham khảo: chi phí xây dựng lấy từ dự toán, các khoản khác nhập tay có căn cứ */
export default async function InvestmentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { e, totals, canEditSales } = await estimateView(id)
  const costs = parseInvestorCosts(e.investorCosts)
  const total = investorTotal(totals.total, costs)
  return (
    <>
      <ScreenTitle no="6B" title="Tổng mức đầu tư (tham khảo)" description="Chỉ chi phí xây dựng do phần mềm tính từ dự toán. Các khoản khác của chủ đầu tư nhập tay, ghi căn cứ; phần mềm không tự điền tỷ lệ nào." />
      <Card title="Cơ cấu tổng mức đầu tư">
        <Table>
          <thead><tr><Th>STT</Th><Th>Khoản mục</Th><Th className="text-right">Giá trị (đồng)</Th><Th>Căn cứ</Th></tr></thead>
          <tbody>
            <tr className="border-t border-line"><Td>1</Td><Td>Chi phí xây dựng (GXD + nhà tạm)</Td><Td className="num text-right">{formatVnd(totals.total)}</Td><Td className="text-sm text-muted">Tổng hợp kinh phí, mục 6</Td></tr>
            {INVESTOR_COST_KEYS.map((k, i) => (
              <tr key={k} className="border-t border-line">
                <Td>{i + 2}</Td><Td>{INVESTOR_COST_LABEL[k]}</Td>
                <Td className="num text-right">{costs[k]?.amount != null ? formatVnd(costs[k]!.amount!) : <span className="text-muted">Chưa nhập</span>}</Td>
                <Td className="text-sm text-muted">{costs[k]?.note ?? '-'}</Td>
              </tr>
            ))}
            <tr className="border-t-2 border-ink font-bold"><Td /><Td>Tổng mức đầu tư</Td><Td className="num text-right">{formatVnd(total)}</Td><Td /></tr>
          </tbody>
        </Table>
      </Card>
      {canEditSales && (
        <Card title="Nhập các khoản ngoài chi phí xây dựng">
          <ActionForm action={saveInvestorCosts.bind(null, id)} submitLabel="Lưu tổng mức đầu tư" size="sm" variant="secondary">
            <div className="grid gap-2 md:grid-cols-[1fr_1fr_2fr]">
              {INVESTOR_COST_KEYS.map((k) => (
                <div key={k} className="contents">
                  <div className="self-center text-sm font-medium">{INVESTOR_COST_LABEL[k]}</div>
                  <Field label="Số tiền (đồng)"><Input name={`${k}Amount`} defaultValue={costs[k]?.amount != null ? String(costs[k]!.amount) : ''} inputMode="decimal" /></Field>
                  <Field label="Căn cứ"><Input name={`${k}Note`} defaultValue={costs[k]?.note ?? ''} /></Field>
                </div>
              ))}
            </div>
          </ActionForm>
        </Card>
      )}
      <Notice tone="indigo">Tổng mức đầu tư là số của chủ đầu tư; VERDORA lập để tham khảo khi tư vấn, đấu thầu. Không làm thay đổi dự toán nên sửa được ở mọi trạng thái.</Notice>
    </>
  )
}
