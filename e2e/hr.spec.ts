import { expect, test, type Browser, type Page } from '@playwright/test'

const PASSWORD = 'Kiem-thu-2026'
const USERS = { gd: 'giamdoc@verdora.local', ct: 'chutich@verdora.local', kt: 'ketoan@verdora.local', nv: 'kinhdoanh@verdora.local' }

async function as(browser: Browser, email: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage()
  await page.goto('/dang-nhap')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Mật khẩu').fill(PASSWORD)
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Chào')
  return page
}

async function draft(page: Page, o: { kind: string; start: string; end?: string; probation?: string; step?: string }) {
  const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Lưu bản nháp' }) })
  await form.getByLabel('Loại văn bản').selectOption(o.kind)
  await form.getByLabel('Bậc lương').fill(o.step ?? '1')
  await form.getByLabel(/^Ngày bắt đầu/).fill(o.start)
  await form.getByLabel('Ngày kết thúc').fill(o.end ?? '')
  await form.getByLabel('Thử việc: loại công việc').selectOption(o.probation ?? '')
  await form.getByRole('button', { name: 'Lưu bản nháp' }).click()
  return form
}

test('nhân sự: hồ sơ, thử việc 85%, Giám đốc ký, chỉ ký thêm 01 lần hợp đồng xác định thời hạn (Điều 20 BLLĐ)', async ({ browser }) => {
  // Nhân viên kinh doanh không xem được hồ sơ nhân sự, tiền lương
  const nv = await as(browser, USERS.nv)
  await nv.goto('/nhan-su')
  await expect(nv.getByRole('heading', { level: 1 })).toContainText('Chào')

  // Phòng HCKT lập hồ sơ
  const kt = await as(browser, USERS.kt)
  await kt.goto('/nhan-su/moi')
  await kt.getByLabel('Họ và tên').fill('Nguyễn Văn Kiểm Thử')
  await kt.getByLabel('Chức danh').selectOption('KTV')
  await kt.getByLabel('Ngày vào làm').fill('2027-01-04')
  await kt.getByRole('button', { name: 'Lưu hồ sơ' }).click()
  await expect(kt.getByRole('heading', { level: 1 })).toHaveText('Nguyễn Văn Kiểm Thử')
  const url = kt.url()

  // Thử việc trung cấp: tối đa 30 ngày; lương 85% của 5.419.000
  let form = await draft(kt, { kind: 'THU_VIEC', start: '2027-01-04', end: '2027-02-03', probation: 'TRUNG_CAP' })
  await expect(form.getByRole('alert')).toContainText('vượt mức tối đa')
  form = await draft(kt, { kind: 'THU_VIEC', start: '2027-01-04', end: '2027-02-02', probation: 'TRUNG_CAP' })
  await expect(form.getByText('Đã soạn')).toBeVisible()
  await expect(kt.getByRole('cell', { name: /001\/2027\/HĐTHV-VDR/ })).toBeVisible()
  await expect(kt.getByRole('cell', { name: '4.606.150' })).toBeVisible()
  await expect(kt.getByText('Chờ Giám đốc ghi nhận ký.')).toBeVisible()

  // Giám đốc ghi nhận ký
  const gd = await as(browser, USERS.gd)
  await gd.goto(url)
  await gd.getByRole('button', { name: 'Ghi nhận đã ký' }).click()
  await expect(gd.getByRole('button', { name: 'Ghi nhận đã ký' })).toHaveCount(0)

  // Hai hợp đồng xác định thời hạn liên tiếp
  await kt.reload()
  await draft(kt, { kind: 'XAC_DINH', start: '2027-02-03', end: '2028-02-02' })
  await expect(kt.getByRole('cell', { name: /001\/2027\/HĐLĐ-VDR/ })).toBeVisible()
  await gd.reload()
  await gd.getByRole('button', { name: 'Ghi nhận đã ký' }).click()
  await expect(gd.getByRole('button', { name: 'Ghi nhận đã ký' })).toHaveCount(0)
  await kt.reload()
  await draft(kt, { kind: 'XAC_DINH', start: '2028-02-03', end: '2029-02-02' })
  await expect(kt.getByRole('cell', { name: /001\/2028\/HĐLĐ-VDR/ })).toBeVisible()
  await gd.reload()
  await gd.getByRole('button', { name: 'Ghi nhận đã ký' }).click()
  await expect(gd.getByRole('button', { name: 'Ghi nhận đã ký' })).toHaveCount(0)

  // Lần thứ ba phải là hợp đồng không xác định thời hạn
  await kt.reload()
  form = await draft(kt, { kind: 'XAC_DINH', start: '2029-02-03', end: '2030-02-02' })
  await expect(form.getByRole('alert')).toContainText('phải ký hợp đồng không xác định thời hạn')
  form = await draft(kt, { kind: 'KHONG_XAC_DINH', start: '2029-02-03', end: '' })
  await expect(form.getByText('Đã soạn')).toBeVisible()
  await expect(kt.getByRole('cell', { name: /002\/2029\/HĐLĐ-VDR|001\/2029\/HĐLĐ-VDR/ })).toBeVisible()
})

test('nhân sự: hợp đồng với Giám đốc do Chủ tịch HĐTV ký theo nghị quyết HĐTV (Điều lệ Điều 12.2.đ)', async ({ browser }) => {
  const kt = await as(browser, USERS.kt)
  await kt.goto('/nhan-su/moi')
  await kt.getByLabel('Họ và tên').fill('Giám đốc Kiểm Thử')
  await kt.getByLabel('Chức danh').selectOption('GD')
  await kt.getByLabel('Ngày vào làm').fill('2027-01-01')
  await kt.getByLabel(/Là thành viên công ty/).check()
  await kt.getByRole('button', { name: 'Lưu hồ sơ' }).click()
  await expect(kt.getByRole('heading', { level: 1 })).toHaveText('Giám đốc Kiểm Thử')
  const url = kt.url()
  await draft(kt, { kind: 'KHONG_XAC_DINH', start: '2027-01-01' })
  await expect(kt.getByRole('cell', { name: '10.160.000' })).toBeVisible()

  // Giám đốc không tự ghi nhận ký hợp đồng của mình
  const gd = await as(browser, USERS.gd)
  await gd.goto(url)
  await expect(gd.getByText('Chờ Chủ tịch HĐTV ghi nhận ký.')).toBeVisible()
  await expect(gd.getByRole('button', { name: 'Ghi nhận đã ký' })).toHaveCount(0)

  const ct = await as(browser, USERS.ct)
  await ct.goto(url)
  await ct.getByRole('button', { name: 'Ghi nhận đã ký' }).click()
  await expect(ct.getByText(/^Nhập số nghị quyết, quyết định HĐTV\./)).toBeVisible()
  await ct.getByLabel('Số nghị quyết, quyết định HĐTV').fill('02/2026/NQ-HĐTV')
  await ct.getByRole('button', { name: 'Ghi nhận đã ký' }).click()
  await expect(ct.getByRole('button', { name: 'Ghi nhận đã ký' })).toHaveCount(0)
  await expect(ct.getByText('NQ HĐTV 02/2026/NQ-HĐTV')).toBeVisible()
})
