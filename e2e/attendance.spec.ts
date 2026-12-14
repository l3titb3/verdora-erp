import { expect, test, type Browser, type Page } from '@playwright/test'

const PASSWORD = 'Kiem-thu-2026'
const USERS = { gd: 'giamdoc@verdora.local', kt: 'ketoan@verdora.local', nv: 'kinhdoanh@verdora.local' }

async function as(browser: Browser, email: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage()
  await page.goto('/dang-nhap')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Mật khẩu').fill(PASSWORD)
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Chào')
  return page
}

function formWith(page: Page, button: string) {
  return page.locator('form').filter({ has: page.getByRole('button', { name: button, exact: true }) })
}

test('chấm công: ngày lễ, điền công, nghỉ phép, làm thêm giờ trong giới hạn, Giám đốc duyệt và chốt công', async ({ browser }) => {
  // Nhân viên kinh doanh không xem được chấm công
  const nv = await as(browser, USERS.nv)
  await nv.goto('/cham-cong')
  await expect(nv.getByRole('heading', { level: 1 })).toContainText('Chào')

  const kt = await as(browser, USERS.kt)
  // Ngày nghỉ lễ
  await kt.goto('/cham-cong/ngay-le?thang=2027-01')
  let form = formWith(kt, 'Thêm')
  await form.getByLabel('Ngày').fill('2027-01-01')
  await form.getByLabel('Tên').fill('Tết Dương lịch')
  await form.getByRole('button', { name: 'Thêm' }).click()
  await expect(kt.getByRole('cell', { name: 'Tết Dương lịch' })).toBeVisible()

  // Hồ sơ nhân viên
  await kt.goto('/nhan-su/moi')
  await kt.getByLabel('Họ và tên').fill('Lê Thị Chấm Công')
  await kt.getByLabel('Chức danh').selectOption('NV_KT')
  await kt.getByLabel('Ngày vào làm').fill('2027-01-04')
  await kt.getByRole('button', { name: 'Lưu hồ sơ' }).click()
  await expect(kt.getByRole('heading', { level: 1 })).toHaveText('Lê Thị Chấm Công')

  // Điền công theo lịch cho tháng 01/2027
  await kt.goto('/cham-cong?thang=2027-01')
  await kt.getByRole('button', { name: 'Điền công theo lịch' }).click()
  await expect(kt.getByText(/^Đã điền \d+ ngày công còn trống$/)).toBeVisible()

  // Bảng công cá nhân: Chủ nhật không chấm X
  await kt.getByRole('link', { name: 'Lê Thị Chấm Công' }).click()
  await expect(kt.getByRole('heading', { level: 1 })).toHaveText('Bảng công: Lê Thị Chấm Công')
  const sunday = kt.locator('select[name="code-2027-01-10"]')
  await sunday.selectOption('X')
  await kt.getByRole('button', { name: 'Lưu bảng công' }).click()
  await expect(kt.getByText(/Ngày 2027-01-10: Chủ nhật là ngày nghỉ hằng tuần/)).toBeVisible()
  await sunday.selectOption('')
  await kt.locator('input[name="far-2027-01-05"]').check()
  await kt.getByRole('button', { name: 'Lưu bảng công' }).click()
  await expect(kt.getByText('Đã lưu bảng công')).toBeVisible()

  // Đơn nghỉ phép 02 ngày
  await kt.goto('/cham-cong/nghi-phep?thang=2027-01')
  form = formWith(kt, 'Ghi đơn')
  const leaveEmployee = form.getByLabel('Nhân viên')
  await leaveEmployee.selectOption((await leaveEmployee.locator('option', { hasText: 'Lê Thị Chấm Công' }).getAttribute('value'))!)
  await form.getByLabel('Loại nghỉ').selectOption('PHEP_NAM')
  await form.getByLabel('Từ ngày').fill('2027-01-11')
  await form.getByLabel('Đến ngày').fill('2027-01-12')
  await form.getByRole('button', { name: 'Ghi đơn' }).click()
  await expect(form.getByText(/^Đã ghi đơn, chờ Giám đốc duyệt/)).toBeVisible()

  // Phiếu làm thêm giờ: ngày thường tối đa 04 giờ; người lao động phải đồng ý
  await kt.goto('/cham-cong/lam-them?thang=2027-01')
  form = formWith(kt, 'Ghi phiếu')
  // Biểu mẫu được làm mới sau mỗi lần gửi: điền lại toàn bộ
  const submitOt = async (hours: string, agreed: boolean) => {
    const employee = form.getByLabel('Nhân viên')
    await employee.selectOption((await employee.locator('option', { hasText: 'Lê Thị Chấm Công' }).getAttribute('value'))!)
    await form.locator('input[name="date"]').fill('2027-01-05')
    await form.getByLabel('Số giờ').fill(hours)
    await form.getByLabel('Lý do').fill('Trồng cây gấp cho công trình')
    await form.getByLabel('Người lao động đã đồng ý (ký trên phiếu)').setChecked(agreed)
    await form.getByRole('button', { name: 'Ghi phiếu' }).click()
  }
  await submitOt('5', true)
  await expect(form.getByRole('alert')).toContainText('Vượt 4 giờ')
  await submitOt('2', false)
  await expect(form.getByRole('alert')).toContainText('người lao động đồng ý')
  await submitOt('2', true)
  await expect(form.getByText('Đã ghi phiếu, chờ Giám đốc duyệt')).toBeVisible()

  // Kế toán không duyệt được; Giám đốc duyệt
  await expect(kt.getByRole('button', { name: 'Duyệt', exact: true })).toHaveCount(0)
  const gd = await as(browser, USERS.gd)
  gd.on('dialog', (d) => d.accept())
  await gd.goto('/viec-can-lam')
  await expect(gd.getByRole('link', { name: '1 đơn nghỉ' })).toBeVisible()
  await gd.goto('/cham-cong/nghi-phep?thang=2027-01')
  await gd.getByRole('button', { name: 'Duyệt', exact: true }).click()
  // Thẻ chờ duyệt đóng lại sau khi duyệt
  await expect(gd.getByRole('button', { name: 'Duyệt', exact: true })).toHaveCount(0)
  await expect(gd.getByText('Đã duyệt', { exact: true })).toBeVisible()
  await gd.goto('/cham-cong/lam-them?thang=2027-01')
  await gd.getByRole('button', { name: 'Duyệt', exact: true }).click()
  // Nút đổi thành "Đang xử lý..." ngay khi bấm: chờ trạng thái phiếu đổi sang Đã duyệt (server đã ghi) rồi mới xem bảng công
  await expect(gd.getByText('Đã duyệt', { exact: true })).toBeVisible()
  await expect(gd.getByRole('cell', { name: '150%' })).toBeVisible()

  // Bảng công: 02 ngày phép, 02 giờ làm thêm, 01 ngày công trình ngoài 10 km
  await gd.goto('/cham-cong?thang=2027-01')
  const row = gd.getByRole('row').filter({ hasText: 'Lê Thị Chấm Công' })
  const cells = row.getByRole('cell')
  await expect(cells.nth(1)).toHaveText('24') // 04/01 - 30/01, trừ Chủ nhật
  await expect(cells.nth(2)).toHaveText('22')
  await expect(cells.nth(3)).toHaveText('2')
  await expect(cells.nth(9)).toHaveText('1')
  await expect(cells.nth(10)).toContainText('2')
  await expect(cells.nth(11)).toHaveText('-')

  // Chốt công: sau khi chốt không sửa được
  await gd.getByRole('button', { name: 'Chốt công tháng' }).click()
  await expect(gd.getByText(/^Đã chốt \d/)).toBeVisible()
  await kt.goto('/cham-cong?thang=2027-01')
  await expect(kt.getByRole('button', { name: 'Điền công theo lịch' })).toHaveCount(0)
  await kt.getByRole('link', { name: 'Lê Thị Chấm Công' }).click()
  await expect(kt.getByRole('button', { name: 'Lưu bảng công' })).toHaveCount(0)
})
