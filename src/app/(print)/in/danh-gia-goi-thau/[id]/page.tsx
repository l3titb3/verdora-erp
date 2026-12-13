import { notFound } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { getCompany } from '@/lib/settings'
import { visibleTender } from '@/lib/queries/access'
import { Box, DocFooter, DocTable, FormTitle, Letterhead, Signatures, SHORT_DOTS } from '@/components/doc-header'
import { formatDate, formatDateTime } from '@/lib/rules/dates'
import { formatVnd } from '@/lib/rules/money'
import { parseCriteria, TENDER_CRITERIA, TENDER_METHOD_LABEL } from '@/lib/rules/tender'

export const metadata = { title: 'Phiếu đánh giá gói thầu' }

/** Phiếu đánh giá gói thầu (Go/No go): QT-KD-02 mục 4 (hồ sơ 03.6) */
export default async function TenderAssessmentPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser()
  const { id } = await params
  await visibleTender(user, id)
  const [company, t] = await Promise.all([
    getCompany(),
    prisma.tender.findUnique({ where: { id }, include: { assessedBy: { select: { name: true } }, decidedBy: { select: { name: true } } } }),
  ])
  if (!t) notFound()
  const criteria = parseCriteria(t.criteria)
  const decided = t.decidedAt != null
  const go = decided && t.status !== 'KHONG_THAM_DU'
  return (
    <>
      <Letterhead company={company} />
      <FormTitle>PHIẾU ĐÁNH GIÁ GÓI THẦU (GO/NO GO)</FormTitle>
      <p className="text-center">Quy trình tham dự thầu QT-KD-02 - mục 4</p>
      <p>Tên gói thầu: <b>{t.name}</b></p>
      <p>Bên mời thầu: {t.inviter}{t.investor ? `; chủ đầu tư: ${t.investor}` : ''}</p>
      <p>
        Hình thức: {TENDER_METHOD_LABEL[t.method]}&nbsp;&nbsp; Số thông báo: {t.noticeNo ?? SHORT_DOTS}&nbsp;&nbsp; Giá gói thầu: {t.packageValue != null ? `${formatVnd(t.packageValue)} đồng` : SHORT_DOTS}
      </p>
      <p>
        Ngày phát hành HSMT: {t.issuedDate ? formatDate(t.issuedDate) : SHORT_DOTS}&nbsp;&nbsp; Đóng thầu: {t.closingAt ? formatDateTime(t.closingAt) : SHORT_DOTS}
        {t.stateFunded ? '. Gói thầu sử dụng vốn nhà nước, dịch vụ công ích.' : ''}
      </p>
      <DocTable>
        <thead>
          <tr className="text-center"><th className="w-12">STT</th><th>Tiêu chí</th><th className="w-28">Đạt / Không</th><th className="w-56">Ghi chú</th></tr>
        </thead>
        <tbody>
          {TENDER_CRITERIA.map((c, i) => (
            <tr key={c}>
              <td className="text-center">{i + 1}</td>
              <td>{c}</td>
              <td className="text-center">{criteria[i].ok === true ? 'Đạt' : criteria[i].ok === false ? 'Không' : ''}</td>
              <td>{criteria[i].note}</td>
            </tr>
          ))}
        </tbody>
      </DocTable>
      <p>
        Người đánh giá: {t.assessedBy?.name ?? SHORT_DOTS}{t.assessedAt ? ` - ${formatDateTime(t.assessedAt)}` : ''}
        {t.assessmentNote ? `. Đề xuất: ${t.assessmentNote}` : ''}
      </p>
      <p>
        Kết luận: <Box checked={decided && go}>Tham dự</Box> <Box checked={decided && !go}>Không tham dự</Box>
        {t.decisionNote ? ` Ý kiến của Giám đốc: ${t.decisionNote}` : ''}
      </p>
      <Signatures right={{ title: 'GIÁM ĐỐC', name: t.decidedBy?.name }} />
      <DocFooter code="QT-KD-02" title="Phiếu đánh giá gói thầu" />
    </>
  )
}
