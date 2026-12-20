import { estimateView } from '@/lib/queries/estimate-view'
import { Card, DescList, Table, Td, Th } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Checkbox, Field, Input, Select, Textarea } from '@/components/form'
import { ScreenTitle } from '@/components/estimate-screen'
import { formatPercent, formatVnd } from '@/lib/rules/money'
import { CAMP_CATEGORIES, WORK_CATEGORIES } from '@/lib/rules/estimate'
import { saveRates } from '../../actions'

export const metadata = { title: 'Tổng hợp kinh phí' }

/** 6. Tổng hợp kinh phí theo Bảng 3.8 Phụ lục III TT 36/2026/TT-BXD và tỷ lệ chi phí */
export default async function CostSummaryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { e, totals, lines, items, canEdit } = await estimateView(id)
  const transportTotal = lines.filter((l) => l.kind === 'VAN_CHUYEN').reduce((s, l) => s + l.amountVl, 0)
  const overheadLabel = e.overheadBase === 'NC' ? 'Chi phí chung (% chi phí nhân công)' : 'Chi phí chung (% chi phí trực tiếp)'

  return (
    <>
      <ScreenTitle no="6" title="Tổng hợp kinh phí" description="Dự toán chi phí xây dựng theo định mức, đơn giá Nhà nước: chi phí trực tiếp, gián tiếp, thu nhập chịu thuế tính trước, thuế GTGT, nhà tạm." />
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card title="Tổng hợp dự toán chi phí xây dựng (Bảng 3.8 Phụ lục III TT 36/2026/TT-BXD)">
            <Table>
              <thead><tr><Th>Khoản mục</Th><Th>Cách tính</Th><Th className="text-right">Giá trị (đồng)</Th></tr></thead>
              <tbody>
                <tr className="border-t border-line"><Td>Chi phí vật liệu (VL)</Td><Td className="text-sm text-muted">Cộng các dòng{transportTotal > 0 ? `, gồm cước vận chuyển ${formatVnd(transportTotal)}` : ''}</Td><Td className="num text-right">{formatVnd(totals.vl)}</Td></tr>
                <tr className="border-t border-line"><Td>Chi phí nhân công (NC)</Td><Td className="text-sm text-muted">Cộng các dòng</Td><Td className="num text-right">{formatVnd(totals.nc)}</Td></tr>
                <tr className="border-t border-line"><Td>Chi phí máy thi công (M)</Td><Td className="text-sm text-muted">Cộng các dòng</Td><Td className="num text-right">{formatVnd(totals.m)}</Td></tr>
                <tr className="border-t border-line font-semibold"><Td>Chi phí trực tiếp (T)</Td><Td className="text-sm text-muted">VL + NC + M</Td><Td className="num text-right">{formatVnd(totals.direct)}</Td></tr>
                <tr className="border-t border-line"><Td>Chi phí chung (C)</Td><Td className="text-sm text-muted">{e.overheadBase === 'NC' ? 'NC' : 'T'} x {formatPercent(e.overheadRate, 2)}</Td><Td className="num text-right">{formatVnd(totals.overhead)}</Td></tr>
                <tr className="border-t border-line"><Td>Chi phí một số công việc không xác định được khối lượng từ thiết kế (TT)</Td><Td className="text-sm text-muted">T x {formatPercent(e.undefinedRate, 2)}</Td><Td className="num text-right">{formatVnd(totals.undefinedWork)}</Td></tr>
                <tr className="border-t border-line font-semibold"><Td>Chi phí gián tiếp (GT)</Td><Td className="text-sm text-muted">C + TT</Td><Td className="num text-right">{formatVnd(totals.indirect)}</Td></tr>
                <tr className="border-t border-line"><Td>Thu nhập chịu thuế tính trước (TL)</Td><Td className="text-sm text-muted">(T + GT) x {formatPercent(e.profitRate, 2)}</Td><Td className="num text-right">{formatVnd(totals.profit)}</Td></tr>
                <tr className="border-t border-line font-semibold"><Td>Chi phí xây dựng trước thuế (GXDTT)</Td><Td className="text-sm text-muted">T + GT + TL</Td><Td className="num text-right">{formatVnd(totals.beforeVat)}</Td></tr>
                <tr className="border-t border-line"><Td>Thuế giá trị gia tăng (GTGT)</Td><Td className="text-sm text-muted">GXDTT x {formatPercent(e.vatRate, 0)}</Td><Td className="num text-right">{formatVnd(totals.vat)}</Td></tr>
                <tr className="border-t border-line font-semibold"><Td>Chi phí xây dựng sau thuế (GXD)</Td><Td className="text-sm text-muted">GXDTT + GTGT</Td><Td className="num text-right">{formatVnd(totals.afterVat)}</Td></tr>
                <tr className="border-t border-line"><Td>Chi phí nhà tạm để ở và điều hành thi công (LT)</Td><Td className="text-sm text-muted">GXDTT x {formatPercent(e.campRate, 2)} x (1 + GTGT)</Td><Td className="num text-right">{formatVnd(totals.camp)}</Td></tr>
                <tr className="border-t-2 border-ink font-bold"><Td>TỔNG CỘNG</Td><Td className="text-sm text-muted">GXD + LT</Td><Td className="num text-right">{formatVnd(totals.total)}</Td></tr>
              </tbody>
            </Table>
            <p className="mt-2 text-xs text-muted">Khoản nhà tạm: bản công bố của Phụ lục III ghi &quot;GXDTT x Tỷ lệ x TGTGT&quot;; phần mềm tính GXDTT x tỷ lệ x (1 + thuế suất GTGT). Kế toán đối chiếu bản gốc trước khi dùng khoản này.</p>
          </Card>
          {items.filter((g) => g.id).length > 1 && (
            <Card title="Theo từng hạng mục (cùng tỷ lệ)">
              <Table>
                <thead><tr><Th>Hạng mục</Th><Th className="text-right">Trực tiếp (T)</Th><Th className="text-right">Gián tiếp (GT)</Th><Th className="text-right">Thu nhập chịu thuế (TL)</Th><Th className="text-right">GTGT</Th><Th className="text-right">Tổng cộng</Th></tr></thead>
                <tbody>
                  {items.map((g) => (
                    <tr key={g.id ?? 'chung'} className="border-t border-line">
                      <Td>{g.name}</Td>
                      <Td className="num text-right">{formatVnd(g.totals.direct)}</Td>
                      <Td className="num text-right">{formatVnd(g.totals.indirect)}</Td>
                      <Td className="num text-right">{formatVnd(g.totals.profit)}</Td>
                      <Td className="num text-right">{formatVnd(g.totals.vat)}</Td>
                      <Td className="num text-right font-medium">{formatVnd(g.totals.total)}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              <p className="mt-2 text-xs text-muted">Tính riêng từng hạng mục với cùng tỷ lệ của dự toán, làm tròn đến đồng từng khoản; cộng các hạng mục có thể lệch vài đồng so với bảng tổng.</p>
            </Card>
          )}
        </div>
        <div className="space-y-4">
          <Card title="Tỷ lệ chi phí">
            <DescList
              items={[
                ['Loại công trình', e.workCategory ?? 'Chưa chọn'],
                [overheadLabel, formatPercent(e.overheadRate, 2)],
                ['Công việc không xác định được KL', formatPercent(e.undefinedRate, 2)],
                ['Thu nhập chịu thuế tính trước', formatPercent(e.profitRate, 2)],
                ['Nhà tạm', formatPercent(e.campRate, 2)],
                ['Căn cứ', e.rateNote ?? '-'],
              ]}
            />
            {canEdit && (
              <div className="mt-4 space-y-4 border-t border-line pt-4">
                <ActionForm action={saveRates.bind(null, id)} submitLabel="Tra theo TT 36/2026" size="sm">
                  <input type="hidden" name="mode" value="tra" />
                  <Field label="Loại công trình (Bảng 3.3, 3.5, 3.6)" required>
                    <Select name="workCategory" defaultValue={e.workCategory ?? ''} placeholder="Chọn" options={WORK_CATEGORIES.map((c) => ({ value: c, label: c }))} />
                  </Field>
                  <Field label="Chi phí chung tính trên">
                    <Select name="overheadBase" defaultValue={e.overheadBase} options={[{ value: 'T', label: 'Chi phí trực tiếp (Bảng 3.3)' }, { value: 'NC', label: 'Chi phí nhân công, thi công hoàn toàn thủ công (Bảng 3.4)' }]} />
                  </Field>
                  <Field label="Nhà tạm (Bảng 3.7)">
                    <Select name="campCategory" defaultValue={e.campCategory ?? ''} placeholder="Không tính" options={CAMP_CATEGORIES.map((c) => ({ value: c, label: c }))} />
                  </Field>
                  <Field label="Quy mô tra bảng (tỷ đồng)" hint="Bảng 3.3, 3.7: chi phí xây dựng trước thuế của công trình; Bảng 3.4: chi phí nhân công. Để trống: lấy số của dự toán này.">
                    <Input name="scaleBillion" defaultValue={e.scaleBillion != null ? String(e.scaleBillion).replace('.', ',') : ''} inputMode="decimal" />
                  </Field>
                  <Checkbox name="includeUndefined" label="Tính chi phí công việc không xác định được khối lượng (Bảng 3.5)" defaultChecked={e.undefinedRate > 0} />
                </ActionForm>
                <details>
                  <summary className="cursor-pointer text-sm text-brand">Nhập tỷ lệ tay</summary>
                  <ActionForm action={saveRates.bind(null, id)} submitLabel="Lưu tỷ lệ" size="sm" className="mt-2 space-y-3">
                    <input type="hidden" name="mode" value="nhap" />
                    <input type="hidden" name="workCategory" value={e.workCategory ?? ''} />
                    <Field label="Chi phí chung tính trên">
                      <Select name="overheadBase" defaultValue={e.overheadBase} options={[{ value: 'T', label: 'Chi phí trực tiếp' }, { value: 'NC', label: 'Chi phí nhân công' }]} />
                    </Field>
                    <div className="grid grid-cols-2 gap-2">
                      <Field label="Chi phí chung (%)"><Input name="overheadRate" defaultValue={String(e.overheadRate).replace('.', ',')} inputMode="decimal" /></Field>
                      <Field label="Không xác định KL (%)"><Input name="undefinedRate" defaultValue={String(e.undefinedRate).replace('.', ',')} inputMode="decimal" /></Field>
                      <Field label="Thu nhập chịu thuế (%)"><Input name="profitRate" defaultValue={String(e.profitRate).replace('.', ',')} inputMode="decimal" /></Field>
                      <Field label="Nhà tạm (%)"><Input name="campRate" defaultValue={String(e.campRate).replace('.', ',')} inputMode="decimal" /></Field>
                    </div>
                    <Field label="Căn cứ" required><Textarea name="rateNote" rows={2} defaultValue={e.rateNote ?? ''} /></Field>
                  </ActionForm>
                </details>
              </div>
            )}
          </Card>
        </div>
      </div>
    </>
  )
}
