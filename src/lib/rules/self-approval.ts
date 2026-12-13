/** Kỳ của danh sách kiểm soát tự lập, tự duyệt: tháng dạng YYYY-MM; sai định dạng thì lấy tháng hiện tại */
export function selfApprovalMonth(input: string | undefined, currentMonthStart: Date): { from: Date; to: Date; value: string } {
  const m = input && /^(\d{4})-(\d{2})$/.exec(input)
  const year = m ? Number(m[1]) : currentMonthStart.getUTCFullYear()
  const month = m ? Number(m[2]) - 1 : currentMonthStart.getUTCMonth()
  const valid = month >= 0 && month <= 11
  const y = valid ? year : currentMonthStart.getUTCFullYear()
  const mo = valid ? month : currentMonthStart.getUTCMonth()
  const from = new Date(Date.UTC(y, mo, 1))
  const to = new Date(Date.UTC(y, mo + 1, 1))
  return { from, to, value: `${y}-${String(mo + 1).padStart(2, '0')}` }
}
