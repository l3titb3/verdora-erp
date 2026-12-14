import { expect, test, type Browser, type Page } from '@playwright/test'

const PASSWORD = 'Kiem-thu-2026'
const USERS = { gd: 'giamdoc@verdora.local', kt: 'ketoan@verdora.local', nv: 'kinhdoanh@verdora.local' }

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

async function fillPayment(page: Page, f: { worker: string; kind: string; contract?: string; description: string; from: string; to: string; days?: string; dayRate?: string; quantity?: string; unit?: string; unitPrice?: string }) {
  await page.getByLabel(/^Người làm/).selectOption({ label: f.worker })
  await page.getByLabel(/^Hình thức/).selectOption({ label: f.kind })
  if (f.contract) await page.getByLabel(/^Công trình/).selectOption(f.contract)
  await page.getByLabel(/^Nội dung công việc/).fill(f.description)
  await page.getByLabel(/^Từ ngày/).fill(f.from)
  await page.getByLabel(/^Đến ngày/).fill(f.to)
  if (f.days) await page.getByLabel(/^Số ngày công/).fill(f.days)
  if (f.dayRate) await page.getByLabel(/^Đơn giá ngày công/).fill(f.dayRate)
  if (f.quantity) await page.getByLabel(/^Khối lượng nghiệm thu/).fill(f.quantity)
  if (f.unit) await page.getByLabel(/^Đơn vị tính/).fill(f.unit)
  if (f.unitPrice) await page.getByLabel(/^Đơn giá khoán/).fill(f.unitPrice)
}

// Chạy sau sales-flow (thứ tự tên tệp): cần một công trình đã ký, chưa chốt quyết toán để ghi chi phí nhân công
test('Công nhật, khoán (02.4 Điều 7.9, 7a): khoản trả thêm thay bảo hiểm, khấu trừ 10%, Giám đốc duyệt ghi chi phí công trình, chi chuyển khoản', async ({ browser }) => {
  const nv = await as(browser, USERS.nv)
  await nv.goto('/cong-nhat')
  await expect(nv.getByRole('heading', { level: 1 })).toContainText('Chào')

  // Kế toán thêm người làm; bản cam kết chỉ cho người đã có mã số thuế
  const kt = await as(browser, USERS.kt)
  await kt.goto('/cong-nhat/nguoi-lam')
  await expect(kt.getByRole('heading', { level: 1 })).toHaveText('Người làm công nhật, khoán')
  await kt.getByLabel(/^Họ tên/).fill('Người làm công nhật A')
  await kt.getByRole('button', { name: 'Thêm người làm' }).click()
  await expect(kt.getByRole('cell', { name: 'Người làm công nhật A', exact: true })).toBeVisible()
  await kt.getByLabel(/^Họ tên/).fill('Người nhận khoán B')
  await kt.getByLabel(/^Năm đã nộp bản cam kết/).fill('2026')
  await kt.getByRole('button', { name: 'Thêm người làm' }).click()
  await expect(kt.locator('p[role="alert"]')).toHaveText('Bản cam kết chỉ áp dụng cho người đã có mã số thuế')
  await kt.getByLabel(/^Năm đã nộp bản cam kết/).fill('')
  await kt.getByRole('button', { name: 'Thêm người làm' }).click()
  await expect(kt.getByRole('cell', { name: 'Người nhận khoán B', exact: true })).toBeVisible()

  // Phiếu công nhật 1 gắn công trình: kiểm tra kỳ trả, đơn giá tối thiểu
  await kt.goto('/cong-nhat/moi')
  await expect(kt.getByRole('heading', { level: 1 })).toHaveText('Lập phiếu thanh toán tiền công')
  const project = kt.locator('select[name="contractId"] option', { hasText: /^CT-\d{4}-\d{3}/ }).first()
  const projectId = (await project.getAttribute('value'))!
  await fillPayment(kt, { worker: 'Người làm công nhật A', kind: 'Công nhật (hợp đồng lao động dưới 01 tháng)', contract: projectId, description: 'Trồng cỏ lá gừng', from: '2026-02-01', to: '2026-02-16', days: '10', dayRate: '300.000' })
  await kt.getByRole('button', { name: 'Lưu phiếu' }).click()
  await expect(kt.locator('p[role="alert"]')).toHaveText('Kỳ trả công nhật không quá 15 ngày một lần (02.4 Điều 7a.3); tách thành nhiều kỳ')
  await kt.getByLabel(/^Đến ngày/).fill('2026-02-14')
  await kt.getByLabel(/^Đơn giá ngày công/).fill('195.000')
  await kt.getByRole('button', { name: 'Lưu phiếu' }).click()
  await expect(kt.locator('p[role="alert"]')).toHaveText('Đơn giá ngày công thấp hơn lương tối thiểu giờ x 8 giờ (195.200 đồng)')
  await kt.getByLabel(/^Đơn giá ngày công/).fill('300.000')
  await kt.getByRole('button', { name: 'Lưu phiếu' }).click()
  await expect(kt.getByRole('heading', { level: 1 })).toContainText('Phiếu thanh toán CN-2026-')
  const p1 = kt.url()
  const ref1 = (await kt.getByRole('heading', { level: 1 }).textContent())!.replace('Phiếu thanh toán ', '')
  // 10 x 300.000 = 3.000.000; trả thêm 21,5% = 645.000; tổng 3.645.000 dưới 5 triệu: không khấu trừ
  await expect(kt.getByRole('row', { name: /^Tiền công 3\.000\.000/ })).toBeVisible()
  await expect(kt.getByRole('row', { name: /21,5%, khoản 3 Điều 168 BLLĐ\) 645\.000/ })).toBeVisible()
  await expect(kt.getByRole('row', { name: /^Thuế TNCN khấu trừ 0/ })).toBeVisible()
  await expect(kt.getByRole('row', { name: /^Thực nhận 3\.645\.000/ })).toBeVisible()
  await expect(kt.getByRole('button', { name: 'Duyệt phiếu' })).toHaveCount(0)

  // Phiếu công nhật 2 liền kỳ trước: cộng lại đủ 01 tháng thì cảnh báo người duyệt
  await kt.goto('/cong-nhat/moi')
  await fillPayment(kt, { worker: 'Người làm công nhật A', kind: 'Công nhật (hợp đồng lao động dưới 01 tháng)', description: 'Chăm sóc cỏ', from: '2026-02-15', to: '2026-02-28', days: '12', dayRate: '300.000' })
  await kt.getByRole('button', { name: 'Lưu phiếu' }).click()
  await expect(kt.getByRole('heading', { level: 1 })).toContainText('Phiếu thanh toán CN-2026-')
  await expect(kt.getByText(/Các kỳ công nhật liền nhau của người này đã đủ 01 tháng/)).toBeVisible()
  await expect(kt.getByRole('row', { name: /^Thực nhận 4\.374\.000/ })).toBeVisible()

  // Phiếu khoán: 400 m2 x 30.000 = 12.000.000, không có khoản trả thêm, khấu trừ 10% = 1.200.000
  await kt.goto('/cong-nhat/moi')
  await fillPayment(kt, { worker: 'Người nhận khoán B', kind: 'Khoán việc (hợp đồng dịch vụ)', description: 'Vệ sinh mặt bằng', from: '2026-02-10', to: '2026-02-20', quantity: '400', unit: 'm2', unitPrice: '30.000' })
  await kt.getByRole('button', { name: 'Lưu phiếu' }).click()
  await expect(kt.getByRole('heading', { level: 1 })).toContainText('Phiếu thanh toán CN-2026-')
  const p3 = kt.url()
  await expect(kt.getByText(/Khoán việc: chỉ thanh toán theo khối lượng nghiệm thu/)).toBeVisible()
  await expect(kt.getByRole('row', { name: /^Thuế TNCN khấu trừ \(10%\) 1\.200\.000/ })).toBeVisible()
  await expect(kt.getByRole('row', { name: /^Thực nhận 10\.800\.000/ })).toBeVisible()

  // Giám đốc thấy phiếu chờ duyệt trong Việc cần làm, duyệt phiếu 1: ghi chi phí nhân công của công trình
  const gd = await as(browser, USERS.gd)
  await gd.goto('/viec-can-lam')
  await gd.getByRole('link', { name: '3 phiếu thanh toán chờ Giám đốc duyệt' }).click()
  await expect(gd.getByRole('heading', { level: 1 })).toHaveText('Công nhật, khoán')
  await gd.getByRole('link', { name: ref1 }).click()
  await expect(gd.getByRole('heading', { level: 1 })).toHaveText(`Phiếu thanh toán ${ref1}`)
  await gd.getByRole('button', { name: 'Duyệt phiếu' }).click()
  await expect(gd.getByText('Đã duyệt, chờ chi', { exact: true })).toBeVisible()
  await gd.goto(`/hop-dong/${projectId}`)
  await expect(gd.getByRole('row', { name: new RegExp(`Công nhật: Người làm công nhật A - Trồng cỏ lá gừng.*${ref1}.*3\\.645\\.000`) })).toBeVisible()

  // Mở lại khi chưa chi: xóa khoản chi phí đã ghi; duyệt lại
  await gd.goto(p1)
  await gd.getByLabel(/^Lý do/).fill('Kiểm tra lại bảng chấm công')
  await gd.getByRole('button', { name: 'Mở lại phiếu' }).click()
  await expect(gd.getByText('Chờ Giám đốc duyệt', { exact: true })).toBeVisible()
  await gd.goto(`/hop-dong/${projectId}`)
  await expect(gd.getByText(`Công nhật: Người làm công nhật A - Trồng cỏ lá gừng`)).toHaveCount(0)
  await gd.goto(p1)
  await gd.getByRole('button', { name: 'Duyệt phiếu' }).click()
  await expect(gd.getByText('Đã duyệt, chờ chi', { exact: true })).toBeVisible()

  // Duyệt phiếu khoán; Kế toán chi: từ 5 triệu không được trả tiền mặt
  await gd.goto(p3)
  await gd.getByRole('button', { name: 'Duyệt phiếu' }).click()
  await expect(gd.getByText('Đã duyệt, chờ chi', { exact: true })).toBeVisible()
  await kt.goto(p3)
  await kt.getByLabel(/^Hình thức chi/).selectOption({ label: 'Tiền mặt' })
  await kt.getByLabel(/^Ghi chú chi/).fill('Người nhận không có tài khoản')
  await kt.getByRole('button', { name: 'Ghi nhận đã chi' }).click()
  await expect(kt.locator('p[role="alert"]')).toHaveText('Khoản chi từ 5.000.000 đồng phải chuyển khoản (Nghị định 320/2025/NĐ-CP Điều 9; 02.4 Điều 7a.3)')
  await kt.getByLabel(/^Hình thức chi/).selectOption({ label: 'Chuyển khoản' })
  await kt.getByLabel(/^Ghi chú chi/).fill('')
  await kt.getByRole('button', { name: 'Ghi nhận đã chi' }).click()
  await expect(kt.getByRole('term').filter({ hasText: /^Đã chi$/ })).toBeVisible()

  // Danh sách tháng 02/2026 và tổng hợp thuế đã khấu trừ theo tháng chi trả (tháng hiện tại)
  await kt.goto('/cong-nhat?thang=2026-02')
  await expect(kt.getByRole('row', { name: /^Cộng 18\.600\.000 1\.419\.000 1\.200\.000 18\.819\.000/ })).toBeVisible()
  await kt.goto('/cong-nhat')
  await expect(kt.getByRole('row', { name: /^Người nhận khoán B Chưa có 1 12\.000\.000 1\.200\.000$/ })).toBeVisible()

  // In bảng thanh toán có cột ký nhận
  await kt.goto(p3.replace('/cong-nhat/', '/in/cong-nhat/'))
  await expect(kt.getByRole('heading', { level: 1 })).toHaveText('BẢNG THANH TOÁN TIỀN CÔNG KHOÁN VIỆC')
  const printed = await kt.locator('body').innerText()
  expect(printed).toContain('Ký nhận')
  expect(printed).toMatch(/Người nhận khoán B\s+400 m2 x 30\.000\s+12\.000\.000\s+1\.200\.000\s+10\.800\.000/)
  expect(printed).toContain('02.4')
})
