import { requireUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { getCompany } from '@/lib/settings'
import { Card, DescList, Notice, PageHeader, RuleBadge } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Checkbox, Field, FormGrid, Input } from '@/components/form'
import { formatVnd } from '@/lib/rules/money'
import { hdtvContractThreshold } from '@/lib/rules/approval'
import { saveCompany } from '../actions'

export const metadata = { title: 'Thông tin công ty' }

export default async function CompanyPage() {
  const user = await requireUser()
  const c = await getCompany()
  const edit = can.manageSettings(user)
  const params = (
    <DescList
      items={[
        ['Thuế suất GTGT mặc định', `${c.defaultVatRate}%`],
        ['Báo giá trình Giám đốc từ', `${formatVnd(c.quoteGdThreshold)} đ (gồm VAT)`],
        ['PGĐ Kinh doanh (khi bổ nhiệm) ký hợp đồng dưới', `${formatVnd(c.pgdSignLimit)} đ (QT-KD-01 bước 7)`],
        ['Giám đốc ký hợp đồng dưới', `${formatVnd(c.gdSignLimit)} đ; từ mức này CT HĐTV phê duyệt (QT-KD-01 bước 7)`],
        ['Hợp đồng cần HĐTV thông qua từ', `${formatVnd(hdtvContractThreshold(c))} đ = ${c.hdtvContractPct}% tổng tài sản ${formatVnd(c.totalAssets)} đ (Điều lệ Điều 12.2.d)`],
        ['PGĐ Kinh doanh duyệt hạn mức nợ đến', `${formatVnd(c.pgdCreditLimit)} đ/khách hàng`],
        ['Ngưỡng nợ quá hạn trên 30 ngày', `${c.overdueRatioLimit}% tổng nợ phải thu`],
        ['Hiệu lực báo giá', `${c.quoteValidDays} ngày`],
        ['Chi phí chung phân bổ (CPC)', `${c.overheadRate}% doanh thu (Quy chế 05.1 Điều 3)`],
        ['Tồn quỹ tiền mặt tối đa', `${formatVnd(c.cashFundLimit)} đ`],
        ['Môi giới: mức chi giảm không thấp hơn', `${c.brokerMinRate}% (QC-KD-01 Điều 5.3)`],
        ['Môi giới: bảo lưu đăng ký', `${c.brokerReserveDays} ngày`],
        ['Môi giới: chi đợt 1', `${c.brokerFirstPct}% khoản chi, không vượt ${c.brokerDepositCap}% tiền cọc`],
        ['HĐ môi giới bên ngoài cần CT HĐTV chấp thuận từ', `${formatVnd(c.brokerChairLimit)} đ khoản chi dự kiến`],
        ['Dự toán: cảnh báo bảng giá vật liệu cũ hơn', `${c.estimatePriceStaleMonths} tháng`],
        ['Công trình: mua ngoài dự toán chờ GĐ duyệt khi trên', `${formatVnd(c.offBudgetApprovalLimit)} đ/lần (QT-KT-01 mục 4)`],
        ['Công trình: chi ngoài dự toán báo cáo CT HĐTV từ', `${formatVnd(c.offBudgetChairReport)} đ/lần (Quy chế tài chính Điều 8)`],
        ['Công trình: vượt dự toán báo cáo GĐ từ', `${c.overrunReportPct}% (QT-KT-01 mục 4)`],
        ['Dự phòng bảo hành cây', `${c.warrantyReservePct}% doanh thu có cam kết bảo hành (Quy chế tài chính Điều 11.3)`],
        ['Lập Bảng quyết toán trong', `${c.settlementDays} ngày sau nghiệm thu (05.1 Điều 4.3)`],
        ['Bảo hành: kiểm tra định kỳ, tỷ lệ cây sống tối thiểu', `${c.warrantyCheckDays} ngày/lần, ${c.minSurvivalRate}% (QT-KT-01 bước 9)`],
        ['Nhắc trước hạn hợp đồng lao động, kỳ xét nâng bậc', `${c.laborWarnDays} ngày (02.4 Điều 3c khoản 4)`],
      ]}
    />
  )
  if (!edit) {
    return (
      <>
        <PageHeader title="Thông tin công ty" />
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          <Card title={c.name}>
            <DescList items={[['Dòng giới thiệu', c.slogan], ['Mã số thuế', c.taxCode], ['Địa chỉ', c.address], ['Điện thoại', c.phone], ['Email', c.email], ['Tên nước ngoài', c.englishName], ['Người đại diện theo pháp luật', `${c.legalRep} - ${c.legalRepTitle}`], ['Giám đốc', c.director], ['Chủ tịch HĐTV', c.chairman], ['Tài khoản', c.bankAccount ? `${c.bankAccount} - ${c.bankName}` : null]]} />
          </Card>
          <Card title="Tham số quy chế" badge={<RuleBadge />}>{params}</Card>
        </div>
      </>
    )
  }
  return (
    <>
      <PageHeader title="Thông tin công ty, tham số" description="Thông tin in trên báo giá, đề nghị thanh toán, đối chiếu công nợ; ngưỡng phê duyệt theo quy chế." />
      <div className="mb-6"><Notice>Chỉ thay đổi các ngưỡng phê duyệt khi HĐTV hoặc Giám đốc đã ban hành văn bản sửa đổi quy chế, giấy ủy quyền tương ứng. Mức chi, điều kiện chi môi giới do HĐTV quyết định (QC-KD-01 Điều 8.4).</Notice></div>
      <ActionForm action={saveCompany} submitLabel="Lưu">
        <Card title="Thông tin doanh nghiệp">
          <FormGrid>
            <Field label="Tên doanh nghiệp" className="sm:col-span-2"><Input name="name" defaultValue={c.name} required /></Field>
            <Field label="Tên nước ngoài (theo GCN ĐKDN)" className="sm:col-span-2"><Input name="englishName" defaultValue={c.englishName ?? ''} /></Field>
            <Field label="Dòng giới thiệu trên tiêu đề chứng từ" className="sm:col-span-2"><Input name="slogan" defaultValue={c.slogan ?? ''} /></Field>
            <Field label="Mã số thuế"><Input name="taxCode" defaultValue={c.taxCode} required /></Field>
            <Field label="Điện thoại"><Input name="phone" defaultValue={c.phone} required /></Field>
            <Field label="Địa chỉ trụ sở" className="sm:col-span-2"><Input name="address" defaultValue={c.address} required /></Field>
            <Field label="Email"><Input name="email" defaultValue={c.email} required /></Field>
            <Field label="Giám đốc"><Input name="director" defaultValue={c.director} required /></Field>
            <Field label="Chủ tịch HĐTV"><Input name="chairman" defaultValue={c.chairman ?? ''} /></Field>
            <Field label="Người đại diện theo pháp luật"><Input name="legalRep" defaultValue={c.legalRep} required /></Field>
            <Field label="Chức danh người đại diện"><Input name="legalRepTitle" defaultValue={c.legalRepTitle} required /></Field>
            <Field label="Số tài khoản ngân hàng"><Input name="bankAccount" defaultValue={c.bankAccount ?? ''} /></Field>
            <Field label="Tại ngân hàng"><Input name="bankName" defaultValue={c.bankName ?? ''} /></Field>
          </FormGrid>
        </Card>
        <Card title="Tham số quy chế" badge={<RuleBadge />}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Thuế GTGT mặc định (%)" hint="Kế toán xác nhận theo mặt hàng, thời kỳ"><Input name="defaultVatRate" defaultValue={c.defaultVatRate} inputMode="decimal" /></Field>
            <Field label="Báo giá trình GĐ từ (đồng)" hint="QT-KD-01 bước 5"><Input name="quoteGdThreshold" defaultValue={c.quoteGdThreshold} inputMode="numeric" /></Field>
            <Field label="PGĐ KD ký HĐ dưới (đồng)" hint="Khi bổ nhiệm PGĐ KD, theo GUQ của GĐ"><Input name="pgdSignLimit" defaultValue={c.pgdSignLimit} inputMode="numeric" /></Field>
            <Field label="GĐ ký HĐ dưới (đồng)" hint="Từ mức này CT HĐTV phê duyệt"><Input name="gdSignLimit" defaultValue={c.gdSignLimit} inputMode="numeric" /></Field>
            <Field label="Tổng tài sản BCTC gần nhất (đồng)" hint="Chưa có BCTC: tạm lấy vốn điều lệ"><Input name="totalAssets" defaultValue={c.totalAssets} inputMode="numeric" /></Field>
            <Field label="HĐ cần HĐTV thông qua từ (% tổng tài sản)" hint="Điều lệ Điều 12.2.d"><Input name="hdtvContractPct" defaultValue={c.hdtvContractPct} inputMode="decimal" /></Field>
            <Field label="PGĐ KD duyệt nợ đến (đồng)" hint="Điều 6 Quy chế tài chính"><Input name="pgdCreditLimit" defaultValue={c.pgdCreditLimit} inputMode="numeric" /></Field>
            <Field label="Ngưỡng nợ quá hạn > 30 ngày (%)" hint="Quy chế 05.1 Điều 9 khoản 1"><Input name="overdueRatioLimit" defaultValue={c.overdueRatioLimit} inputMode="decimal" /></Field>
            <Field label="Hiệu lực báo giá (ngày)"><Input name="quoteValidDays" defaultValue={c.quoteValidDays} inputMode="numeric" /></Field>
            <Field label="Chi phí chung phân bổ (% DT)" hint="Giám đốc công bố đầu năm (05.1 Điều 3)"><Input name="overheadRate" defaultValue={c.overheadRate} inputMode="decimal" /></Field>
            <Field label="Tồn quỹ tiền mặt tối đa (đồng)" hint="Quy chế tài chính Điều 12"><Input name="cashFundLimit" defaultValue={c.cashFundLimit} inputMode="numeric" /></Field>
          </div>
          <h3 className="mb-3 mt-6 text-sm font-bold">Chi phí môi giới, phát triển khách hàng (QC-KD-01)</h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Mức chi giảm không thấp hơn (%)" hint="Điều 5.3"><Input name="brokerMinRate" defaultValue={c.brokerMinRate} inputMode="decimal" /></Field>
            <Field label="Bảo lưu đăng ký (ngày)" hint="Điều 5.1"><Input name="brokerReserveDays" defaultValue={c.brokerReserveDays} inputMode="numeric" /></Field>
            <Field label="Đợt 1: % khoản chi" hint="Điều 6.1"><Input name="brokerFirstPct" defaultValue={c.brokerFirstPct} inputMode="decimal" /></Field>
            <Field label="Đợt 1: không vượt % tiền cọc" hint="Điều 6.1"><Input name="brokerDepositCap" defaultValue={c.brokerDepositCap} inputMode="decimal" /></Field>
            <Field label="HĐMG bên ngoài cần CT HĐTV từ (đồng)" hint="Điều 8.1"><Input name="brokerChairLimit" defaultValue={c.brokerChairLimit} inputMode="numeric" /></Field>
          </div>
          <h3 className="mb-3 mt-6 text-sm font-bold">Dự toán theo định mức</h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Cảnh báo bảng giá vật liệu cũ hơn (tháng)" hint="0: không cảnh báo"><Input name="estimatePriceStaleMonths" defaultValue={c.estimatePriceStaleMonths} inputMode="numeric" /></Field>
          </div>
          <h3 className="mb-3 mt-6 text-sm font-bold">Công trình: dự toán, quyết toán, bảo hành (QT-KT-01; Quy chế tài chính 01.3; 05.1)</h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Mua ngoài dự toán chờ GĐ duyệt khi trên (đồng/lần)" hint="QT-KT-01 mục 4"><Input name="offBudgetApprovalLimit" defaultValue={c.offBudgetApprovalLimit} inputMode="numeric" /></Field>
            <Field label="Chi ngoài dự toán báo cáo CT HĐTV từ (đồng/lần)" hint="Quy chế tài chính Điều 8"><Input name="offBudgetChairReport" defaultValue={c.offBudgetChairReport} inputMode="numeric" /></Field>
            <Field label="Vượt dự toán báo cáo GĐ từ (%)" hint="QT-KT-01 mục 4"><Input name="overrunReportPct" defaultValue={c.overrunReportPct} inputMode="decimal" /></Field>
            <Field label="Dự phòng bảo hành cây (% DT)" hint="Quy chế tài chính Điều 11.3"><Input name="warrantyReservePct" defaultValue={c.warrantyReservePct} inputMode="decimal" /></Field>
            <Field label="Lập quyết toán trong (ngày sau nghiệm thu)" hint="05.1 Điều 4.3; QT-KT-01 bước 8"><Input name="settlementDays" defaultValue={c.settlementDays} inputMode="numeric" /></Field>
            <Field label="Kiểm tra bảo hành (ngày/lần)" hint="QT-KT-01 bước 9"><Input name="warrantyCheckDays" defaultValue={c.warrantyCheckDays} inputMode="numeric" /></Field>
            <Field label="Tỷ lệ cây sống tối thiểu (%)" hint="QT-KT-01 bước 9"><Input name="minSurvivalRate" defaultValue={c.minSurvivalRate} inputMode="decimal" /></Field>
          </div>
          <p className="mt-2 text-xs text-muted">Công trình đã chốt quyết toán giữ tỷ lệ chi phí chung, dự phòng bảo hành tại ngày chốt.</p>
          <h3 className="mb-3 mt-6 text-sm font-bold">Nhân sự</h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Nhắc trước hạn HĐLĐ, kỳ nâng bậc (ngày)" hint="02.4 Điều 3c khoản 4: trước khi hết hạn 30 ngày"><Input name="laborWarnDays" defaultValue={c.laborWarnDays} inputMode="numeric" /></Field>
          </div>
          <div className="mt-4">
            <Checkbox name="demoData" label="Đang dùng dữ liệu mẫu (hiện dải cảnh báo trên mọi trang)" defaultChecked={c.demoData} />
          </div>
        </Card>
      </ActionForm>
    </>
  )
}
