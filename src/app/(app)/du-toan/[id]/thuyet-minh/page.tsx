import { estimateView } from '@/lib/queries/estimate-view'
import { Card, Notice } from '@/components/ui'
import { ScreenTitle } from '@/components/estimate-screen'
import { formatDate } from '@/lib/rules/dates'
import { formatPercent, formatVnd, vndInWords } from '@/lib/rules/money'

export const metadata = { title: 'Thuyết minh dự toán' }

/**
 * 7C. Thuyết minh dự toán tự soạn từ số liệu của chính dự toán (không thêm số ngoài dự toán). Người lập đọc lại,
 * chỉnh câu chữ khi đưa vào hồ sơ.
 */
export default async function NarrativePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { e, lines, totals, items, pricing, warnings, segment } = await estimateView(id)
  const normSets = [...new Map(lines.filter((l) => l.norm).map((l) => [l.norm!.normSet.code, l.norm!.normSet])).values()]
  const suppliers = [...new Set(lines.filter((l) => l.kind === 'BAO_GIA').map((l) => l.source ?? l.priceTable?.supplier ?? '').filter(Boolean))]
  const transportSources = [...new Set(lines.filter((l) => l.kind === 'VAN_CHUYEN').map((l) => l.source ?? '').filter(Boolean))]
  const tables = [e.laborTable, e.machineTable, e.materialTable].filter((t) => t !== null)
  const realItems = items.filter((g) => g.id)
  const rec = pricing?.recommended
  const state = pricing?.scenarios.find((s) => s.key === 'STATE')
  const P = ({ children }: { children: React.ReactNode }) => <p className="leading-relaxed">{children}</p>

  return (
    <>
      <ScreenTitle no="7C" title="Thuyết minh dự toán" description="Phần mềm tự soạn từ số liệu của dự toán. Người lập đọc lại, chỉnh câu chữ trước khi đưa vào hồ sơ; không thêm số ngoài dự toán." />
      {!lines.length && <Notice tone="amber">Dự toán chưa có công tác nên thuyết minh chưa có số liệu.</Notice>}
      <Card title="THUYẾT MINH DỰ TOÁN">
        <div className="space-y-4 text-sm text-ink">
          <section className="space-y-1">
            <h3 className="font-bold">I. Thông tin chung</h3>
            {e.projectName && <P>Dự án: {e.projectName}.</P>}
            <P>Công trình: {e.title}.{e.location ? ` Địa điểm: ${e.location}.` : ''}{e.region ? ` Khu vực: ${e.region}.` : ''} Ngày lập: {formatDate(e.estimateDate)}.</P>
            {realItems.length > 0 && <P>Dự toán gồm {realItems.length} hạng mục: {realItems.map((g) => g.name).join('; ')}.</P>}
          </section>
          <section className="space-y-1">
            <h3 className="font-bold">II. Căn cứ lập dự toán</h3>
            <P>Thông tư 36/2026/TT-BXD, Phụ lục III Bảng 3.8: phương pháp tổng hợp dự toán chi phí xây dựng.</P>
            {normSets.map((s) => <P key={s.code}>Định mức: {s.name} ({s.code}){s.legalBasis ? `, căn cứ ${s.legalBasis.code}` : ''}{s.referenceOnly ? '; định mức tham khảo do tỉnh chưa ban hành định mức riêng' : ''}.</P>)}
            {tables.map((t) => <P key={t.id}>Bảng giá: {t.name}, áp dụng từ {formatDate(t.effectiveDate)}{t.legalBasis ? `, căn cứ ${t.legalBasis.code}` : ''}{t.isTest ? ' (BẢNG GIÁ THỬ NGHIỆM, không dùng cho hồ sơ chính thức)' : ''}.</P>)}
            {suppliers.length > 0 && <P>Cây trồng, vật tư chưa có trong định mức, bảng giá: theo báo giá nhà cung cấp ({suppliers.join('; ')}).</P>}
            {transportSources.length > 0 && <P>Cước vận chuyển đến hiện trường: nhập theo {transportSources.join('; ')}.</P>}
          </section>
          <section className="space-y-1">
            <h3 className="font-bold">III. Phương pháp tính</h3>
            <P>Khối lượng theo diễn giải từng dòng, làm tròn 4 chữ số thập phân. Đơn giá dòng định mức = hao phí vật liệu, nhân công, máy theo định mức nhân giá tài nguyên của bảng giá đã chọn; đơn giá, thành tiền làm tròn đến đồng từng dòng.</P>
            <P>
              Tỷ lệ chi phí: {e.workCategory ? `loại công trình ${e.workCategory}; ` : ''}chi phí chung {formatPercent(e.overheadRate, 2)} {e.overheadBase === 'NC' ? 'chi phí nhân công' : 'chi phí trực tiếp'}; công việc không xác định được khối lượng {formatPercent(e.undefinedRate, 2)}; thu nhập chịu thuế tính trước {formatPercent(e.profitRate, 2)}; nhà tạm {formatPercent(e.campRate, 2)}; thuế GTGT {formatPercent(e.vatRate, 0)}.
              {e.rateNote ? ` Căn cứ tỷ lệ: ${e.rateNote}.` : ''}
            </P>
          </section>
          <section className="space-y-1">
            <h3 className="font-bold">IV. Giá trị dự toán</h3>
            <P>Chi phí trực tiếp: {formatVnd(totals.direct)} đồng (vật liệu {formatVnd(totals.vl)}; nhân công {formatVnd(totals.nc)}; máy thi công {formatVnd(totals.m)}).</P>
            <P>Chi phí gián tiếp: {formatVnd(totals.indirect)} đồng. Thu nhập chịu thuế tính trước: {formatVnd(totals.profit)} đồng. Chi phí xây dựng trước thuế: {formatVnd(totals.beforeVat)} đồng. Thuế GTGT: {formatVnd(totals.vat)} đồng.</P>
            {totals.camp > 0 && <P>Chi phí nhà tạm để ở và điều hành thi công: {formatVnd(totals.camp)} đồng.</P>}
            <P><b>Tổng giá trị dự toán: {formatVnd(totals.total)} đồng</b> (bằng chữ: {vndInWords(totals.total)}).</P>
            {realItems.length > 1 && <P>Theo hạng mục (cùng tỷ lệ, làm tròn từng hạng mục): {items.map((g) => `${g.name} ${formatVnd(g.totals.total)} đồng`).join('; ')}.</P>}
          </section>
          <section className="space-y-1">
            <h3 className="font-bold">V. Giá bán đề xuất (lưu hành nội bộ, không đưa vào hồ sơ gửi khách)</h3>
            {rec ? (
              <P>
                Mảng {segment?.name}: giá vốn {formatVnd(totals.direct)} đồng; {pricing?.floor ? `giá sàn ${formatVnd(pricing.floor.price)} đồng (${pricing.floor.reason}); ` : ''}giá khuyến nghị {formatVnd(rec.price)} đồng chưa VAT, {formatVnd(rec.total)} đồng gồm VAT; lợi nhuận đóng góp {formatVnd(rec.contribution)} đồng ({formatPercent(rec.contributionMargin, 1)}).
              </P>
            ) : (
              <P>Chưa tính được giá khuyến nghị (chưa có công tác, hoặc mảng chưa có biên mục tiêu).</P>
            )}
            {state && <P>Nếu bán bằng dự toán Nhà nước chưa VAT ({formatVnd(state.analysis.price)} đồng): lợi nhuận đóng góp {formatVnd(state.analysis.contribution)} đồng ({formatPercent(state.analysis.contributionMargin, 1)}), kết luận: {state.verdict.label.toLowerCase()}.</P>}
          </section>
          {warnings.length > 0 && (
            <section className="space-y-1">
              <h3 className="font-bold">VI. Lưu ý</h3>
              <ul className="list-disc space-y-1 pl-5">{warnings.map((w) => <li key={w}>{w}</li>)}</ul>
            </section>
          )}
        </div>
      </Card>
    </>
  )
}
