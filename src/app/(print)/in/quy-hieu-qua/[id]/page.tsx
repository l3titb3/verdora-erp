import { notFound } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { getCompany } from '@/lib/settings'
import { DocFooter, DocTable, Letterhead, Signatures } from '@/components/doc-header'
import { formatDate } from '@/lib/rules/dates'
import { formatPercent, formatVnd } from '@/lib/rules/money'
import { parseQuarter, quarterFund, type ProfitSharePolicy } from '@/lib/rules/profit-share'
import { getProfitSharePolicy } from '@/lib/queries/profit-share'

export const metadata = { title: 'Bảng phân chia Quỹ hiệu quả quý' }

const v = (n: number) => formatVnd(n)

/** Bảng phân chia Quỹ hiệu quả quý trình HĐTV, kèm cột ký nhận (05.1 Điều 9, 9b, 9c, 9d; mô hình 05.3 "Quy", "Chia quy BGD") */
export default async function PrintQuarterFund({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser()
  if (!can.viewProfitShare(user)) notFound()
  const { id } = await params
  const q = parseQuarter(id)
  if (!q) notFound()
  const [fund, company, livePolicy] = await Promise.all([
    prisma.quarterFund.findUnique({
      where: { id },
      include: { contracts: { orderBy: { projectCode: 'asc' } }, lines: { orderBy: { sortOrder: 'asc' } }, approvedBy: { select: { name: true } }, proposedBy: { select: { name: true } } },
    }),
    getCompany(),
    getProfitSharePolicy(),
  ])
  if (!fund) notFound()
  const policy: ProfitSharePolicy = fund.policy ? (fund.policy as unknown as ProfitSharePolicy) : livePolicy
  const result = quarterFund(
    {
      profitBeforeBonus: fund.profitBeforeBonus,
      priorProfit: fund.priorProfit,
      priorFunds: fund.priorFunds,
      cashFlowPositive: fund.cashFlowPositive,
      cashReserveOk: fund.cashReserveOk,
      overdueRatio: fund.overdueRatio,
      overdueLimit: fund.overdueLimit,
      hasStaff: fund.hasStaff,
    },
    policy,
  )
  return (
    <>
      <Letterhead company={company} />
      <h1 className="mt-4 text-center text-[18px] font-bold">BẢNG PHÂN CHIA QUỸ HIỆU QUẢ QUÝ {q.quarter}/{q.year}</h1>
      {fund.status === 'NHAP' && <p className="text-center font-bold text-red-700">BẢN NHÁP - CHƯA TRÌNH HĐTV</p>}
      {fund.status === 'DE_XUAT' && <p className="text-center italic">Giám đốc đề xuất ngày {fund.proposedAt ? formatDate(fund.proposedAt) : ''}; chờ HĐTV phê duyệt</p>}
      {fund.status === 'DA_DUYET' && <p className="text-center italic">Theo Nghị quyết HĐTV số {fund.resolutionNo} ngày {fund.approvedAt ? formatDate(fund.approvedAt) : ''}</p>}

      <p className="mt-3 font-bold">1. Số liệu và điều kiện trích (Điều 9, 9a)</p>
      <DocTable>
        <tbody>
          <tr><td>Doanh thu thuần của quý</td><td className="w-44 text-right">{v(fund.revenue)}</td></tr>
          <tr><td>Lợi nhuận gộp của quý</td><td className="text-right">{v(fund.grossProfit)}</td></tr>
          <tr><td>Chi phí chung thực tế</td><td className="text-right">{v(fund.actualOverhead)}</td></tr>
          <tr><td>Thưởng đội thi công, chăm sóc (Lớp A)</td><td className="text-right">{v(fund.teamBonus)}</td></tr>
          <tr className="font-bold"><td>Lợi nhuận trước thưởng của quý</td><td className="text-right">{v(fund.profitBeforeBonus)}</td></tr>
          <tr><td>Lợi nhuận lũy kế năm (các quý trước {v(fund.priorProfit)}, trừ quỹ đã trích {v(fund.priorFunds)})</td><td className="text-right">{v(fund.ytdProfit)}</td></tr>
          {result.checks.map((c) => (
            <tr key={c.label}><td>{c.label}{c.label.startsWith('Tỷ lệ nợ') ? ` (${formatPercent(fund.overdueRatio)})` : ''}</td><td className="text-right">{c.ok ? 'Đạt' : 'Không đạt'}</td></tr>
          ))}
          <tr className="font-bold"><td>Quỹ hiệu quả quý ({policy.quarterFundPct}% lợi nhuận trước thưởng)</td><td className="text-right">{v(fund.fund)}</td></tr>
          <tr><td>{fund.hasStaff ? `Tầng Ban Giám đốc (${policy.boardTierPct}%) / tầng nhân viên` : 'Toàn bộ quỹ chia cho Ban Giám đốc (chưa có nhân sự cố định ngoài BGĐ)'}</td><td className="text-right">{fund.hasStaff ? `${v(fund.boardTier)} / ${v(fund.staffTier)}` : v(fund.boardTier)}</td></tr>
          <tr><td>Chi ngay {policy.fundPayNowPct}% / giữ lại đến quyết toán năm (Điều 9c)</td><td className="text-right">{v(fund.payNow)} / {v(fund.held)}</td></tr>
        </tbody>
      </DocTable>

      {fund.contracts.length > 0 && (
        <>
          <p className="mt-3 font-bold">2. Hợp đồng ghi điểm đóng góp (Điều 7)</p>
          <DocTable>
            <thead>
              <tr><th className="w-10">STT</th><th>Công trình</th><th className="w-32">LNĐG</th><th className="w-20">Đã thu</th><th className="w-32">Ghi điểm quý này</th></tr>
            </thead>
            <tbody>
              {fund.contracts.map((c, k) => (
                <tr key={c.id}>
                  <td className="text-center">{k + 1}</td>
                  <td>{c.projectCode} - {c.title}{!c.meetsFloor ? ' (không đạt biên sàn)' : ''}</td>
                  <td className="text-right">{v(c.contribution)}</td>
                  <td className="text-right">{formatPercent(c.collectedRatio * 100)}</td>
                  <td className="text-right">{v(c.credited)}</td>
                </tr>
              ))}
            </tbody>
          </DocTable>
        </>
      )}

      <p className="mt-3 font-bold">{fund.contracts.length > 0 ? '3' : '2'}. Phân chia (Điều 9b)</p>
      <DocTable>
        <thead>
          <tr><th className="w-10">STT</th><th>Họ và tên</th><th className="w-32">Điểm / trọng số</th><th className="w-28">Được chia</th><th className="w-28">Chi ngay</th><th className="w-28">Giữ lại</th><th className="w-24">Ký nhận</th></tr>
        </thead>
        <tbody>
          {fund.lines.map((l, k) => (
            <tr key={l.id}>
              <td className="text-center">{k + 1}</td>
              <td>{l.name}<div className="text-[12px] italic">{l.tier === 'BGD' ? 'Tầng Ban Giám đốc' : 'Tầng nhân viên'}{l.title ? `, ${l.title}` : ''}{l.note ? `; ${l.note}` : ''}</div></td>
              <td className="text-right">{v(l.weight)}</td>
              <td className="text-right">{v(l.share)}</td>
              <td className="text-right">{v(l.payNow)}</td>
              <td className="text-right">{v(l.held)}</td>
              <td />
            </tr>
          ))}
          <tr className="font-bold">
            <td /><td>Tổng</td><td />
            <td className="text-right">{v(fund.lines.reduce((s, l) => s + l.share, 0))}</td>
            <td className="text-right">{v(fund.lines.reduce((s, l) => s + l.payNow, 0))}</td>
            <td className="text-right">{v(fund.lines.reduce((s, l) => s + l.held, 0))}</td>
            <td />
          </tr>
        </tbody>
      </DocTable>
      <p className="text-[14px] italic">
        Khoản chi cho thành viên Ban Giám đốc là thành viên Công ty hoặc người có liên quan phải được HĐTV chấp thuận, thành viên có liên quan không biểu quyết; Giám đốc không tự phê duyệt phần của mình (Điều 9d.1). Công ty khấu trừ thuế TNCN cùng tiền lương của tháng chi trả (Điều 9d.2).
      </p>
      {fund.note && <p>Ghi chú: {fund.note}</p>}
      <Signatures left={{ title: 'NGƯỜI LẬP', note: 'Phòng Hành chính - Kế toán' }} right={{ title: 'GIÁM ĐỐC ĐỀ XUẤT', name: fund.proposedBy?.name }} />
      <Signatures right={{ title: 'TM. HỘI ĐỒNG THÀNH VIÊN', note: 'Chủ tịch', name: fund.approvedAt ? fund.approvedBy?.name : undefined }} />
      <DocFooter code="05.1" title="Bảng phân chia Quỹ hiệu quả quý - Quy chế phân bổ lợi nhuận" />
    </>
  )
}
