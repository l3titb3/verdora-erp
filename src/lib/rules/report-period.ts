import { addDays, formatDate, parseDateOnly } from './dates'

/**
 * Kỳ báo cáo tuần, tháng. Căn cứ:
 * - 01.2 Quy chế tổ chức và hoạt động: Phòng KD báo cáo doanh số, khách hàng tiềm năng, công nợ hằng tuần;
 *   Phòng KT báo cáo tiến độ hằng tuần; Phòng HCKT báo cáo kết quả kinh doanh hằng tháng.
 * - 01.1 (NQ HĐTV): Giám đốc giao ban 07h00 thứ Hai hằng tuần; các bộ phận báo cáo kết quả tháng trước ngày 03 tháng sau.
 * Ngày là ngày thuần (00:00 UTC), tuần bắt đầu thứ Hai.
 */
export type ReportKind = 'tuan' | 'thang'

export type ReportPeriod = {
  kind: ReportKind
  /** Ngày đầu kỳ */
  start: Date
  /** Ngày cuối kỳ (tính cả ngày này) */
  end: Date
  /** Mã kỳ dùng trên đường dẫn: tuần = ngày thứ Hai (YYYY-MM-DD), tháng = YYYY-MM */
  key: string
  label: string
  /** Hạn báo cáo: tuần = buổi giao ban thứ Hai tuần sau; tháng = ngày 03 tháng sau */
  deadline: Date
}

/** Ngày thứ Hai của tuần chứa ngày d */
export function weekStart(d: Date): Date {
  const dow = d.getUTCDay() // 0 = Chủ nhật
  return addDays(d, dow === 0 ? -6 : 1 - dow)
}

/** Số tuần theo ISO 8601 (tuần chứa thứ Năm thuộc năm nào thì tính cho năm đó) */
export function isoWeek(d: Date): { week: number; year: number } {
  const thursday = addDays(weekStart(d), 3)
  const year = thursday.getUTCFullYear()
  const firstThursday = addDays(weekStart(new Date(Date.UTC(year, 0, 4))), 3)
  return { week: Math.round((thursday.getTime() - firstThursday.getTime()) / (7 * 86_400_000)) + 1, year }
}

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

export function weekPeriod(anyDay: Date): ReportPeriod {
  const start = weekStart(anyDay)
  const end = addDays(start, 6)
  const { week, year } = isoWeek(start)
  return {
    kind: 'tuan',
    start,
    end,
    key: `${start.getUTCFullYear()}-${pad(start.getUTCMonth() + 1)}-${pad(start.getUTCDate())}`,
    label: `Tuần ${pad(week)}/${year} (${formatDate(start)} - ${formatDate(end)})`,
    deadline: addDays(start, 7),
  }
}

export function monthPeriod(anyDay: Date): ReportPeriod {
  const y = anyDay.getUTCFullYear()
  const m = anyDay.getUTCMonth()
  const start = new Date(Date.UTC(y, m, 1))
  const end = new Date(Date.UTC(y, m + 1, 0))
  return {
    kind: 'thang',
    start,
    end,
    key: `${y}-${pad(m + 1)}`,
    label: `Tháng ${pad(m + 1)}/${y}`,
    deadline: new Date(Date.UTC(y, m + 1, 3)),
  }
}

/** Kỳ mặc định: kỳ vừa kết thúc gần nhất (tuần trước, tháng trước) */
export function defaultPeriod(kind: ReportKind, today: Date): ReportPeriod {
  if (kind === 'tuan') return weekPeriod(addDays(weekStart(today), -7))
  return monthPeriod(new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1)))
}

/** Đọc mã kỳ trên đường dẫn; sai định dạng thì dùng kỳ mặc định */
export function parsePeriod(kind: ReportKind, key: string | null | undefined, today: Date): ReportPeriod {
  if (kind === 'thang') {
    const m = /^(\d{4})-(\d{2})$/.exec(key ?? '')
    const month = m ? Number(m[2]) : 0
    if (m && month >= 1 && month <= 12) return monthPeriod(new Date(Date.UTC(Number(m[1]), month - 1, 1)))
    return defaultPeriod(kind, today)
  }
  const d = parseDateOnly(key)
  return d ? weekPeriod(d) : defaultPeriod(kind, today)
}

export function shiftPeriod(p: ReportPeriod, step: 1 | -1): ReportPeriod {
  if (p.kind === 'tuan') return weekPeriod(addDays(p.start, 7 * step))
  return monthPeriod(new Date(Date.UTC(p.start.getUTCFullYear(), p.start.getUTCMonth() + step, 1)))
}

/** Ngày thuần d có nằm trong kỳ không */
export function inPeriod(d: Date | null | undefined, p: Pick<ReportPeriod, 'start' | 'end'>): boolean {
  return !!d && d >= p.start && d <= p.end
}
