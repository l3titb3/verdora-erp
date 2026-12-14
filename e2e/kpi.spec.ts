import { expect, test, type Browser, type Page } from '@playwright/test'

const PASSWORD = 'Kiem-thu-2026'
const USERS = { gd: 'giamdoc@verdora.local', ct: 'chutich@verdora.local', kt: 'ketoan@verdora.local', nv: 'kinhdoanh@verdora.local' }
const NV = 'Đặng Thị Chỉ Tiêu'
const GD = 'Hoàng Giám Đốc KPI'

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

async function newEmployee(kt: Page, name: string, position: string) {
  await kt.goto('/nhan-su/moi')
  await kt.getByLabel('Họ và tên').fill(name)
  await kt.getByLabel('Chức danh').selectOption(position)
  await kt.getByLabel('Ngày vào làm').fill('2027-05-01')
  await kt.getByRole('button', { name: 'Lưu hồ sơ' }).click()
  await expect(kt.getByRole('heading', { level: 1 })).toHaveText(name)
  return kt.url()
}

test('KPI cá nhân: lập phiếu theo bộ mẫu, Giám đốc giao, chấm, duyệt; phiếu Giám đốc do Chủ tịch HĐTV; điểm sang bảng lương', async ({ browser }) => {
  const nv = await as(browser, USERS.nv)
  await nv.goto('/kpi')
  await expect(nv.getByRole('heading', { level: 1 })).toContainText('Chào')

  // Nhân viên kinh doanh dự án (bộ KPI_03, có hợp đồng để tính lương) và Giám đốc (bộ KPI_01) vào làm 01/05/2027
  const kt = await as(browser, USERS.kt)
  const employeeUrl = await newEmployee(kt, NV, 'NV_KD_DA')
  const form = kt.locator('form').filter({ has: kt.getByRole('button', { name: 'Lưu bản nháp' }) })
  await form.getByLabel('Loại văn bản').selectOption('XAC_DINH')
  await form.getByLabel('Bậc lương').fill('1')
  await form.getByLabel(/^Ngày bắt đầu/).fill('2027-05-01')
  await form.getByLabel('Ngày kết thúc').fill('2028-04-30')
  await form.getByRole('button', { name: 'Lưu bản nháp' }).click()
  await expect(form.getByText('Đã soạn')).toBeVisible()
  const gd = await as(browser, USERS.gd)
  await gd.goto(employeeUrl)
  await gd.getByRole('button', { name: 'Ghi nhận đã ký' }).click()
  await expect(gd.getByRole('button', { name: 'Ghi nhận đã ký' })).toHaveCount(0)
  await newEmployee(kt, GD, 'GD')

  // Bộ chỉ tiêu mẫu nạp từ 02.9
  await kt.goto('/kpi/bo-chi-tieu')
  await expect(kt.getByText('KPI_03 - ', { exact: false }).first()).toBeVisible()

  // Lập phiếu tháng 05/2027 theo bộ chỉ tiêu mặc định của vị trí
  await kt.goto('/kpi?thang=2027-05')
  await kt.getByRole('button', { name: /^Lập phiếu theo bộ chỉ tiêu mặc định/ }).click()
  await expect(kt.getByRole('link', { name: NV })).toBeVisible()
  await kt.getByRole('link', { name: NV }).click()
  await expect(kt.getByRole('heading', { level: 1 })).toHaveText(`Phiếu KPI tháng 05/2027: ${NV}`)
  await expect(kt.getByText('Đang soạn chỉ tiêu', { exact: true })).toBeVisible()

  // Tổng trọng số khác 100% thì không lưu
  await kt.getByLabel('Trọng số 1', { exact: true }).fill('30')
  await kt.getByRole('button', { name: 'Lưu chỉ tiêu' }).click()
  await expect(kt.locator('p[role="alert"]')).toContainText('Tổng trọng số 90%, phải bằng 100%')

  // Kế hoạch: doanh thu 100 triệu, 04 hợp đồng, 20 lượt tiếp cận, nợ quá hạn 5%
  await kt.getByLabel('Trọng số 1', { exact: true }).fill('40')
  await kt.getByLabel('Kế hoạch 1', { exact: true }).fill('100.000.000')
  await kt.getByLabel('Kế hoạch 2', { exact: true }).fill('4')
  await kt.getByLabel('Kế hoạch 3', { exact: true }).fill('20')
  await kt.getByLabel('Kế hoạch 4', { exact: true }).fill('0,05')
  await kt.getByRole('button', { name: 'Lưu chỉ tiêu' }).click()
  await expect(kt.getByLabel('Kế hoạch 1', { exact: true })).toHaveValue('100.000.000')
  const sheetUrl = kt.url()

  // Kế toán không giao chỉ tiêu; Giám đốc giao (từ việc cần làm)
  await expect(kt.getByRole('button', { name: 'Giao chỉ tiêu' })).toHaveCount(0)
  await gd.goto('/viec-can-lam')
  await expect(gd.getByRole('link', { name: /Tháng 05\/2027: \d+ phiếu chờ giao chỉ tiêu/ })).toBeVisible()
  await gd.goto(sheetUrl)
  await gd.getByRole('button', { name: 'Giao chỉ tiêu' }).click()
  await expect(gd.getByText('Đã giao, chờ chấm', { exact: true })).toBeVisible()

  // Kết quả: 95% (38), 5/4 vượt trần 120% (24), 75% (11,3), nợ quá hạn 4% so với 5% vượt trần (18), định tính 4 (10) = 101,3
  await kt.goto(sheetUrl)
  await kt.getByLabel('Thực hiện Doanh thu thuần đã thu tiền (đồng)').fill('95.000.000')
  await kt.getByLabel('Thực hiện Số hợp đồng mới').fill('5')
  await kt.getByLabel('Thực hiện Lượt tiếp cận khách hàng mới').fill('15')
  await kt.getByLabel('Thực hiện Tỷ lệ nợ quá hạn khách hàng phụ trách').fill('0,04')
  await kt.getByLabel('Thực hiện Tuân thủ báo cáo, cập nhật dữ liệu').fill('6')
  await kt.getByRole('button', { name: 'Lưu kết quả' }).click()
  await expect(kt.locator('p[role="alert"]')).toContainText('Tuân thủ báo cáo, cập nhật dữ liệu')
  await kt.getByLabel('Thực hiện Tuân thủ báo cáo, cập nhật dữ liệu').fill('4')
  await kt.getByRole('button', { name: 'Lưu kết quả' }).click()
  await expect(kt.getByRole('row').filter({ hasText: 'Tổng' }).last()).toContainText('101,3')

  await gd.reload()
  await gd.getByRole('button', { name: 'Duyệt kết quả' }).click()
  await expect(gd.getByText('Đã duyệt kết quả', { exact: true })).toBeVisible()
  await expect(gd.getByText(/^101,3 · A - Hoàn thành tốt · hệ số 1$/)).toBeVisible()

  // Phiếu in
  await gd.goto(sheetUrl.replace('/kpi/', '/in/phieu-kpi/'))
  await expect(gd.getByRole('heading', { name: 'PHIẾU GIAO VÀ ĐÁNH GIÁ KPI CÁ NHÂN THÁNG 05/2027' })).toBeVisible()
  await expect(gd.getByText('GIÁM ĐỐC DUYỆT', { exact: true })).toBeVisible()

  // Phiếu của Giám đốc: Giám đốc không tự giao; Chủ tịch HĐTV giao, duyệt. Bộ 07 chỉ tiêu có 01 chỉ tiêu 5%: chỉ cảnh báo
  await kt.goto('/kpi?thang=2027-05')
  await kt.getByRole('link', { name: GD }).click()
  await expect(kt.getByRole('heading', { level: 1 })).toHaveText(`Phiếu KPI tháng 05/2027: ${GD}`)
  const gdSheetUrl = kt.url()
  await expect(kt.getByText(/Có 7 chỉ tiêu; quy chế quy định mỗi vị trí từ 04 đến 06 chỉ tiêu/)).toBeVisible()
  const plans = ['1.000.000.000', '100.000.000', '50.000.000', '0,05', '2']
  for (let i = 0; i < plans.length; i++) await kt.getByLabel(`Kế hoạch ${i + 1}`, { exact: true }).fill(plans[i])
  await kt.getByRole('button', { name: 'Lưu chỉ tiêu' }).click()
  await expect(kt.getByLabel('Kế hoạch 5', { exact: true })).toHaveValue('2')
  await gd.goto(gdSheetUrl)
  await expect(gd.getByRole('button', { name: 'Giao chỉ tiêu' })).toHaveCount(0)
  const ct = await as(browser, USERS.ct)
  await ct.goto(gdSheetUrl)
  await ct.getByRole('button', { name: 'Giao chỉ tiêu' }).click()
  await expect(ct.getByText('Đã giao, chờ chấm', { exact: true })).toBeVisible()
  await kt.goto(gdSheetUrl)
  const actuals = kt.locator('input[name^="actual-"]')
  for (const [i, v] of ['1.000.000.000', '100.000.000', '50.000.000', '0,05', '2', '1', '1'].entries()) await actuals.nth(i).fill(v)
  await kt.getByRole('button', { name: 'Lưu kết quả' }).click()
  await expect(kt.getByRole('row').filter({ hasText: 'Tổng' }).last()).toContainText('100')

  // Bảng lương tháng 05/2027: chốt công, KPI Công ty, lập bảng lương; điểm nhân viên lấy từ phiếu đã duyệt
  await kt.goto('/cham-cong?thang=2027-05')
  await kt.getByRole('button', { name: 'Điền công theo lịch' }).click()
  await expect(kt.getByText(/^Đã điền \d+ ngày công còn trống$/)).toBeVisible()
  await gd.goto('/cham-cong?thang=2027-05')
  await gd.getByRole('button', { name: 'Chốt công tháng' }).click()
  await expect(gd.getByText(/^Đã chốt \d/)).toBeVisible()
  await kt.goto('/bang-luong?thang=2027-05')
  await kt.getByLabel(/^Kế hoạch doanh thu thuần/).fill('600.000.000')
  await kt.getByLabel(/^Doanh thu thuần đã thu tiền/).fill('540.000.000')
  await kt.getByLabel(/^Kế hoạch lợi nhuận gộp/).fill('60.000.000')
  await kt.getByLabel(/^Lợi nhuận gộp thực hiện/).fill('48.000.000')
  await kt.getByLabel(/^Lợi nhuận trước thuế/).fill('5.000.000')
  await kt.getByLabel(/^Doanh thu thuần tháng/).fill('540.000.000')
  await kt.getByRole('button', { name: 'Lưu KPI Công ty' }).click()
  await expect(kt.getByText('Chờ Chủ tịch HĐTV xác nhận', { exact: true })).toBeVisible()
  await ct.goto('/bang-luong?thang=2027-05')
  await ct.getByRole('button', { name: 'Xác nhận KPI Công ty' }).click()
  await expect(ct.getByText('Chủ tịch HĐTV đã xác nhận', { exact: true })).toBeVisible()
  await kt.reload()
  await kt.getByRole('button', { name: 'Lập bảng lương' }).click()
  const inputRow = kt.getByRole('row').filter({ hasText: NV }).filter({ hasText: 'Theo phiếu KPI đã duyệt' })
  await expect(inputRow).toContainText('101,3')

  // Phiếu Giám đốc chưa duyệt thì chưa duyệt được bảng lương
  await gd.goto('/bang-luong?thang=2027-05')
  await gd.getByRole('button', { name: 'Duyệt bảng lương' }).click()
  await expect(gd.locator('p[role="alert"]')).toContainText(`Phiếu KPI cá nhân chưa duyệt`)
  await expect(gd.locator('p[role="alert"]')).toContainText(GD)

  // Chủ tịch HĐTV duyệt kết quả phiếu Giám đốc; bảng lương phải tính lại
  await ct.goto(gdSheetUrl)
  await ct.getByRole('button', { name: 'Duyệt kết quả' }).click()
  await expect(ct.getByText(/^100 · A - Hoàn thành tốt/)).toBeVisible()
  await kt.reload()
  await expect(kt.getByText(/Phiếu KPI cá nhân thay đổi sau lần tính gần nhất/).first()).toBeVisible()
})
