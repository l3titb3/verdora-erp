import type { SessionUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { getCompany } from '@/lib/settings'
import { Badge, Card, Notice, Table, Td, Th } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Checkbox, Field, FormGrid, Input, Select, Textarea } from '@/components/form'
import { formatPercent, formatVnd } from '@/lib/rules/money'
import { formatDateTime } from '@/lib/rules/dates'
import { SKILL_LABEL, SKILL_LEVELS, TEAM_CONDITIONS, teamBonus, teamSplit, type SkillLevel } from '@/lib/rules/profit-share'
import { contractActual, getProfitSharePolicy, loadContractForProfit } from '@/lib/queries/profit-share'
import { approveTeamBonus, markTeamBonusPaid, reopenTeamBonus, saveTeamBonus } from '../../quy-hieu-qua/actions'

const STATUS: Record<string, { label: string; tone: 'gray' | 'amber' | 'green' }> = {
  NHAP: { label: 'Đang lập', tone: 'amber' },
  DA_DUYET: { label: 'Giám đốc đã duyệt, chờ chi', tone: 'green' },
  DA_CHI: { label: 'Đã chi', tone: 'gray' },
}
const skillOptions = SKILL_LEVELS.map((s) => ({ value: s, label: SKILL_LABEL[s] }))

/** Thưởng đội thi công, chăm sóc theo công trình (Lớp A, Quy chế 05.1 Điều 6; mô hình 05.3 cột AB - AD) */
export async function TeamBonusCard({ contractId, user }: { contractId: string; user: SessionUser }) {
  const c = await loadContractForProfit(contractId)
  if (!c?.projectCode || !['DA_KY', 'HOAN_THANH', 'THANH_LY'].includes(c.status)) return null
  const [company, policy, tb] = await Promise.all([
    getCompany(),
    getProfitSharePolicy(),
    prisma.teamBonus.findUnique({ where: { contractId }, include: { members: { orderBy: { sortOrder: 'asc' } }, approvedBy: { select: { name: true } } } }),
  ])
  const a = contractActual(c, company)
  const canEdit = (can.manageProfitShare(user) || c.techRoleId === user.id) && (!tb || tb.status === 'NHAP')
  if (!tb && !canEdit && !can.viewProfitShare(user)) return null
  const conditions = { firstPass: tb?.firstPass ?? false, onTime: tb?.onTime ?? false, noSafetyIncident: tb?.noSafetyIncident ?? false, noComplaint: tb?.noComplaint ?? false }
  const teamLabor = tb?.teamLabor ?? a.labor
  const live = teamBonus({ meetsFloor: a.meetsFloor, conditions, lumpSum: tb?.lumpSum ?? false, contribution: a.contribution, teamLabor, collectedRatio: a.collectedRatio }, policy)
  const amount = tb && tb.status !== 'NHAP' ? tb.amount : live
  const members = tb?.members ?? []
  const split = tb && tb.status !== 'NHAP' ? members.map((m) => ({ ...m })) : teamSplit(live, members.map((m) => ({ days: m.days, skill: m.skill as SkillLevel, rating: m.rating }))).map((m, k) => ({ ...members[k], points: m.points, share: m.share }))
  const rows = [...members, ...Array.from({ length: Math.max(3, 6 - members.length) }, () => null)].slice(0, 15)
  const status = tb ? STATUS[tb.status] : null

  return (
    <Card title="Thưởng đội thi công, chăm sóc (Lớp A, 05.1 Điều 6)" badge={status ? <Badge tone={status.tone}>{status.label}</Badge> : <Badge>Chưa lập</Badge>}>
      <div className="space-y-3">
        <p className="text-sm text-muted">
          Mức thưởng = {policy.teamBonusProfitPct}% LNĐG công trình hoặc {policy.teamBonusLaborPct}% tổng tiền công của đội, áp dụng mức thấp hơn, nhân tỷ lệ đã thu tiền;
          chỉ khi đạt biên sàn và đủ 04 điều kiện. Chi 100% trong {policy.teamBonusPayDays} ngày kể từ khi nghiệm thu và thu được tiền đợt tương ứng. Tổ đội giao khoán: thưởng ghi trong hợp đồng giao khoán (Mẫu 03.8). Dịch vụ định kỳ xét và chi theo quý.
        </p>
        <div className="grid grid-cols-2 gap-3 text-sm lg:grid-cols-4">
          <div>LNĐG: <b>{formatVnd(a.contribution)}</b>{!a.meetsFloor && <span className="text-red-700"> (không đạt sàn)</span>}</div>
          <div>Tiền công của đội: <b>{formatVnd(teamLabor)}</b></div>
          <div>Đã thu: <b>{formatPercent(a.collectedRatio * 100)}</b></div>
          <div>Thưởng: <b className="text-brand">{formatVnd(amount)}</b></div>
        </div>
        {!c.completedAt && <Notice>Công trình chưa nghiệm thu hoàn thành: Giám đốc duyệt thưởng sau nghiệm thu.</Notice>}

        {canEdit ? (
          <ActionForm action={saveTeamBonus.bind(null, contractId)} submitLabel="Lưu phiếu thưởng đội" size="sm" key={tb?.updatedAt.toISOString() ?? 'new'}>
            <div className="flex flex-col gap-2">
              {TEAM_CONDITIONS.map((k) => <Checkbox key={k.key} name={k.key} defaultChecked={conditions[k.key]} label={k.label} />)}
              <Checkbox name="lumpSum" defaultChecked={tb?.lumpSum ?? false} label="Tổ đội giao khoán (không chi thưởng theo lợi nhuận)" />
            </div>
            <FormGrid>
              <Field label="Tiền công của đội tại công trình (đồng)" hint="Mặc định: chi phí nhân công trực tiếp đã duyệt"><Input name="teamLabor" inputMode="numeric" defaultValue={formatVnd(teamLabor)} /></Field>
            </FormGrid>
            <Table>
              <thead><tr><Th>Thành viên</Th><Th>Tay nghề</Th><Th>Ngày công thực tế</Th><Th>Hệ số đánh giá (0 - 1,2)</Th></tr></thead>
              <tbody>
                {rows.map((m, i) => (
                  <tr key={m?.id ?? `n${i}`} className="border-t border-line">
                    <Td><Input name={`name-${i}`} aria-label={`Thành viên ${i + 1}`} defaultValue={m?.name ?? ''} /></Td>
                    <Td><Select name={`skill-${i}`} aria-label={`Tay nghề ${i + 1}`} defaultValue={m?.skill ?? 'THO_PHU'} options={skillOptions} /></Td>
                    <Td><Input name={`days-${i}`} aria-label={`Ngày công ${i + 1}`} inputMode="decimal" defaultValue={m ? m.days.toLocaleString('vi-VN') : ''} className="w-24" /></Td>
                    <Td><Input name={`rating-${i}`} aria-label={`Hệ số đánh giá ${i + 1}`} inputMode="decimal" defaultValue={m ? m.rating.toLocaleString('vi-VN') : ''} className="w-24" /></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <p className="text-xs text-muted">Điểm = Ngày công x Hệ số tay nghề x Hệ số đánh giá do người phụ trách Kỹ thuật chấm. Xóa tên để bỏ dòng.</p>
            <Field label="Ghi chú"><Textarea name="note" rows={2} defaultValue={tb?.note ?? ''} /></Field>
          </ActionForm>
        ) : (
          tb && (
            <ul className="text-sm">
              {TEAM_CONDITIONS.map((k) => <li key={k.key} className={conditions[k.key] ? 'text-emerald-700' : 'text-red-700'}>{conditions[k.key] ? 'Đạt' : 'Không đạt'}: {k.label}</li>)}
              {tb.lumpSum && <li>Tổ đội giao khoán</li>}
            </ul>
          )
        )}

        {members.length > 0 && (
          <Table>
            <thead><tr><Th>Thành viên</Th><Th>Tay nghề</Th><Th className="text-right">Ngày công</Th><Th className="text-right">Hệ số đánh giá</Th><Th className="text-right">Điểm</Th><Th className="text-right">Được chia</Th></tr></thead>
            <tbody>
              {split.map((m) => (
                <tr key={m.id} className="border-t border-line">
                  <Td>{m.name}</Td>
                  <Td className="text-sm">{SKILL_LABEL[m.skill as SkillLevel] ?? m.skill}</Td>
                  <Td className="num text-right">{m.days.toLocaleString('vi-VN')}</Td>
                  <Td className="num text-right">{m.rating.toLocaleString('vi-VN')}</Td>
                  <Td className="num text-right">{m.points.toLocaleString('vi-VN', { maximumFractionDigits: 2 })}</Td>
                  <Td className="num text-right font-semibold">{formatVnd(m.share)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}

        {tb?.approvedAt && <p className="text-xs text-muted">Giám đốc duyệt: {tb.approvedBy?.name}, {formatDateTime(tb.approvedAt)}{tb.paidAt ? `; đã chi ${formatDateTime(tb.paidAt)}` : ''}.</p>}
        <div className="flex flex-wrap gap-3">
          {tb?.status === 'NHAP' && can.proposeFund(user) && c.completedAt && (
            <ActionForm action={approveTeamBonus.bind(null, contractId)} submitLabel="Duyệt thưởng đội" size="sm" confirm="Duyệt và chốt số thưởng đội theo tiền đã thu?" />
          )}
          {tb?.status === 'DA_DUYET' && can.manageProfitShare(user) && <ActionForm action={markTeamBonusPaid.bind(null, contractId)} submitLabel="Ghi nhận đã chi" size="sm" variant="secondary" />}
        </div>
        {tb?.status === 'DA_DUYET' && can.proposeFund(user) && (
          <ActionForm action={reopenTeamBonus.bind(null, contractId)} submitLabel="Mở lại phiếu" size="sm" variant="danger">
            <Field label="Lý do" required><Input name="reason" required /></Field>
          </ActionForm>
        )}
      </div>
    </Card>
  )
}
