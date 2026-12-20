import { expect, test, type Browser, type Page } from '@playwright/test'

const PASSWORD = 'Kiem-thu-2026'
const USERS = { gd: 'giamdoc@verdora.local', ct: 'chutich@verdora.local', kt: 'ketoan@verdora.local', nv: 'kinhdoanh@verdora.local' }
const NAME = 'Phạm Văn Bảng Lương'

async function as(browser: Browser, email: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage()
  page.on('dialog', (d) => d.accept())
  await page.goto('/dang-nhap')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Mật khẩu').fill(PASSWORD)
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Chào')
  return page
}

test('bảng lương: công đã chốt, KPI Công ty do Chủ tịch HĐTV xác nhận, điểm KPI cá nhân, Giám đốc duyệt, phiếu lương', async ({ browser }) => {
  // Nhân viên kinh doanh không xem được bảng lương
  const nv = await as(browser, USERS.nv)
  await nv.goto('/bang-luong')
  await expect(nv.getByRole('heading', { level: 1 })).toContainText('Chào')

  // Hồ sơ, hợp đồng lao động xác định thời hạn: nhân viên kinh doanh dự án, D2 bậc 1 (5.419.000), 01 người phụ thuộc
  const kt = await as(browser, USERS.kt)
  await kt.goto('/nhan-su/moi')
  await kt.getByLabel('Họ và tên').fill(NAME)
  await kt.getByLabel('Chức danh').selectOption('NV_KD_DA')
  await kt.getByLabel('Ngày vào làm').fill('2027-03-01')
  await kt.getByLabel('Số người phụ thuộc').fill('1')
  await kt.getByRole('button', { name: 'Lưu hồ sơ' }).click()
  await expect(kt.getByRole('heading', { level: 1 })).toHaveText(NAME)
  const employeeUrl = kt.url()
  const form = kt.locator('form').filter({ has: kt.getByRole('button', { name: 'Lưu bản nháp' }) })
  await form.getByLabel('Loại văn bản').selectOption('XAC_DINH')
  await form.getByLabel('Bậc lương').fill('1')
  await form.getByLabel(/^Ngày bắt đầu/).fill('2027-03-01')
  await form.getByLabel('Ngày kết thúc').fill('2028-02-29')
  await form.getByRole('button', { name: 'Lưu bản nháp' }).click()
  await expect(form.getByText('Đã soạn')).toBeVisible()
  const gd = await as(browser, USERS.gd)
  await gd.goto(employeeUrl)
  await gd.getByRole('button', { name: 'Ghi nhận đã ký' }).click()
  await expect(gd.getByRole('button', { name: 'Ghi nhận đã ký' })).toHaveCount(0)

  // Chưa chốt công thì chưa lập được bảng lương
  await kt.goto('/bang-luong?thang=2027-03')
  await kt.getByRole('button', { name: 'Lập bảng lương' }).click()
  await expect(kt.locator('p[role="alert"]')).toContainText('Công tháng 03/2027 chưa chốt')

  // Điền công, Giám đốc chốt công tháng 03/2027 (27 ngày làm việc theo lịch)
  await kt.goto('/cham-cong?thang=2027-03')
  await kt.getByRole('button', { name: 'Điền công theo lịch' }).click()
  await expect(kt.getByText(/^Đã điền \d+ ngày công còn trống$/)).toBeVisible()
  await gd.goto('/cham-cong?thang=2027-03')
  await gd.getByRole('button', { name: 'Chốt công tháng' }).click()
  await expect(gd.getByText(/^Đã chốt \d/)).toBeVisible()

  // Kế toán lập KPI Công ty: doanh thu 90%, lợi nhuận gộp 80% -> 85%, vùng 2
  await kt.goto('/bang-luong?thang=2027-03')
  await kt.getByLabel(/^Kế hoạch doanh thu thuần/).fill('600.000.000')
  await kt.getByLabel(/^Doanh thu thuần đã thu tiền/).fill('540.000.000')
  await kt.getByLabel(/^Kế hoạch lợi nhuận gộp/).fill('60.000.000')
  await kt.getByLabel(/^Lợi nhuận gộp thực hiện/).fill('48.000.000')
  await kt.getByLabel(/^Lợi nhuận trước thuế/).fill('5.000.000')
  await kt.getByLabel(/^Doanh thu thuần tháng/).fill('540.000.000')
  await kt.getByRole('button', { name: 'Lưu KPI Công ty' }).click()
  await expect(kt.getByText('Chờ Chủ tịch HĐTV xác nhận', { exact: true })).toBeVisible()
  await expect(kt.getByText('85%', { exact: true })).toBeVisible()
  await kt.getByRole('button', { name: 'Lập bảng lương' }).click()
  await expect(kt.locator('p[role="alert"]')).toContainText('chưa được Chủ tịch HĐTV xác nhận')

  // Giám đốc không tự xác nhận KPI Công ty; Chủ tịch HĐTV xác nhận
  await gd.goto('/bang-luong?thang=2027-03')
  await expect(gd.getByRole('button', { name: 'Xác nhận KPI Công ty' })).toHaveCount(0)
  const ct = await as(browser, USERS.ct)
  await ct.goto('/viec-can-lam')
  await ct.getByRole('link', { name: 'KPI Công ty tháng 03/2027 chờ Chủ tịch HĐTV xác nhận' }).click()
  await ct.getByRole('button', { name: 'Xác nhận KPI Công ty' }).click()
  await expect(ct.getByText('Chủ tịch HĐTV đã xác nhận', { exact: true })).toBeVisible()

  // Lập bảng lương
  await kt.reload()
  await kt.getByRole('button', { name: 'Lập bảng lương' }).click()
  const row = kt.getByRole('row').filter({ hasText: NAME }).first()
  await expect(row).toBeVisible()
  await expect(row.getByRole('cell').nth(1)).toHaveText('26')
  await expect(row.getByRole('cell').nth(2)).toHaveText('5.419.000')

  // Thiếu điểm KPI cá nhân thì Giám đốc chưa duyệt được
  await gd.reload()
  await gd.getByRole('button', { name: 'Duyệt bảng lương' }).click()
  await expect(gd.locator('p[role="alert"]')).toContainText('Chưa có điểm KPI cá nhân')

  // Phòng HCKT nhập điểm KPI cá nhân; điểm của Giám đốc (nếu có trong bảng) do Chủ tịch HĐTV nhập
  const scores = kt.locator('input[name^="score-"]')
  for (let i = 0; i < (await scores.count()); i++) await scores.nth(i).fill('90')
  await kt.getByRole('button', { name: 'Lưu và tính lại' }).click()
  // Thưởng năng suất = (8.915.000 - 5.419.000) x 85% = 2.971.600; tổng thu nhập 10.100.600; BH 10,5% = 568.995; thuế 0
  await expect(row.getByRole('cell').nth(4)).toHaveText('2.971.600')
  await expect(row.getByRole('cell').nth(9)).toHaveText('10.100.600')
  await expect(row.getByRole('cell').nth(10)).toHaveText('568.995')
  await expect(row.getByRole('cell').nth(13)).toHaveText('9.531.605')
  await ct.reload()
  const directorScores = ct.locator('input[name^="score-"]')
  if ((await directorScores.count()) > 0) {
    for (let i = 0; i < (await directorScores.count()); i++) await directorScores.nth(i).fill('90')
    await ct.getByRole('button', { name: 'Lưu và tính lại' }).click()
    // Biểu mẫu được làm mới sau khi tính lại: kiểm tra bảng không còn dòng thiếu điểm
    await expect(ct.getByText('chưa có', { exact: true })).toHaveCount(0)
  }

  // Giám đốc duyệt; sau khi duyệt không mở lại công tháng được
  await gd.goto('/viec-can-lam')
  await gd.getByRole('link', { name: 'Bảng lương tháng 03/2027 chờ Giám đốc duyệt' }).click()
  await gd.getByRole('button', { name: 'Duyệt bảng lương' }).click()
  await expect(gd.getByText(/^Đã duyệt \d/)).toBeVisible()
  await expect(gd.getByRole('button', { name: 'Lưu và tính lại' })).toHaveCount(0)
  await gd.goto('/cham-cong?thang=2027-03')
  await gd.getByLabel('Lý do mở lại').fill('Kiểm thử')
  await gd.getByRole('button', { name: 'Mở lại công tháng' }).click()
  await expect(gd.locator('p[role="alert"]')).toContainText('Bảng lương tháng đã duyệt')

  // Phiếu lương, tải Excel
  await kt.reload()
  await kt.getByRole('link', { name: NAME }).first().click()
  await expect(kt.getByRole('heading', { name: 'PHIẾU LƯƠNG THÁNG 03/2027' })).toBeVisible()
  await expect(kt.getByRole('row').filter({ hasText: 'THỰC LĨNH' })).toContainText('9.531.605')
  const xlsx = await kt.request.get('/bang-luong/xuat?thang=2027-03')
  expect(xlsx.status()).toBe(200)
  expect(xlsx.headers()['content-type']).toContain('spreadsheetml')
  expect((await nv.request.get('/bang-luong/xuat?thang=2027-03')).status()).toBe(403)
})
