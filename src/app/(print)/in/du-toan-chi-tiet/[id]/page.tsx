import { requireUser } from '@/lib/auth'
import { getCompany } from '@/lib/settings'
import { visibleEstimate } from '@/lib/queries/access'
import { estimateNumberLabel, loadEstimate, summarizeEstimate } from '@/lib/queries/estimate'
import { DocFooter, DocTable, FormHeader, FormTitle, Signatures } from '@/components/doc-header'
import { formatPercent, formatVnd, vndInWords } from '@/lib/rules/money'
import { formatDate } from '@/lib/rules/dates'
import { KIND_LABEL } from '@/lib/rules/estimate'
import { transportFormula } from '@/lib/rules/transport'
import { groupByItem } from '@/lib/rules/estimate-pricing'

export const metadata = { title: 'Dự toán chi phí xây dựng' }

const q4 = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 4 })

/**
 * Bản in dự toán theo định mức: Bảng tổng hợp dự toán chi phí xây dựng (Bảng 3.8 Phụ lục III TT 36/2026/TT-BXD),
 * bảng dự toán chi tiết theo đơn giá, bảng tổng hợp vật tư, nhân công, máy.
 */
export default async function EstimateDetailPrint({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireUser()
  await visibleEstimate(user, id)
  const [e, company] = await Promise.all([loadEstimate(id), getCompany()])
  const { totals, lines, materials, usesTestTable, referenceSets } = summarizeEstimate(e, company.estimatePriceStaleMonths)
  const d = e.estimateDate
  // Bảng chi tiết nhóm theo hạng mục (dòng tiêu đề hạng mục kèm cộng VL, NC, máy); STT liên tục
  const groups = groupByItem(e.items, lines).filter((g) => g.lines.length)
  const order = new Map(groups.flatMap((g) => g.lines).map((l, i) => [l.id, i + 1]))
  const approved = e.status === 'DA_DUYET'
  const base = e.overheadBase === 'NC' ? 'NC' : 'T'
  const rows: Array<[string, string, string, number, boolean?]> = [
    ['1', 'Chi phí vật liệu', 'VL', totals.vl],
    ['2', 'Chi phí nhân công', 'NC', totals.nc],
    ['3', 'Chi phí máy thi công', 'M', totals.m],
    ['', 'Chi phí trực tiếp', 'T = VL + NC + M', totals.direct, true],
    ['4', 'Chi phí chung', `C = ${base} x ${formatPercent(e.overheadRate, 2)}`, totals.overhead],
    ['5', 'Chi phí một số công việc không xác định được khối lượng từ thiết kế', `TT = T x ${formatPercent(e.undefinedRate, 2)}`, totals.undefinedWork],
    ['', 'Chi phí gián tiếp', 'GT = C + TT', totals.indirect, true],
    ['6', 'Thu nhập chịu thuế tính trước', `TL = (T + GT) x ${formatPercent(e.profitRate, 2)}`, totals.profit],
    ['', 'Chi phí xây dựng trước thuế', 'GXDTT = T + GT + TL', totals.beforeVat, true],
    ['7', 'Thuế giá trị gia tăng', `GTGT = GXDTT x ${formatPercent(e.vatRate, 0)}`, totals.vat],
    ['', 'Chi phí xây dựng sau thuế', 'GXD = GXDTT + GTGT', totals.afterVat, true],
    ['8', 'Chi phí nhà tạm để ở và điều hành thi công', `LT = GXDTT x ${formatPercent(e.campRate, 2)} x (1 + GTGT)`, totals.camp],
  ]

  return (
    <>
      {!approved && <div className="mb-4 border-2 border-red-600 py-1 text-center font-bold text-red-600">BẢN NHÁP - DỰ TOÁN CHƯA ĐƯỢC GIÁM ĐỐC DUYỆT</div>}
      {usesTestTable && <div className="mb-4 border-2 border-red-600 py-1 text-center font-bold text-red-600">DÙNG BẢNG GIÁ THỬ NGHIỆM - CHỈ ĐỂ KIỂM TRA PHẦN MỀM, KHÔNG GỬI KHÁCH HÀNG</div>}
      <FormHeader
        company={company}
        number={estimateNumberLabel(e)}
        dateLine={`Khánh Hòa, ngày ${String(d.getUTCDate()).padStart(2, '0')} tháng ${String(d.getUTCMonth() + 1).padStart(2, '0')} năm ${d.getUTCFullYear()}`}
      />
      <FormTitle>BẢNG TỔNG HỢP DỰ TOÁN CHI PHÍ XÂY DỰNG</FormTitle>
      {e.projectName && <p>Dự án: {e.projectName}</p>}
      <p>Công trình: <b>{e.title}</b></p>
      {e.items.length > 0 ? <p>Hạng mục: {e.items.map((i) => i.name).join('; ')}</p> : e.item && <p>Hạng mục: {e.item}</p>}
      {e.location && <p>Địa điểm: {e.location}{e.region ? ` (${e.region})` : ''}</p>}
      <p className="text-[14px]">
        Căn cứ: Thông tư 36/2026/TT-BXD (phương pháp, tỷ lệ chi phí); định mức {[...new Set(e.lines.map((l) => l.norm?.normSet.code).filter(Boolean))].join(', ') || '-'};
        {e.laborTable ? ` nhân công: ${e.laborTable.name};` : ''}{e.machineTable ? ` ca máy: ${e.machineTable.name};` : ''}{e.materialTable ? ` vật liệu: ${e.materialTable.name};` : ''}
        {e.lines.some((l) => l.kind === 'BAO_GIA') ? ' cây xanh, vật tư khác theo báo giá nhà cung cấp.' : ''}
        {e.lines.some((l) => l.kind === 'VAN_CHUYEN') ? ' Cước vận chuyển vật liệu đến hiện trường theo loại xe, cự ly, đơn giá cước người lập nhập, nguồn ghi tại từng dòng.' : ''}
      </p>
      <DocTable>
        <thead>
          <tr className="text-center"><th className="w-10">STT</th><th>Khoản mục chi phí</th><th>Cách tính</th><th className="w-36">Giá trị (đồng)</th></tr>
        </thead>
        <tbody>
          {rows.map(([n, name, how, v, bold]) => (
            <tr key={name} className={bold ? 'font-bold' : undefined}>
              <td className="text-center">{n}</td><td>{name}</td><td className="text-[13px]">{how}</td><td className="text-right">{formatVnd(v)}</td>
            </tr>
          ))}
          <tr className="font-bold"><td /><td colSpan={2}>TỔNG CỘNG (GXD + LT)</td><td className="text-right">{formatVnd(totals.total)}</td></tr>
        </tbody>
      </DocTable>
      <p className="italic">Bằng chữ: {vndInWords(totals.total)}.</p>
      {e.rateNote && <p className="text-[13px]">Tỷ lệ chi phí: {e.rateNote}</p>}
      {e.campRate > 0 && <p className="text-[13px]">Khoản nhà tạm tính GXDTT x tỷ lệ x (1 + thuế suất GTGT) theo Bảng 3.8; đối chiếu bản gốc Phụ lục III trước khi phát hành.</p>}
      {referenceSets.map((s) => <p key={s} className="text-[13px]">Ghi chú: dùng định mức tham khảo &quot;{s}&quot; do tỉnh Khánh Hòa chưa ban hành định mức riêng.</p>)}

      <div className="break-before-page" />
      <FormTitle>BẢNG DỰ TOÁN CHI TIẾT</FormTitle>
      <div className="text-[11px] leading-snug">
        <DocTable>
          <thead>
            <tr className="text-center">
              <th rowSpan={2}>STT</th><th rowSpan={2}>Mã hiệu</th><th rowSpan={2}>Nội dung công việc</th><th rowSpan={2}>ĐVT</th><th rowSpan={2}>Khối lượng</th>
              <th colSpan={3}>Đơn giá (đồng)</th><th colSpan={3}>Thành tiền (đồng)</th>
            </tr>
            <tr className="text-center"><th>VL</th><th>NC</th><th>Máy</th><th>VL</th><th>NC</th><th>Máy</th></tr>
          </thead>
          <tbody>
            {groups.flatMap((g) => [
              ...(e.items.length > 0
                ? [
                    <tr key={`hm-${g.id ?? 'chung'}`} className="font-bold">
                      <td /><td colSpan={7}>{g.name.toUpperCase()}</td>
                      <td className="text-right">{formatVnd(g.lines.reduce((s, l) => s + l.amountVl, 0))}</td><td className="text-right">{formatVnd(g.lines.reduce((s, l) => s + l.amountNc, 0))}</td><td className="text-right">{formatVnd(g.lines.reduce((s, l) => s + l.amountM, 0))}</td>
                    </tr>,
                  ]
                : []),
              ...g.lines.map((l) => (
              <tr key={l.id} className="align-top">
                <td className="text-center">{order.get(l.id)}</td>
                <td>{l.code}</td>
                <td>
                  {l.name}
                  {l.quantityNote && <div className="italic">{l.quantityNote}</div>}
                  {(l.kVl !== 1 || l.kNc !== 1 || l.kM !== 1) && <div className="italic">Hệ số VL {l.kVl}, NC {l.kNc}, máy {l.kM}: {l.adjustReason}</div>}
                  {l.kind === 'VAN_CHUYEN' && transportFormula(l.transport) && <div className="italic">{transportFormula(l.transport)}</div>}
                  {l.source && <div className="italic">Giá: {l.source}</div>}
                </td>
                <td className="text-center">{l.unit}</td>
                <td className="text-right">{q4(l.quantity)}</td>
                <td className="text-right">{formatVnd(l.unitVl)}</td><td className="text-right">{formatVnd(l.unitNc)}</td><td className="text-right">{formatVnd(l.unitM)}</td>
                <td className="text-right">{formatVnd(l.amountVl)}</td><td className="text-right">{formatVnd(l.amountNc)}</td><td className="text-right">{formatVnd(l.amountM)}</td>
              </tr>
              )),
            ])}
            <tr className="font-bold"><td /><td colSpan={7}>Cộng</td><td className="text-right">{formatVnd(totals.vl)}</td><td className="text-right">{formatVnd(totals.nc)}</td><td className="text-right">{formatVnd(totals.m)}</td></tr>
          </tbody>
        </DocTable>
      </div>

      <FormTitle>BẢNG TỔNG HỢP VẬT LIỆU, NHÂN CÔNG, MÁY THI CÔNG</FormTitle>
      <div className="text-[12px] leading-snug">
        <DocTable>
          <thead><tr className="text-center"><th>STT</th><th>Mã</th><th>Tên</th><th>ĐVT</th><th>Khối lượng</th><th>Đơn giá</th><th>Thành tiền</th></tr></thead>
          <tbody>
            {(['VL', 'NC', 'MAY'] as const).map((k) => {
              const rowsK = materials.filter((m) => m.kind === k)
              if (!rowsK.length) return null
              return [
                <tr key={k} className="font-bold"><td /><td colSpan={6}>{KIND_LABEL[k]}</td></tr>,
                ...rowsK.map((m, i) => (
                  <tr key={`${k}${m.code}${m.price}`}>
                    <td className="text-center">{i + 1}</td><td>{m.code}</td><td>{m.name}</td><td className="text-center">{m.unit}</td>
                    <td className="text-right">{q4(m.quantity)}</td><td className="text-right">{m.price === null ? '-' : formatVnd(m.price)}</td><td className="text-right">{formatVnd(m.amount)}</td>
                  </tr>
                )),
              ]
            })}
          </tbody>
        </DocTable>
        <p>Không gồm thành phần tính theo tỷ lệ % (vật liệu khác, máy khác). Tổng bảng này có thể lệch vài đồng so với bảng chi tiết do làm tròn từng dòng.</p>
      </div>

      <Signatures left={{ title: 'NGƯỜI LẬP', name: e.createdBy.name }} right={{ title: 'GIÁM ĐỐC', note: '(Ký, ghi rõ họ tên, đóng dấu)', name: approved ? company.director : undefined }} />
      <p className="no-print mt-4 text-xs text-zinc-500">In ngày {formatDate(new Date())}. Đơn giá, thành tiền làm tròn đến đồng từng dòng; khối lượng 4 chữ số thập phân.</p>
      <DocFooter code={estimateNumberLabel(e)} title="Dự toán chi phí xây dựng" />
    </>
  )
}
