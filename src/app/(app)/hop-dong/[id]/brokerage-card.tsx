import Link from 'next/link'
import { Printer } from 'lucide-react'
import type { SessionUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { contractBrokerStatus, brokerParty } from '@/lib/queries/brokerage'
import { Badge, Card, DescList, Notice, Table, Td, Th, buttonClass } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Field, FormGrid, Input } from '@/components/form'
import { BROKER_KIND_LABEL, PAYOUT_STATUS_LABEL } from '@/lib/labels'
import { formatVnd } from '@/lib/rules/money'
import { formatDate, toInputDate, todayVN } from '@/lib/rules/dates'
import { canApprovePayout, payoutApproverLevel } from '@/lib/rules/brokerage'
import { payoutStatusTone } from '@/lib/tones'
import { approvePayout, cancelPayout, chairApproveRegistration, payPayout, requestPayout } from '../../moi-gioi/actions'

/** Chi phí môi giới, phát triển khách hàng của hợp đồng (QC-KD-01 Điều 5 - 8) */
export async function BrokerageCard({ contractId, user }: { contractId: string; user: SessionUser }) {
  const st = await contractBrokerStatus(contractId)
  const { contract: c, registration: r, company } = st
  if (!r) return null
  const party = brokerParty(r)
  const approver = payoutApproverLevel(party) === 'CHU_TICH' ? 'Chủ tịch HĐTV' : 'Giám đốc'
  const signed = ['DA_KY', 'HOAN_THANH', 'THANH_LY'].includes(c.status)
  const chairMissing = st.chairMissing
  const today = todayVN()

  return (
    <Card
      title="Chi phí môi giới, phát triển khách hàng (QC-KD-01)"
      actions={
        signed && (
          <Link href={`/in/bien-ban-moi-gioi/${contractId}`} target="_blank" className={buttonClass('secondary', 'sm')}>
            <Printer className="size-4" /> Biên bản xác nhận (BBMG)
          </Link>
        )
      }
    >
      <DescList
        items={[
          ['Người mang về', <span key="n">{r.name} <span className="text-muted">· {BROKER_KIND_LABEL[r.kind]}</span></span>],
          ['Phiếu BM-KD-13', <Link key="o" href={`/co-hoi/${r.opportunityId}`} className="text-brand hover:underline">Đăng ký {formatDate(r.registeredAt)}, {r.confirmedAt ? 'đã xác nhận' : 'chưa xác nhận'}</Link>],
          ...(r.agreementNo ? [['Hợp đồng môi giới', r.agreementNo] as [string, string]] : []),
          ['Mức chi, khoản chi', c.brokerFee > 0 ? `${c.brokerRate.toLocaleString('vi-VN')}% x ${formatVnd(c.value)} = ${formatVnd(c.brokerFee)} đ` : 'Không áp dụng'],
          ['Tiền đặt cọc / tạm ứng đã nhận', `${formatVnd(st.deposit)} đ`],
          ['Tiền đã thu của hợp đồng', `${formatVnd(st.collected)} đ / ${formatVnd(c.total)} đ`],
          ['Được hưởng lũy kế theo tiền thu', <b key="e">{formatVnd(st.entitled)} đ</b>],
          ['Đã đề nghị / đã chuyển khoản', `${formatVnd(st.requested)} đ / ${formatVnd(st.paid)} đ`],
          ['Thẩm quyền duyệt chi', `${approver}; người hưởng không tự duyệt (Điều 8.1)`],
        ]}
      />
      <div className="mt-3 space-y-2">
        {!r.confirmedAt && <Notice>Phiếu BM-KD-13 chưa được Giám đốc xác nhận: chưa lập đề nghị chi.</Notice>}
        {chairMissing && <Notice tone="red">Hợp đồng môi giới bên ngoài có khoản chi từ {formatVnd(company.brokerChairLimit)} đồng: cần Chủ tịch HĐTV chấp thuận (Điều 8.1).</Notice>}
        {chairMissing && user.isChairman && <ActionForm action={chairApproveRegistration.bind(null, r.id)} submitLabel="Chủ tịch HĐTV chấp thuận HĐMG" size="sm" variant="secondary" />}
        {signed && c.brokerFee > 0 && st.deposit <= 0 && <Notice>Chưa nhận tiền đặt cọc / tạm ứng: chưa phát sinh quyền hưởng (Điều 5.2).</Notice>}
      </div>

      {c.brokerPayouts.length > 0 && (
        <div className="mt-4">
          <Table>
            <thead><tr><Th>Đề nghị</Th><Th className="text-right">Số tiền</Th><Th>Trạng thái</Th><Th className="w-44" /></tr></thead>
            <tbody>
              {c.brokerPayouts.map((p) => {
                const mayApprove = p.status === 'DE_NGHI' && canApprovePayout(user, party)
                return (
                  <tr key={p.id} className="align-top">
                    <Td className="whitespace-nowrap">{formatDate(p.requestedAt)}<div className="text-xs text-muted">{p.requestedBy.name}</div>{p.note && <div className="text-xs text-muted">{p.note}</div>}</Td>
                    <Td className="num text-right">{formatVnd(p.amount)}{p.taxWithheld > 0 && <div className="text-xs text-muted">Thuế TNCN {formatVnd(p.taxWithheld)}</div>}</Td>
                    <Td>
                      <Badge tone={payoutStatusTone(p.status)}>{PAYOUT_STATUS_LABEL[p.status]}</Badge>
                      {p.approvedBy && <div className="mt-1 text-xs text-muted">Duyệt: {p.approvedBy.name}</div>}
                      {p.paidDate && <div className="text-xs text-muted">Chuyển khoản {formatDate(p.paidDate)} · {p.transferRef}{p.invoiceNo ? ` · HĐ ${p.invoiceNo}` : ''}</div>}
                    </Td>
                    <Td className="space-y-2">
                      {mayApprove && <ActionForm action={approvePayout.bind(null, p.id)} submitLabel="Duyệt chi" size="sm" />}
                      {p.status === 'DA_DUYET' && can.managePayouts(user) && (
                        <details>
                          <summary className="cursor-pointer text-sm font-semibold text-brand">Ghi chuyển khoản</summary>
                          <div className="mt-2 w-64">
                            <ActionForm action={payPayout.bind(null, p.id)} submitLabel="Đã chuyển khoản" size="sm">
                              <Field label="Ngày chuyển khoản"><Input name="paidDate" type="date" defaultValue={toInputDate(today)} /></Field>
                              <Field label="Số chứng từ ngân hàng"><Input name="transferRef" placeholder="Số UNC" /></Field>
                              {r.kind === 'BEN_NGOAI' && !r.externalOrg && (
                                <Field label="Thuế TNCN khấu trừ (đồng)" hint="Cá nhân: hiện hành 10% với khoản chi từ 2.000.000 đồng/lần (Điều 7.3)"><Input name="taxWithheld" inputMode="numeric" /></Field>
                              )}
                              {r.kind === 'BEN_NGOAI' && r.externalOrg && <Field label="Số hóa đơn của bên môi giới"><Input name="invoiceNo" /></Field>}
                            </ActionForm>
                          </div>
                        </details>
                      )}
                      {['DE_NGHI', 'DA_DUYET'].includes(p.status) && (can.managePayouts(user) || mayApprove) && (
                        <ActionForm action={cancelPayout.bind(null, p.id)} submitLabel="Hủy" variant="ghost" size="sm" confirm="Hủy đề nghị chi này?" />
                      )}
                    </Td>
                  </tr>
                )
              })}
            </tbody>
          </Table>
        </div>
      )}

      {signed && can.managePayouts(user) && r.confirmedAt && !chairMissing && st.available > 0 && (
        <details className="mt-4 rounded-xl border border-line px-4 py-3">
          <summary className="cursor-pointer text-sm font-semibold text-brand">+ Lập đề nghị chi (còn được đề nghị {formatVnd(st.available)} đ)</summary>
          <div className="mt-3">
            <ActionForm action={requestPayout.bind(null, contractId)} submitLabel="Lập đề nghị chi" size="sm">
              <FormGrid>
                <Field label="Số tiền (đồng)" required hint={st.paid === 0 && st.requested === 0 ? `Đợt 1: ${company.brokerFirstPct}% khoản chi, không vượt ${company.brokerDepositCap}% tiền cọc = ${formatVnd(st.first)} đ` : 'Theo tỷ lệ tiền thực thu (Điều 6.2)'}>
                  <Input name="amount" inputMode="numeric" defaultValue={st.available} required />
                </Field>
                <Field label="Ghi chú"><Input name="note" placeholder="Đợt 1 sau khi nhận cọc" /></Field>
              </FormGrid>
              <p className="text-xs text-muted">Chỉ chuyển khoản vào tài khoản đứng tên người nhận: {r.bankAccount ?? 'chưa có thông tin tài khoản'}.</p>
            </ActionForm>
          </div>
        </details>
      )}
    </Card>
  )
}
