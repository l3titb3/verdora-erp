import type { SessionUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { getCompany } from '@/lib/settings'
import { Badge, Card, Notice, Table, Td, Th } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Field, FormGrid, Input, Textarea } from '@/components/form'
import { cn } from '@/lib/cn'
import { formatDate, instantToDateOnly, toInputDate, todayVN } from '@/lib/rules/dates'
import {
  PROJECT_STEPS,
  belowSurvivalStandard,
  currentStep,
  isStepOverdue,
  nextWarrantyCheck,
  stepDeadline,
  warrantyCheckOverdue,
  warrantyEnd,
} from '@/lib/rules/project'
import { addProgressReport, addWarrantyCheck, saveStep } from '../../cong-trinh/actions'

/** Tiến độ công trình theo QT-KT-01: 10 bước, báo cáo tiến độ, kiểm tra bảo hành định kỳ */
export async function ProjectCard({ contractId, user }: { contractId: string; user: SessionUser }) {
  const company = await getCompany()
  const c = await prisma.contract.findUniqueOrThrow({
    where: { id: contractId },
    include: {
      projectSteps: { include: { doneBy: { select: { name: true } } } },
      progressReports: { orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], take: 10, include: { createdBy: { select: { name: true } } } },
      warrantyChecks: { orderBy: { checkDate: 'desc' }, include: { createdBy: { select: { name: true } } } },
    },
  })
  if (!c.projectCode || !['DA_KY', 'HOAN_THANH', 'THANH_LY'].includes(c.status)) return null
  const editable = can.updateProject(user, c) && c.status !== 'THANH_LY'
  const today = todayVN()
  const dates = { codeDate: c.approvedAt ? instantToDateOnly(c.approvedAt) : null, startDate: c.startDate, acceptedDate: c.completedAt ? instantToDateOnly(c.completedAt) : null }
  const records = c.projectSteps
  const current = currentStep(records)
  const latest = c.progressReports[0]
  const checkDates = c.warrantyChecks.map((w) => w.checkDate)
  const nextCheck = nextWarrantyCheck(dates.acceptedDate, c.warrantyDays, checkDates, company)
  const checkLate = warrantyCheckOverdue(dates.acceptedDate, c.warrantyDays, checkDates, today, company)
  const end = warrantyEnd(dates.acceptedDate, c.warrantyDays)
  const lastCheck = c.warrantyChecks[0]

  return (
    <Card
      title={`Tiến độ công trình ${c.projectCode} (QT-KT-01)`}
      badge={current ? <Badge tone="indigo">Đang ở bước {current}/10</Badge> : <Badge tone="green">Đã xong 10 bước</Badge>}
      actions={<span className="num text-sm text-muted">Hoàn thành {latest ? `${latest.percent}%` : '0%'}</span>}
    >
      <p className="mb-3 text-xs text-muted">Chưa bổ nhiệm PGĐ Kỹ thuật - Thi công: Giám đốc trực tiếp thực hiện phần việc của PGĐ. Hạn tính theo ngày lịch.</p>
      <Table>
        <thead>
          <tr><Th className="w-10">Bước</Th><Th>Nội dung, thực hiện, hồ sơ</Th><Th className="w-36">Hạn</Th><Th className="w-44">Tình trạng</Th></tr>
        </thead>
        <tbody>
          {PROJECT_STEPS.map((s) => {
            const rec = records.find((r) => r.step === s.step)
            const due = stepDeadline(s.step, dates, records, company)
            const late = isStepOverdue(s.step, dates, records, today, company)
            return (
              <tr key={s.step} className={cn('border-t border-line align-top', s.step === current && 'bg-indigo-50/40')}>
                <Td className="text-center font-semibold">{s.step}</Td>
                <Td>
                  <div>{s.content}</div>
                  <div className="text-xs text-muted">{s.by} · {s.standard} · Hồ sơ: {s.records}</div>
                  {(rec?.docRef || rec?.note) && <div className="mt-1 text-xs">{[rec.docRef, rec.note].filter(Boolean).join(' · ')}</div>}
                  {editable && (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-xs font-semibold text-brand">Cập nhật bước {s.step}</summary>
                      <ActionForm action={saveStep.bind(null, contractId, s.step)} submitLabel="Lưu" size="sm" className="mt-2">
                        <FormGrid>
                          <Field label="Ngày dự kiến"><Input name="plannedDate" type="date" defaultValue={toInputDate(rec?.plannedDate)} /></Field>
                          <Field label="Ngày hoàn thành"><Input name="doneDate" type="date" defaultValue={toInputDate(rec?.doneDate)} /></Field>
                          <Field label="Số, tên hồ sơ"><Input name="docRef" defaultValue={rec?.docRef ?? ''} placeholder={s.records} /></Field>
                          <Field label="Ghi chú"><Input name="note" defaultValue={rec?.note ?? ''} /></Field>
                        </FormGrid>
                      </ActionForm>
                    </details>
                  )}
                </Td>
                <Td className="text-sm">{due ? formatDate(due) : '-'}</Td>
                <Td className="text-sm">
                  {rec?.doneDate ? (
                    <Badge tone="green">Xong {formatDate(rec.doneDate)}{rec.doneBy ? ` · ${rec.doneBy.name}` : ''}</Badge>
                  ) : late ? (
                    <Badge tone="red">Quá hạn</Badge>
                  ) : rec?.plannedDate ? (
                    <span className="text-muted">Dự kiến {formatDate(rec.plannedDate)}</span>
                  ) : (
                    <span className="text-muted">Chưa làm</span>
                  )}
                </Td>
              </tr>
            )
          })}
        </tbody>
      </Table>

      <h3 className="mt-6 mb-2 font-semibold">Báo cáo tiến độ, nhật ký (bước 5)</h3>
      {c.progressReports.length ? (
        <Table>
          <thead><tr><Th className="w-24">Ngày</Th><Th className="w-20 text-right">Hoàn thành</Th><Th>Nội dung</Th><Th className="w-32">Người báo cáo</Th></tr></thead>
          <tbody>
            {c.progressReports.map((r) => (
              <tr key={r.id} className="border-t border-line align-top">
                <Td>{formatDate(r.date)}</Td>
                <Td className="num text-right">{r.percent}%</Td>
                <Td>{r.content}{r.photosLink && <> · <a href={r.photosLink} target="_blank" rel="noreferrer" className="text-brand hover:underline">Ảnh</a></>}</Td>
                <Td className="text-sm">{r.createdBy.name}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : (
        <p className="text-sm text-muted">Chưa có báo cáo tiến độ.</p>
      )}
      {editable && c.status === 'DA_KY' && (
        <details className="mt-3">
          <summary className="cursor-pointer text-sm font-semibold text-brand">+ Báo cáo tiến độ</summary>
          <ActionForm action={addProgressReport.bind(null, contractId)} submitLabel="Lưu báo cáo" size="sm" className="mt-2">
            <FormGrid>
              <Field label="Ngày" required><Input name="date" type="date" defaultValue={toInputDate(today)} required /></Field>
              <Field label="Phần trăm hoàn thành lũy kế (%)" required><Input name="percent" inputMode="decimal" defaultValue={latest ? String(latest.percent) : ''} required /></Field>
              <Field label="Nội dung công việc" className="sm:col-span-2" required><Textarea name="content" rows={2} required /></Field>
              <Field label="Đường dẫn ảnh" className="sm:col-span-2"><Input name="photosLink" placeholder="Google Drive, Zalo album..." /></Field>
            </FormGrid>
          </ActionForm>
        </details>
      )}

      <h3 className="mt-6 mb-2 font-semibold">Kiểm tra bảo hành (bước 9, BM-KD-07)</h3>
      {!dates.acceptedDate ? (
        <p className="text-sm text-muted">Bắt đầu tính bảo hành từ ngày ghi nhận nghiệm thu hoàn thành.</p>
      ) : !c.warrantyDays ? (
        <p className="text-sm text-muted">Hợp đồng không ghi thời hạn bảo hành.</p>
      ) : (
        <div className="space-y-3">
          <p className="text-sm">
            Bảo hành {c.warrantyDays} ngày, từ {formatDate(dates.acceptedDate)} đến {formatDate(end)}. Kiểm tra {company.warrantyCheckDays} ngày/lần, tỷ lệ cây sống tối thiểu {company.minSurvivalRate}%.
            {nextCheck && <> Lần kiểm tra tiếp theo: <b>{formatDate(nextCheck)}</b>.</>}
          </p>
          {checkLate && <Notice tone="red">Quá hạn kiểm tra bảo hành định kỳ (lần kiểm tra tiếp theo: {formatDate(nextCheck)}).</Notice>}
          {lastCheck && belowSurvivalStandard(lastCheck.survivalRate, company) && (
            <Notice tone="red">Lần kiểm tra gần nhất tỷ lệ cây sống {lastCheck.survivalRate}% dưới {company.minSurvivalRate}%: thay cây trong thời hạn cam kết{lastCheck.replaceBy ? ` (trước ${formatDate(lastCheck.replaceBy)})` : ''}.</Notice>
          )}
          {c.warrantyChecks.length > 0 && (
            <Table>
              <thead><tr><Th className="w-24">Ngày</Th><Th className="w-20 text-right">Kiểm tra</Th><Th className="w-20 text-right">Bất thường</Th><Th className="w-20 text-right">Tỷ lệ sống</Th><Th>Hướng xử lý, thời hạn thay thế</Th></tr></thead>
              <tbody>
                {c.warrantyChecks.map((w) => (
                  <tr key={w.id} className="border-t border-line align-top">
                    <Td>{formatDate(w.checkDate)}</Td>
                    <Td className="num text-right">{w.checkedQty}</Td>
                    <Td className="num text-right">{w.abnormalQty}</Td>
                    <Td className={cn('num text-right', belowSurvivalStandard(w.survivalRate, company) && 'font-semibold text-red-700')}>{w.survivalRate}%</Td>
                    <Td className="text-sm">{[w.note, w.replaceBy ? `thay trước ${formatDate(w.replaceBy)}` : null].filter(Boolean).join(' · ') || '-'} <span className="text-muted">· {w.createdBy.name}</span></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          {editable && (
            <details>
              <summary className="cursor-pointer text-sm font-semibold text-brand">+ Ghi kết quả kiểm tra bảo hành</summary>
              <ActionForm action={addWarrantyCheck.bind(null, contractId)} submitLabel="Lưu kết quả kiểm tra" size="sm" className="mt-2">
                <FormGrid>
                  <Field label="Ngày kiểm tra" required><Input name="checkDate" type="date" defaultValue={toInputDate(today)} required /></Field>
                  <Field label="Số lượng cây kiểm tra" required><Input name="checkedQty" inputMode="numeric" required /></Field>
                  <Field label="Số cây bất thường"><Input name="abnormalQty" inputMode="numeric" defaultValue="0" /></Field>
                  <Field label="Thời hạn thay thế"><Input name="replaceBy" type="date" /></Field>
                  <Field label="Nguyên nhân, hướng xử lý" className="sm:col-span-2"><Textarea name="note" rows={2} /></Field>
                </FormGrid>
              </ActionForm>
            </details>
          )}
        </div>
      )}
    </Card>
  )
}
