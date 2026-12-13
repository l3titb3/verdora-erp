'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import type { PaymentMethod, RetailChannel, RetailClaimKind, RetailClaimResult, RetailWarrantyGroup } from '@prisma/client'
import { prisma } from '@/lib/db'
import { requireUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { audit } from '@/lib/audit'
import { getCompany } from '@/lib/settings'
import { nextSeq } from '@/lib/counters'
import { roundVnd } from '@/lib/rules/money'
import { instantToDateOnly, parseDateOnly, todayVN } from '@/lib/rules/dates'
import { VAT_RATES, RETAIL_CHANNEL_LABEL } from '@/lib/labels'
import { claimNeedsDirector, claimOutsidePolicy, formatRetailNumber, mustSignContract, warrantyDaysFor, WARRANTY_GROUP_LABEL } from '@/lib/rules/retail'
import { bool, num, parseNumber, str, type ActionState } from '@/lib/action'
import { visibleRetailOrder } from '@/lib/queries/access'

const GROUPS = Object.keys(WARRANTY_GROUP_LABEL) as RetailWarrantyGroup[]
const RESULTS: RetailClaimResult[] = ['GIAO_BU', 'THAY_CAY', 'HOAN_TIEN', 'KHONG_BAO_HANH']

/** Thời điểm nhập từ ô datetime-local, hiểu theo giờ Việt Nam */
function parseVnDateTime(v: string | null): Date | null {
  if (!v || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return null
  const d = new Date(`${v}:00+07:00`)
  return Number.isNaN(d.getTime()) ? null : d
}

/** Lập đơn bán lẻ, cấp số Phiếu bảo hành cây (QC-KD-02 Điều 2, 3, 4; Phụ lục 01) */
export async function createRetailOrder(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.sellRetail(user)) return { error: 'Chỉ Giám đốc, Phòng Kinh doanh bán lẻ' }
  const company = await getCompany()

  const deliveryDate = parseDateOnly(str(fd, 'deliveryDate'))
  const channel = str(fd, 'channel') as RetailChannel | null
  const customerName = str(fd, 'customerName')
  const phone = str(fd, 'phone')
  const paymentMethod = str(fd, 'paymentMethod') as PaymentMethod | null
  const vatRate = num(fd, 'vatRate') ?? company.defaultVatRate
  const organization = bool(fd, 'organization')
  if (!deliveryDate) return { error: 'Chọn ngày giao hàng' }
  if (deliveryDate > todayVN()) return { error: 'Ngày giao hàng không được sau hôm nay. Lập đơn khi giao hàng.' }
  if (!channel || !(channel in RETAIL_CHANNEL_LABEL)) return { error: 'Chọn kênh bán' }
  if (!customerName) return { error: 'Nhập tên khách hàng' }
  if (!phone) return { error: 'Nhập số điện thoại khách hàng (ghi trên Phiếu bảo hành)' }
  if (paymentMethod !== 'TIEN_MAT' && paymentMethod !== 'CHUYEN_KHOAN') return { error: 'Chọn hình thức thanh toán' }
  if (!VAT_RATES.includes(vatRate)) return { error: 'Thuế suất GTGT không hợp lệ' }
  if (!bool(fd, 'noReturnInformed')) return { error: 'Xác nhận đã thông báo chính sách không đổi trả cho khách trước khi thanh toán (Điều 5.1)' }

  const names = fd.getAll('lineName').map(String)
  const lines: Array<{ productId: string | null; name: string; spec: string | null; unit: string; quantity: number; unitPrice: number; amount: number; warrantyGroup: RetailWarrantyGroup; warrantyDays: number; sortOrder: number }> = []
  for (let i = 0; i < names.length; i++) {
    const name = names[i].trim()
    const qtyRaw = String(fd.getAll('lineQty')[i] ?? '')
    const priceRaw = String(fd.getAll('linePrice')[i] ?? '')
    if (!name && !qtyRaw.trim() && !priceRaw.trim()) continue
    const quantity = parseNumber(qtyRaw)
    const unitPrice = parseNumber(priceRaw)
    const group = String(fd.getAll('lineGroup')[i] ?? '') as RetailWarrantyGroup
    if (!name) return { error: `Dòng ${i + 1}: nhập tên cây, sản phẩm` }
    if (quantity === null || quantity <= 0) return { error: `Dòng ${i + 1}: số lượng phải lớn hơn 0` }
    if (unitPrice === null || unitPrice < 0) return { error: `Dòng ${i + 1}: đơn giá không hợp lệ` }
    if (!GROUPS.includes(group)) return { error: `Dòng ${i + 1}: chọn nhóm bảo hành` }
    lines.push({
      productId: String(fd.getAll('lineProduct')[i] ?? '') || null,
      name,
      spec: String(fd.getAll('lineSpec')[i] ?? '').trim() || null,
      unit: String(fd.getAll('lineUnit')[i] ?? '').trim() || 'Cây',
      quantity,
      unitPrice: roundVnd(unitPrice),
      amount: roundVnd(quantity * unitPrice),
      warrantyGroup: group,
      warrantyDays: warrantyDaysFor(group, company),
      sortOrder: lines.length,
    })
  }
  if (!lines.length) return { error: 'Nhập ít nhất một dòng sản phẩm' }
  const subtotal = lines.reduce((s, l) => s + l.amount, 0)
  if (mustSignContract({ organization, subtotal }, company.retailOrderMax)) {
    return { error: `Đơn của tổ chức từ ${company.retailOrderMax.toLocaleString('vi-VN')} đồng (chưa VAT) ký hợp đồng mua bán theo Mẫu 03.1, không lập đơn bán lẻ (QC-KD-02 Điều 1.2)` }
  }
  const vatAmount = roundVnd((subtotal * vatRate) / 100)
  const year = deliveryDate.getUTCFullYear()

  const order = await prisma.$transaction(async (tx) => {
    const seq = await nextSeq(tx, `PBH-${year}`)
    const o = await tx.retailOrder.create({
      data: {
        number: formatRetailNumber(seq, year),
        year,
        seq,
        deliveryDate,
        channel,
        customerName,
        phone,
        address: str(fd, 'address'),
        organization,
        marketingConsent: bool(fd, 'marketingConsent'),
        paymentMethod,
        invoiceNo: str(fd, 'invoiceNo'),
        vatRate,
        subtotal,
        vatAmount,
        total: subtotal + vatAmount,
        careLight: str(fd, 'careLight'),
        careWater: str(fd, 'careWater'),
        careFertilizer: str(fd, 'careFertilizer'),
        careNote: str(fd, 'careNote'),
        sellerId: user.id,
        createdById: user.id,
        lines: { create: lines },
      },
    })
    await audit(tx, { userId: user.id, action: 'BAN_LE', entity: 'RetailOrder', entityId: o.id, detail: `${o.number} ${o.total}` })
    return o
  })
  revalidatePath('/ban-le')
  redirect(`/ban-le/${order.id}`)
}

/** Ghi số hóa đơn điện tử (Điều 2.3: mỗi lần bán đều lập hóa đơn, kể cả khi khách không lấy) */
export async function setRetailInvoice(orderId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  const o = await visibleRetailOrder(user, orderId)
  if (!can.setRetailInvoice(user, o)) return { error: 'Bạn không có quyền ghi số hóa đơn đơn này' }
  const invoiceNo = str(fd, 'invoiceNo')
  if (!invoiceNo) return { error: 'Nhập số hóa đơn' }
  await prisma.$transaction(async (tx) => {
    await tx.retailOrder.update({ where: { id: orderId }, data: { invoiceNo } })
    await audit(tx, { userId: user.id, action: 'GHI_HOA_DON_BAN_LE', entity: 'RetailOrder', entityId: orderId, detail: invoiceNo })
  })
  revalidatePath(`/ban-le/${orderId}`)
  revalidatePath('/ban-le')
  return { ok: 'Đã ghi số hóa đơn' }
}

/** Tiếp nhận phản ánh lỗi giao hàng hoặc yêu cầu bảo hành (Phiếu yêu cầu bảo hành BM-KD-11; Điều 5.2, 6, 7) */
export async function addRetailClaim(orderId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.sellRetail(user)) return { error: 'Chỉ Giám đốc, Phòng Kinh doanh tiếp nhận yêu cầu' }
  const o = await prisma.retailOrder.findUnique({ where: { id: (await visibleRetailOrder(user, orderId)).id }, include: { lines: true } })
  if (!o) return { error: 'Không tìm thấy đơn' }
  const kind = str(fd, 'kind') as RetailClaimKind | null
  if (kind !== 'LOI_GIAO' && kind !== 'BAO_HANH') return { error: 'Chọn loại yêu cầu' }
  const reportedAt = parseVnDateTime(str(fd, 'reportedAt'))
  if (!reportedAt) return { error: 'Nhập thời điểm khách báo' }
  if (reportedAt > new Date()) return { error: 'Thời điểm khách báo không được sau hiện tại' }
  const reportedDate = instantToDateOnly(reportedAt)
  if (reportedDate < o.deliveryDate) return { error: 'Thời điểm khách báo trước ngày giao hàng' }
  const description = str(fd, 'description')
  if (!description) return { error: 'Ghi nội dung phản ánh, tình trạng cây' }
  const lineId = str(fd, 'lineId')
  const line = lineId ? o.lines.find((l) => l.id === lineId) ?? null : null
  if (lineId && !line) return { error: 'Dòng sản phẩm không thuộc đơn này' }
  if (kind === 'BAO_HANH' && !line) return { error: 'Chọn cây, sản phẩm yêu cầu bảo hành' }
  const outsidePolicy = claimOutsidePolicy(kind, reportedAt, reportedDate, o.deliveryDate, line)
  await prisma.$transaction(async (tx) => {
    const c = await tx.retailClaim.create({
      data: { orderId, lineId: line?.id ?? null, kind, reportedAt, description, evidence: str(fd, 'evidence'), outsidePolicy, createdById: user.id },
    })
    await audit(tx, { userId: user.id, action: 'TIEP_NHAN_BAO_HANH', entity: 'RetailClaim', entityId: c.id, detail: `${o.number} ${kind}` })
  })
  revalidatePath(`/ban-le/${orderId}`)
  revalidatePath('/ban-le')
  return {
    ok: outsidePolicy
      ? 'Đã tiếp nhận. Yêu cầu nằm ngoài Chính sách (quá hạn báo hoặc ngoài thời hạn, nhóm không bảo hành): nếu hỗ trợ thì trình Giám đốc duyệt.'
      : 'Đã tiếp nhận. Phản hồi khách trong 24 giờ làm việc; kết luận trong 03 ngày làm việc.',
  }
}

/** Kết luận kiểm tra, xử lý (Điều 5.2, 6.2, 6.3, 8) */
export async function concludeRetailClaim(claimId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.sellRetail(user)) return { error: 'Chỉ Giám đốc, Phòng Kinh doanh xử lý yêu cầu' }
  const claim = await prisma.retailClaim.findUnique({ where: { id: claimId } })
  if (!claim) return { error: 'Không tìm thấy yêu cầu' }
  await visibleRetailOrder(user, claim.orderId)
  if (claim.status !== 'CHO_KIEM_TRA') return { error: 'Yêu cầu đã có kết luận' }
  const result = str(fd, 'result') as RetailClaimResult | null
  if (!result || !RESULTS.includes(result)) return { error: 'Chọn cách xử lý' }
  if (claim.kind === 'LOI_GIAO' && result === 'THAY_CAY') return { error: 'Lỗi giao hàng xử lý bằng giao bù hoặc hoàn tiền (Điều 5.2)' }
  if (claim.kind === 'BAO_HANH' && result === 'GIAO_BU') return { error: 'Bảo hành xử lý bằng thay cây hoặc hoàn tiền (Điều 6.2)' }
  const cause = str(fd, 'cause')
  if (!cause) return { error: 'Ghi nguyên nhân theo kết quả kiểm tra (BM-KD-07)' }
  const replacedQty = num(fd, 'replacedQty') ?? 0
  const value = roundVnd(num(fd, 'value') ?? 0)
  if (replacedQty < 0 || value < 0) return { error: 'Số lượng, giá trị không hợp lệ' }
  if ((result === 'GIAO_BU' || result === 'THAY_CAY') && replacedQty <= 0) return { error: 'Nhập số cây giao bù, thay thế' }
  if (result === 'HOAN_TIEN' && value <= 0) return { error: 'Nhập số tiền hoàn' }
  const director = can.approveRetailClaim(user)
  const needs = claimNeedsDirector(result, claim.outsidePolicy)
  const status = result === 'KHONG_BAO_HANH' ? 'TU_CHOI' : needs && !director ? 'CHO_DUYET' : 'DA_XU_LY'
  await prisma.$transaction(async (tx) => {
    await tx.retailClaim.update({
      where: { id: claimId },
      data: {
        result,
        cause,
        replacedQty: result === 'KHONG_BAO_HANH' ? 0 : replacedQty,
        value: result === 'KHONG_BAO_HANH' ? 0 : value,
        status,
        resolvedAt: status === 'CHO_DUYET' ? null : new Date(),
        decidedById: needs && director ? user.id : null,
      },
    })
    await audit(tx, { userId: user.id, action: 'KET_LUAN_BAO_HANH', entity: 'RetailClaim', entityId: claimId, detail: `${result} ${status}` })
  })
  revalidatePath(`/ban-le/${claim.orderId}`)
  revalidatePath('/ban-le')
  if (status === 'CHO_DUYET') return { ok: 'Đã ghi kết luận. Hoàn tiền hoặc xử lý ngoài Chính sách chờ Giám đốc duyệt.' }
  return { ok: 'Đã ghi kết luận xử lý' }
}

/** Giám đốc duyệt hoàn tiền, xử lý ngoài Chính sách (Điều 8.2) */
export async function decideRetailClaim(claimId: string, approve: boolean, _prev?: ActionState, _fd?: FormData): Promise<ActionState> {
  const user = await requireUser()
  if (!can.approveRetailClaim(user)) return { error: 'Chỉ Giám đốc duyệt' }
  const claim = await prisma.retailClaim.findUnique({ where: { id: claimId } })
  if (!claim || claim.status !== 'CHO_DUYET') return { error: 'Yêu cầu không ở trạng thái chờ duyệt' }
  await prisma.$transaction(async (tx) => {
    await tx.retailClaim.update({
      where: { id: claimId },
      data: { status: approve ? 'DA_XU_LY' : 'TU_CHOI', decidedById: user.id, resolvedAt: new Date(), ...(approve ? {} : { replacedQty: 0, value: 0 }) },
    })
    await audit(tx, { userId: user.id, action: approve ? 'DUYET_BAO_HANH' : 'KHONG_DUYET_BAO_HANH', entity: 'RetailClaim', entityId: claimId })
  })
  revalidatePath(`/ban-le/${claim.orderId}`)
  revalidatePath('/ban-le')
  return { ok: approve ? 'Đã duyệt' : 'Đã không duyệt' }
}
