import { getCurrentUser } from '@/lib/auth'
import { buildReport } from '@/lib/queries/report'
import { reportFileName, reportTitle, reportToSheets } from '@/lib/report-format'
import { todayVN } from '@/lib/rules/dates'
import { parsePeriod } from '@/lib/rules/report-period'
import { buildXlsx } from '@/lib/xlsx'

/** Tải báo cáo tuần, tháng dạng Excel (.xlsx). Dữ liệu theo quyền của người tải. */
export async function GET(request: Request) {
  const user = await getCurrentUser()
  if (!user) return new Response('Chưa đăng nhập', { status: 401 })
  if (user.mustChangePassword) return new Response('Cần đổi mật khẩu trước khi tải báo cáo', { status: 403 })
  const sp = new URL(request.url).searchParams
  const kind = sp.get('loai') === 'thang' ? 'thang' : 'tuan'
  const period = parsePeriod(kind, sp.get('ky'), todayVN())
  const report = await buildReport(user, period)
  const file = buildXlsx(reportToSheets(report), { title: `${reportTitle(period)} ${period.label}`, creator: report.companyName })
  const name = reportFileName(period)
  return new Response(new Uint8Array(file), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${name.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      'Cache-Control': 'no-store',
    },
  })
}
