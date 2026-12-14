import { notFound } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { getCompany } from '@/lib/settings'
import { visibleOpportunity } from '@/lib/queries/access'
import { BLANK_DATE, Box, DOTS, DocFooter, DocTable, FormTitle, Letterhead, Signatures } from '@/components/doc-header'
import { SURVEY_NEEDS } from '@/lib/labels'
import { formatDate } from '@/lib/rules/dates'

export const metadata = { title: 'Phiếu khảo sát hiện trạng' }

/** BM-KD-01 Phiếu khảo sát hiện trạng (bộ biểu mẫu VERDORA v5); dữ liệu lấy từ phiếu khảo sát của cơ hội */
export default async function SurveyPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireUser()
  await visibleOpportunity(user, id)
  const [company, o] = await Promise.all([
    getCompany(),
    prisma.opportunity.findUniqueOrThrow({ where: { id }, include: { customer: true, survey: { include: { surveyor: { select: { name: true } } } } } }),
  ])
  const s = o.survey
  if (!s) notFound()
  const rows: Array<[string, string | null]> = [
    ['Diện tích, kích thước khu vực', s.areaSize],
    ['Ánh sáng (trực tiếp số giờ/ngày; tán xạ; đèn)', s.light],
    ['Hiện trạng đất, thoát nước', s.soilDrainage],
    ['Nguồn nước tưới, điện', s.waterPower],
    ['Công trình ngầm (ống, cáp), giới hạn chiều cao', s.underground],
    ['Đường vào cho xe tải, khoảng cách trung chuyển', s.access],
    ['Phong cách, ngân sách khách hàng mong muốn', s.styleBudget],
    ['Thời gian khách hàng yêu cầu', s.deadline],
    ['Rủi ro, lưu ý (gió biển, hơi mặn, điều hòa thổi trực tiếp...)', s.risks],
    ['Ảnh hiện trạng (số lượng, đường dẫn lưu)', s.photosLink],
  ]
  return (
    <>
      <Letterhead company={company} />
      <FormTitle>PHIẾU KHẢO SÁT HIỆN TRẠNG</FormTitle>
      <p>Khách hàng: <b>{o.customer.name}</b>&nbsp;&nbsp; Địa điểm: {s.location || DOTS}</p>
      <p>Ngày khảo sát: {s.surveyDate ? formatDate(s.surveyDate) : BLANK_DATE}&nbsp;&nbsp; Người khảo sát: {s.surveyor.name}</p>
      <p>Nhu cầu: {SURVEY_NEEDS.map((n) => <Box key={n} checked={s.needs.includes(n)}>{n}</Box>)}</p>
      <DocTable>
        <thead><tr className="text-center"><th className="w-12">STT</th><th className="w-[45%]">Hạng mục</th><th>Ghi nhận</th></tr></thead>
        <tbody>
          {rows.map(([label, value], i) => (
            <tr key={i}><td className="text-center">{i + 1}</td><td>{label}</td><td className="whitespace-pre-line break-all">{value ?? ''}</td></tr>
          ))}
        </tbody>
      </DocTable>
      <Signatures left={{ title: 'ĐẠI DIỆN KHÁCH HÀNG', note: '(nếu có; ký, ghi rõ họ tên)' }} right={{ title: 'NGƯỜI KHẢO SÁT', name: s.surveyor.name }} />
      <DocFooter code="BM-KD-01" title="Phiếu khảo sát hiện trạng" />
    </>
  )
}
