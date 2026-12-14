import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can, contractScope, customerScope } from '@/lib/permissions'
import { salesPeople, visibleTender } from '@/lib/queries/access'
import { Badge, buttonClass, Card, DescList, Notice, PageHeader, Table, Td, Th } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Field, FormGrid, Input, Select, Textarea } from '@/components/form'
import { TENDER_STATUS_TONE, TenderFields } from '@/components/tender-fields'
import { formatDate, formatDateTime, instantToDateOnly, todayVN, toInputDate } from '@/lib/rules/dates'
import { formatVnd } from '@/lib/rules/money'
import {
  assess,
  assessDeadline,
  parseCriteria,
  prepareDeadline,
  TENDER_CRITERIA,
  TENDER_METHOD_LABEL,
  TENDER_STATUS_LABEL,
  tenderAlerts,
} from '@/lib/rules/tender'
import { decideTender, recordResult, recordSubmission, saveAssessment, updateTender } from '../actions'

export const metadata = { title: 'Gói thầu' }

const vnd = (v: number | null) => (v != null ? `${formatVnd(v)} đồng` : null)

export default async function TenderPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser()
  const { id } = await params
  await visibleTender(user, id)
  const t = await prisma.tender.findUnique({
    where: { id },
    include: {
      segment: { select: { name: true } },
      customer: { select: { id: true, name: true } },
      owner: { select: { name: true } },
      assessedBy: { select: { name: true } },
      decidedBy: { select: { name: true } },
      contract: { select: { id: true, number: true, title: true } },
    },
  })
  if (!t) notFound()
  const track = can.trackTenders(user)
  const assessor = can.assessTenders(user)
  const director = can.decideTenders(user)
  const editable = track && (t.status === 'THEO_DOI' || t.status === 'THAM_DU')
  const resultOpen = track && t.status !== 'THEO_DOI' && t.status !== 'KHONG_THAM_DU'

  const [customers, segments, owners, contracts] = await Promise.all([
    editable ? prisma.customer.findMany({ where: { AND: [customerScope(user), { status: { not: 'NGUNG' } }] }, orderBy: { name: 'asc' }, select: { id: true, name: true, code: true } }) : [],
    editable ? prisma.segment.findMany({ orderBy: { sortOrder: 'asc' }, select: { id: true, name: true } }) : [],
    editable ? salesPeople() : [],
    resultOpen ? prisma.contract.findMany({ where: contractScope(user), orderBy: { createdAt: 'desc' }, take: 200, select: { id: true, number: true, title: true } }) : [],
  ])

  const now = new Date()
  const today = todayVN(now)
  const closingDate = t.closingAt ? instantToDateOnly(t.closingAt) : null
  const alerts = tenderAlerts({ ...t, closingDate }, today, now)
  const criteria = parseCriteria(t.criteria)
  const a = assess(criteria)
  const assessDue = assessDeadline(t.issuedDate)
  const prepDue = prepareDeadline(closingDate)

  return (
    <>
      <PageHeader
        title={t.name}
        back={{ href: '/dau-thau', label: 'Theo dõi đấu thầu' }}
        description={`${t.inviter} · ${TENDER_METHOD_LABEL[t.method]} · ${t.segment.name}`}
        actions={<Link href={`/in/danh-gia-goi-thau/${t.id}`} className={buttonClass('secondary')} target="_blank">In Phiếu đánh giá</Link>}
      />
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={TENDER_STATUS_TONE[t.status]}>{TENDER_STATUS_LABEL[t.status]}</Badge>
          {t.stateFunded && <Badge tone="amber">Vốn nhà nước, dịch vụ công ích</Badge>}
        </div>
        {alerts.map((x) => <Notice key={x} tone="red">{x}</Notice>)}
        {t.stateFunded && (
          <Notice tone="amber">
            Gói thầu sử dụng vốn nhà nước, đặt hàng dịch vụ công ích: không áp dụng mức sàn chung; giá dự thầu sau giảm giá phải bù đủ chi phí trực tiếp, chi phí chung phân bổ, chi phí bảo lãnh, thuế và có lãi; Giám đốc duyệt riêng từng gói trên Phiếu đánh giá gói thầu (QT-KD-01 mục 3). Công ty không ký hợp đồng môi giới và không chi cho bên môi giới ngoài Công ty (03.12).
          </Notice>
        )}

        <Card title="Thông tin gói thầu (bước 1)">
          <DescList
            items={[
              ['Bên mời thầu', t.inviter],
              ['Chủ đầu tư', t.investor],
              ['Khách hàng trong danh mục', t.customer ? <Link href={`/khach-hang/${t.customer.id}`} className="text-brand hover:underline">{t.customer.name}</Link> : null],
              ['Số thông báo, mã gói thầu', t.noticeNo],
              ['Đường dẫn', t.link ? <a href={t.link} target="_blank" rel="noreferrer" className="text-brand hover:underline">{t.link}</a> : null],
              ['Giá gói thầu', vnd(t.packageValue)],
              ['Ngày phát hành HSMT', t.issuedDate ? formatDate(t.issuedDate) : null],
              ['Thời điểm đóng thầu', t.closingAt ? formatDateTime(t.closingAt) : null],
              ['Nộp qua Hệ thống mạng đấu thầu quốc gia', t.eProcurement ? 'Có' : 'Không (hồ sơ mời thầu cho phép nộp trực tiếp)'],
              ['Người phụ trách', t.owner?.name],
            ]}
          />
          {editable && (
            <details className="mt-4">
              <summary className="cursor-pointer text-sm font-semibold text-brand">Sửa thông tin gói thầu</summary>
              <ActionForm action={updateTender.bind(null, t.id)} submitLabel="Lưu thông tin" className="mt-3">
                <TenderFields tender={t} customers={customers} segments={segments} owners={owners} />
              </ActionForm>
            </details>
          )}
        </Card>

        <Card title="Phiếu đánh giá gói thầu (bước 2)" badge={t.assessedAt ? <Badge tone={a.failed.length ? 'orange' : 'green'}>Đạt {a.passed}/8</Badge> : undefined}>
          <p className="mb-3 text-sm text-muted">
            Đánh giá sơ bộ: phù hợp năng lực, ngành nghề, kinh nghiệm hợp đồng tương tự, yêu cầu tài chính, bảo lãnh, thời gian thi công, dòng tiền. Thực hiện: PGĐ Kinh doanh; PGĐ Kỹ thuật - Thi công (chưa bổ nhiệm: Giám đốc). Thời hạn: trong 02 ngày từ khi phát hành HSMT
            {assessDue ? `, tức đến ${formatDate(assessDue)}` : ''}.
          </p>
          {assessor && !t.decidedAt ? (
            <ActionForm action={saveAssessment.bind(null, t.id)} submitLabel={t.assessedAt ? 'Lưu lại phiếu đánh giá' : 'Lưu phiếu đánh giá'}>
              <Table>
                <thead>
                  <tr><Th>STT</Th><Th>Tiêu chí</Th><Th>Đạt / Không</Th><Th>Ghi chú</Th></tr>
                </thead>
                <tbody>
                  {TENDER_CRITERIA.map((c, i) => (
                    <tr key={c} className="border-t border-line align-top">
                      <Td className="num">{i + 1}</Td>
                      <Td className="text-sm">{c}</Td>
                      <Td>
                        <div className="flex gap-3 whitespace-nowrap text-sm">
                          <label className="inline-flex items-center gap-1"><input type="radio" name={`c${i + 1}`} value="dat" defaultChecked={criteria[i].ok === true} aria-label={`Tiêu chí ${i + 1} đạt`} /> Đạt</label>
                          <label className="inline-flex items-center gap-1"><input type="radio" name={`c${i + 1}`} value="khong" defaultChecked={criteria[i].ok === false} aria-label={`Tiêu chí ${i + 1} không đạt`} /> Không</label>
                        </div>
                      </Td>
                      <Td><Input name={`n${i + 1}`} defaultValue={criteria[i].note} aria-label={`Ghi chú tiêu chí ${i + 1}`} /></Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              <Field label="Ý kiến đề xuất của người đánh giá"><Textarea name="assessmentNote" defaultValue={t.assessmentNote ?? ''} /></Field>
            </ActionForm>
          ) : (
            <Table>
              <thead>
                <tr><Th>STT</Th><Th>Tiêu chí</Th><Th>Đạt / Không</Th><Th>Ghi chú</Th></tr>
              </thead>
              <tbody>
                {TENDER_CRITERIA.map((c, i) => (
                  <tr key={c} className="border-t border-line align-top">
                    <Td className="num">{i + 1}</Td>
                    <Td className="text-sm">{c}</Td>
                    <Td>{criteria[i].ok === true ? <Badge tone="green">Đạt</Badge> : criteria[i].ok === false ? <Badge tone="red">Không</Badge> : <span className="text-sm text-muted">Chưa đánh giá</span>}</Td>
                    <Td className="text-sm">{criteria[i].note}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          {t.assessedAt && (
            <p className="mt-3 text-sm text-muted">
              Người đánh giá: {t.assessedBy?.name} · {formatDateTime(t.assessedAt)}
              {t.assessmentNote ? ` · Đề xuất: ${t.assessmentNote}` : ''}
            </p>
          )}
        </Card>

        <Card title="Quyết định tham dự (bước 3)">
          {t.decidedAt ? (
            <p className="text-sm">
              <strong>{t.status === 'KHONG_THAM_DU' ? 'Không tham dự' : 'Tham dự'}</strong> · Giám đốc {t.decidedBy?.name} · {formatDateTime(t.decidedAt)}
              {t.decisionNote ? ` · ${t.decisionNote}` : ''}
            </p>
          ) : director && t.status === 'THEO_DOI' && t.assessedAt ? (
            <div className="space-y-4">
              {a.failed.length > 0 && <Notice tone="amber">Tiêu chí không đạt: {a.failed.join(', ')}. Quyết định tham dự phải ghi lý do.</Notice>}
              <ActionForm action={decideTender.bind(null, t.id, true)} submitLabel="Quyết định tham dự">
                <Field label="Ý kiến của Giám đốc khi quyết định tham dự"><Textarea name="decisionNote" /></Field>
              </ActionForm>
              <ActionForm action={decideTender.bind(null, t.id, false)} submitLabel="Quyết định không tham dự" variant="secondary">
                <Field label="Lý do không tham dự"><Textarea name="decisionNote" /></Field>
              </ActionForm>
            </div>
          ) : (
            <p className="text-sm text-muted">{t.assessedAt ? 'Chờ Giám đốc quyết định (theo đề xuất của PGĐ Kinh doanh, PGĐ Kỹ thuật - Thi công).' : 'Chờ Phiếu đánh giá gói thầu.'}</p>
          )}
        </Card>

        {(t.status === 'THAM_DU' || t.submittedAt) && (
          <Card title="Hồ sơ dự thầu, bảo lãnh, nộp thầu (bước 4 - 7)">
            <p className="mb-3 text-sm text-muted">
              Hoàn thành hồ sơ dự thầu trước hạn đóng thầu tối thiểu 01 ngày{prepDue ? ` (đến ${formatDate(prepDue)})` : ''}. Giám đốc mở bảo lãnh dự thầu (nếu hồ sơ mời thầu yêu cầu), rà soát chéo, phê duyệt giá dự thầu và nộp hồ sơ
              {t.eProcurement ? ' qua Hệ thống mạng đấu thầu quốc gia' : ''} trước giờ đóng thầu.
            </p>
            {t.submittedAt ? (
              <DescList
                items={[
                  ['Giá dự thầu đã phê duyệt', vnd(t.bidPrice)],
                  ['Thời điểm nộp', formatDateTime(t.submittedAt)],
                  ['Biên nhận nộp thầu', t.submissionRef],
                  ['Bảo lãnh dự thầu', t.bidSecurityAmount != null ? `${formatVnd(t.bidSecurityAmount)} đồng${t.bidSecurityBank ? ` · ${t.bidSecurityBank}` : ''}${t.bidSecurityRef ? ` · số ${t.bidSecurityRef}` : ''}` : null],
                  ['Bảo lãnh dự thầu hết hiệu lực', t.bidSecurityExpiry ? formatDate(t.bidSecurityExpiry) : null],
                ]}
              />
            ) : director ? (
              <ActionForm action={recordSubmission.bind(null, t.id)} submitLabel="Ghi nộp hồ sơ dự thầu">
                <FormGrid>
                  <Field label="Giá dự thầu đã phê duyệt (đồng)" required><Input name="bidPrice" inputMode="numeric" required /></Field>
                  <Field label="Thời điểm nộp (giờ Việt Nam)" required><Input name="submittedAt" type="datetime-local" required /></Field>
                  <Field label="Số biên nhận nộp thầu" required><Input name="submissionRef" required /></Field>
                  <Field label="Giá trị bảo lãnh dự thầu (đồng)"><Input name="bidSecurityAmount" inputMode="numeric" /></Field>
                  <Field label="Ngân hàng phát hành bảo lãnh"><Input name="bidSecurityBank" /></Field>
                  <Field label="Số thư bảo lãnh"><Input name="bidSecurityRef" /></Field>
                  <Field label="Bảo lãnh dự thầu hết hiệu lực ngày"><Input name="bidSecurityExpiry" type="date" /></Field>
                </FormGrid>
              </ActionForm>
            ) : (
              <p className="text-sm text-muted">Chờ Giám đốc phê duyệt giá dự thầu và nộp hồ sơ.</p>
            )}
          </Card>
        )}

        {(resultOpen || t.resultDate) && (
          <Card title="Kết quả, hợp đồng, lưu hồ sơ (bước 8 - 10)">
            <p className="mb-3 text-sm text-muted">
              Ký hợp đồng theo thông báo trúng thầu (vượt hạn mức của Giám đốc: Chủ tịch HĐTV phê duyệt trước khi ký); nộp bảo lãnh thực hiện hợp đồng; cấp mã công trình. Lưu hồ sơ gói thầu, cả gói không trúng, để rút kinh nghiệm và làm hồ sơ năng lực.
            </p>
            {t.resultDate && (
              <DescList
                items={[
                  ['Kết quả', TENDER_STATUS_LABEL[t.status]],
                  ['Ngày có kết quả', formatDate(t.resultDate)],
                  ['Nhà thầu trúng thầu', t.winnerName],
                  ['Giá trúng thầu', vnd(t.winnerPrice)],
                  ['Bảo lãnh thực hiện hợp đồng', vnd(t.perfSecurityAmount)],
                  ['Bảo lãnh thực hiện hợp đồng hết hiệu lực', t.perfSecurityExpiry ? formatDate(t.perfSecurityExpiry) : null],
                  ['Hợp đồng', t.contract ? <Link href={`/hop-dong/${t.contract.id}`} className="text-brand hover:underline">{t.contract.number} · {t.contract.title}</Link> : null],
                  ['Rút kinh nghiệm', t.lessons],
                ]}
              />
            )}
            {resultOpen && (
              <details className="mt-4" open={!t.resultDate}>
                <summary className="cursor-pointer text-sm font-semibold text-brand">{t.resultDate ? 'Sửa kết quả' : 'Ghi kết quả'}</summary>
                <ActionForm action={recordResult.bind(null, t.id)} submitLabel="Lưu kết quả" className="mt-3">
                  <FormGrid>
                    <Field label="Kết quả" required>
                      <Select
                        name="result"
                        required
                        defaultValue={t.resultDate ? t.status : ''}
                        placeholder="Chọn"
                        options={(['TRUNG_THAU', 'KHONG_TRUNG', 'HUY'] as const).map((s) => ({ value: s, label: TENDER_STATUS_LABEL[s] }))}
                      />
                    </Field>
                    <Field label="Ngày có kết quả" required><Input name="resultDate" type="date" defaultValue={toInputDate(t.resultDate)} required /></Field>
                    <Field label="Nhà thầu trúng thầu"><Input name="winnerName" defaultValue={t.winnerName ?? ''} /></Field>
                    <Field label="Giá trúng thầu (đồng)"><Input name="winnerPrice" inputMode="numeric" defaultValue={t.winnerPrice != null ? String(t.winnerPrice) : ''} /></Field>
                    <Field label="Bảo lãnh thực hiện hợp đồng (đồng)"><Input name="perfSecurityAmount" inputMode="numeric" defaultValue={t.perfSecurityAmount != null ? String(t.perfSecurityAmount) : ''} /></Field>
                    <Field label="Bảo lãnh thực hiện hợp đồng hết hiệu lực ngày"><Input name="perfSecurityExpiry" type="date" defaultValue={toInputDate(t.perfSecurityExpiry)} /></Field>
                    <Field label="Hợp đồng đã ký" hint="Lập hợp đồng tại mục Hợp đồng rồi gắn vào đây">
                      <Select name="contractId" defaultValue={t.contractId ?? ''} placeholder="Chưa có" options={contracts.map((c) => ({ value: c.id, label: `${c.number} · ${c.title}` }))} />
                    </Field>
                  </FormGrid>
                  <Field label="Rút kinh nghiệm"><Textarea name="lessons" defaultValue={t.lessons ?? ''} /></Field>
                </ActionForm>
              </details>
            )}
          </Card>
        )}
      </div>
    </>
  )
}

