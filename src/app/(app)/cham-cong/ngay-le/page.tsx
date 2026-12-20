import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { Card, EmptyState, Notice, PageHeader, Table, Td, Th } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Field, FormGrid, Input } from '@/components/form'
import { formatDate, todayVN } from '@/lib/rules/dates'
import { dateKey, parseMonth } from '@/lib/rules/attendance'
import { yearRange } from '@/lib/queries/attendance'
import { addHoliday, deleteHoliday } from '../actions'
import { TimeTabs } from '../tabs'

export const metadata = { title: 'Ngày nghỉ lễ, tết' }

const WEEKDAY = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy']

/** Ngày nghỉ lễ, tết hưởng nguyên lương (Điều 112 BLLĐ; Nội quy Điều 6.2) */
export default async function HolidaysPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser()
  if (!can.viewHr(user)) redirect('/')
  const sp = await searchParams
  const today = todayVN()
  const p = parseMonth(sp.thang) ?? { year: today.getUTCFullYear(), month: today.getUTCMonth() + 1 }
  const list = await prisma.holiday.findMany({ where: { date: yearRange(p.year) }, orderBy: { date: 'asc' } })
  return (
    <>
      <PageHeader title={`Ngày nghỉ lễ, tết năm ${p.year}`} description="Phòng Hành chính - Kế toán nhập theo thông báo hằng năm của Nhà nước (ngày Tết Âm lịch, ngày liền kề Quốc khánh, ngày nghỉ bù, hoán đổi ngày làm việc). Ngày trong danh sách được chấm L, không tính là ngày làm việc theo lịch." />
      <TimeTabs active="/cham-cong/ngay-le" year={p.year} month={p.month} />
      <div className="mb-4">
        <Notice tone="indigo">
          Nghỉ lễ, tết hưởng nguyên lương 11 ngày/năm: Tết Dương lịch 01 ngày; Tết Âm lịch 05 ngày; Giỗ Tổ Hùng Vương (10/3 âm lịch) 01 ngày; 30/4 01 ngày; 01/5 01 ngày; Quốc khánh 02 ngày (02/9 và 01 ngày liền kề) (Điều 112 BLLĐ; Nội quy Điều 6.2).
          Ngày lễ trùng ngày nghỉ hằng tuần thì được nghỉ bù vào ngày làm việc kế tiếp: nhập ngày nghỉ bù vào danh sách.
        </Notice>
      </div>
      {can.manageHr(user) && (
        <Card title="Thêm ngày" className="mb-6">
          <ActionForm action={addHoliday} submitLabel="Thêm">
            <FormGrid>
              <Field label="Ngày" required><Input name="date" type="date" required /></Field>
              <Field label="Tên" required><Input name="name" placeholder="Tết Dương lịch" required /></Field>
            </FormGrid>
          </ActionForm>
        </Card>
      )}
      <Card title={`${list.length} ngày`}>
        {list.length ? (
          <Table>
            <thead><tr><Th>Ngày</Th><Th>Thứ</Th><Th>Tên</Th><Th></Th></tr></thead>
            <tbody>
              {list.map((h) => (
                <tr key={h.date.toISOString()} className="border-t border-line">
                  <Td>{formatDate(h.date)}</Td>
                  <Td>{WEEKDAY[h.date.getUTCDay()]}</Td>
                  <Td>{h.name}</Td>
                  <Td>{can.manageHr(user) && <ActionForm action={deleteHoliday.bind(null, dateKey(h.date))} submitLabel="Xóa" size="sm" variant="ghost" confirm="Xóa ngày này khỏi danh sách?" />}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <EmptyState title="Chưa nhập ngày nghỉ lễ, tết của năm" />
        )}
      </Card>
    </>
  )
}
