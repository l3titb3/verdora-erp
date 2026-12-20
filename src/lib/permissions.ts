import type { Prisma, Role } from '@prisma/client'
import type { SessionUser } from './auth'

type U = Pick<SessionUser, 'id' | 'role' | 'isChairman'>

const is = (u: U, ...roles: Role[]) => roles.includes(u.role)

/** Nhân viên kinh doanh chỉ thấy khách hàng, giao dịch mình phụ trách và khách chưa giao người */
export function seesAll(u: U): boolean {
  return u.role !== 'NV_KINH_DOANH'
}

export function customerScope(u: U): Prisma.CustomerWhereInput {
  return seesAll(u) ? {} : { OR: [{ ownerId: u.id }, { ownerId: null }] }
}

export function opportunityScope(u: U): Prisma.OpportunityWhereInput {
  return seesAll(u) ? {} : { OR: [{ ownerId: u.id }, { ownerId: null }] }
}

export function quoteScope(u: U): Prisma.QuoteWhereInput {
  return seesAll(u) ? {} : { OR: [{ createdById: u.id }, { customer: { ownerId: u.id } }] }
}

export function contractScope(u: U): Prisma.ContractWhereInput {
  return seesAll(u) ? {} : { OR: [{ ownerId: u.id }, { createdById: u.id }] }
}

/** Đơn bán lẻ: nhân viên thấy đơn mình bán hoặc mình lập */
export function retailScope(u: U): Prisma.RetailOrderWhereInput {
  return seesAll(u) ? {} : { OR: [{ sellerId: u.id }, { createdById: u.id }] }
}

/** Gói thầu: nhân viên thấy gói mình phụ trách, mình lập hoặc chưa giao người */
export function tenderScope(u: U): Prisma.TenderWhereInput {
  return seesAll(u) ? {} : { OR: [{ ownerId: u.id }, { createdById: u.id }, { ownerId: null }] }
}

/** Dự toán theo định mức: nhân viên kinh doanh chỉ thấy dự toán mình lập */
export function estimateScope(u: U): Prisma.EstimateWhereInput {
  return seesAll(u) ? {} : { createdById: u.id }
}

/** Phiếu tính giá nhanh: nhân viên kinh doanh chỉ thấy phiếu mình lập */
export function quickPriceScope(u: U): Prisma.QuickPriceWhereInput {
  return seesAll(u) ? {} : { createdById: u.id }
}

export function receivableScope(u: U): Prisma.ReceivableWhereInput {
  return seesAll(u) ? {} : { OR: [{ ownerId: u.id }, { customer: { ownerId: u.id } }] }
}

export const can = {
  /** Tạo khách hàng, cơ hội, báo giá, hợp đồng (Phòng KD và Giám đốc) */
  sell: (u: U) => is(u, 'GIAM_DOC', 'PGD_KINH_DOANH', 'NV_KINH_DOANH'),
  editCustomer: (u: U, c: { ownerId: string | null }) =>
    is(u, 'GIAM_DOC', 'CHU_TICH_HDTV', 'PGD_KINH_DOANH', 'KE_TOAN') || (u.role === 'NV_KINH_DOANH' && (c.ownerId === u.id || c.ownerId === null)),
  /** Giao khách hàng, cơ hội cho nhân viên */
  assignOwner: (u: U) => is(u, 'GIAM_DOC', 'PGD_KINH_DOANH'),
  editSales: (u: U, rec: { ownerId?: string | null; createdById?: string }) =>
    is(u, 'GIAM_DOC', 'PGD_KINH_DOANH') ||
    (u.role === 'NV_KINH_DOANH' && (rec.ownerId === u.id || rec.createdById === u.id || rec.ownerId === null)),
  /** Khảo sát: Phòng KT cùng NVKD (QT-KD-01 bước 3) */
  survey: (u: U) => is(u, 'GIAM_DOC', 'PGD_KINH_DOANH', 'PGD_KY_THUAT', 'NV_KINH_DOANH'),
  manageProducts: (u: U) => is(u, 'GIAM_DOC', 'PGD_KINH_DOANH', 'PGD_KY_THUAT'),
  /** Phòng HCKT rà soát hình thức hợp đồng trước khi trình ký */
  reviewContract: (u: U) => is(u, 'GIAM_DOC', 'KE_TOAN'),
  /** Ghi hóa đơn, đợt thanh toán, phiếu thu: Phòng HCKT (Giám đốc trực tiếp phụ trách) */
  manageReceivables: (u: U) => is(u, 'GIAM_DOC', 'KE_TOAN'),
  manageSettings: (u: U) => is(u, 'GIAM_DOC'),
  /** Giám đốc chấp thuận triển khai khi chưa nhận tạm ứng */
  waiveAdvance: (u: U) => is(u, 'GIAM_DOC'),
  /** Lập phiếu đăng ký người mang về BM-KD-13 (QC-KD-01 Điều 5.1) */
  registerBroker: (u: U) => is(u, 'GIAM_DOC', 'CHU_TICH_HDTV', 'PGD_KINH_DOANH', 'PGD_KY_THUAT', 'NV_KINH_DOANH'),
  /** Xem chi phí môi giới, bảng tổng hợp theo quý (QC-KD-01 Điều 8.3) */
  viewBrokerage: (u: U) => seesAll(u),
  /** Lập đề nghị chi, ghi chuyển khoản: Giám đốc lập, kế toán kiểm soát (QC-KD-01 Điều 8.1) */
  managePayouts: (u: U) => is(u, 'GIAM_DOC', 'KE_TOAN'),
  /** Phiếu giao vai trò khi cấp mã công trình (Quy chế 05.1 Điều 4.2) */
  assignRoles: (u: U) => is(u, 'GIAM_DOC'),
  /**
   * Cập nhật tiến độ, kiểm tra bảo hành công trình (QT-KT-01): Giám đốc, PGĐ Kỹ thuật - Thi công,
   * người phụ trách hợp đồng và người được giao vai trò trên Phiếu giao vai trò
   */
  updateProject: (u: U, c: { ownerId: string | null; salesRoleId: string | null; techRoleId: string | null; opsRoleId: string | null }) =>
    is(u, 'GIAM_DOC', 'PGD_KY_THUAT') || [c.ownerId, c.salesRoleId, c.techRoleId, c.opsRoleId].includes(u.id),
  /** Duyệt dự toán, khoản chi ngoài dự toán, chốt quyết toán công trình (05.1 Điều 4.3; QT-KT-01 mục 4; 01.3 Điều 8) */
  approveBudget: (u: U) => is(u, 'GIAM_DOC'),
  /** Bán lẻ cho khách cá nhân, hộ gia đình (QC-KD-02): Giám đốc, Phòng KD */
  sellRetail: (u: U) => is(u, 'GIAM_DOC', 'PGD_KINH_DOANH', 'NV_KINH_DOANH'),
  /** Ghi số hóa đơn điện tử của đơn bán lẻ: người bán, Giám đốc, Kế toán */
  setRetailInvoice: (u: U, o: { sellerId: string; createdById: string }) => is(u, 'GIAM_DOC', 'KE_TOAN') || o.sellerId === u.id || o.createdById === u.id,
  /** Hoàn tiền, xử lý ngoài Chính sách QC-KD-02 (Điều 8.2) */
  approveRetailClaim: (u: U) => is(u, 'GIAM_DOC'),
  /** QT-KD-02 bước 1, 4, 5, 10: Phòng KD theo dõi gói thầu, lập hồ sơ */
  trackTenders: (u: U) => is(u, 'GIAM_DOC', 'PGD_KINH_DOANH', 'PGD_KY_THUAT', 'NV_KINH_DOANH'),
  /** QT-KD-02 bước 2: PGĐ Kinh doanh, PGĐ Kỹ thuật - Thi công đánh giá sơ bộ; chưa bổ nhiệm PGĐ thì Giám đốc */
  assessTenders: (u: U) => is(u, 'GIAM_DOC', 'PGD_KINH_DOANH', 'PGD_KY_THUAT'),
  /** QT-KD-02 bước 3, 6, 7: Giám đốc quyết định tham dự, mở bảo lãnh, duyệt giá, nộp hồ sơ */
  decideTenders: (u: U) => is(u, 'GIAM_DOC'),
  /** Danh sách tự lập, tự duyệt hằng tháng: Chủ tịch HĐTV xem; Giám đốc, kế toán đối chiếu */
  viewSelfApproval: (u: U) => u.isChairman || is(u, 'GIAM_DOC', 'KE_TOAN'),
  /** Lập dự toán theo định mức: Giám đốc, PGĐ Kỹ thuật - Thi công, NV kinh doanh (đặc tả module dự toán GĐ1, Ken duyệt 18/12/2026) */
  estimate: (u: U) => is(u, 'GIAM_DOC', 'PGD_KY_THUAT', 'NV_KINH_DOANH'),
  /** Sửa dự toán: Giám đốc, PGĐ Kỹ thuật - Thi công hoặc người lập */
  editEstimate: (u: U, e: { createdById: string }) => is(u, 'GIAM_DOC', 'PGD_KY_THUAT') || (u.role === 'NV_KINH_DOANH' && e.createdById === u.id),
  /** Nhập định mức, bảng giá, tỷ lệ chi phí: Giám đốc, PGĐ Kỹ thuật - Thi công */
  manageNorms: (u: U) => is(u, 'GIAM_DOC', 'PGD_KY_THUAT'),
  /** Tính giá nhanh: Giám đốc, PGĐ Kinh doanh, PGĐ Kỹ thuật - Thi công, NV kinh doanh (Ken yêu cầu 19/12/2026) */
  quickPrice: (u: U) => is(u, 'GIAM_DOC', 'PGD_KINH_DOANH', 'PGD_KY_THUAT', 'NV_KINH_DOANH'),
  /** Sửa phiếu tính giá: Giám đốc hoặc người lập */
  editQuickPrice: (u: U, p: { createdById: string }) => is(u, 'GIAM_DOC') || p.createdById === u.id,
  /** Duyệt dự toán, định mức, bảng giá: Giám đốc */
  approveEstimate: (u: U) => is(u, 'GIAM_DOC'),
  /** Hồ sơ nhân viên, hợp đồng lao động, tiền lương: Giám đốc, Chủ tịch HĐTV (lương Ban Giám đốc do HĐTV chấp thuận), Phòng HCKT */
  viewHr: (u: U) => u.isChairman || is(u, 'GIAM_DOC', 'KE_TOAN'),
  /** Lập hồ sơ nhân viên, soạn hợp đồng lao động: Phòng HCKT (02.1), Giám đốc */
  manageHr: (u: U) => is(u, 'GIAM_DOC', 'KE_TOAN'),
  /**
   * Duyệt đơn nghỉ, phiếu làm thêm giờ, chốt công tháng: Giám đốc (Nội quy Điều 4.1; Mẫu BM-NS-08, BM-NS-09; 02.4 Điều 11.3
   * "Phó Giám đốc phụ trách, Trưởng bộ phận chốt công": chưa bổ nhiệm nên Giám đốc trực tiếp đảm nhiệm)
   */
  approveTime: (u: U) => is(u, 'GIAM_DOC'),
  /** Duyệt, mở lại bảng lương tháng (02.4 Điều 11.3: Giám đốc duyệt ngày 04) */
  approvePayroll: (u: U) => is(u, 'GIAM_DOC'),
  /**
   * Giao chỉ tiêu, duyệt kết quả KPI cá nhân (02.5 Điều 12 bước 1, 6): Giám đốc; phiếu KPI của Giám đốc do Chủ tịch HĐTV giao và
   * đánh giá (02.5 Điều 6, 6a khoản 1)
   */
  decideKpi: (u: U, sheet: { forDirector: boolean }) => (sheet.forDirector ? u.isChairman : is(u, 'GIAM_DOC')),
  /** Xem phân bổ lợi nhuận, Quỹ hiệu quả quý (05.1 Điều 2.4: công khai cho người được hưởng; HĐTV phê duyệt) */
  viewProfitShare: (u: U) => u.isChairman || is(u, 'GIAM_DOC', 'KE_TOAN'),
  /** Lập số liệu phân bổ: Phòng HCKT (Kế toán), Giám đốc (05.1 Điều 2.4, 9d) */
  manageProfitShare: (u: U) => is(u, 'GIAM_DOC', 'KE_TOAN'),
  /** Duyệt thưởng đội thi công (05.1 Điều 2.4); đề xuất Quỹ hiệu quả quý trình HĐTV (Điều 9d) */
  proposeFund: (u: U) => is(u, 'GIAM_DOC'),
  /** HĐTV phê duyệt Quỹ hiệu quả quý; phần của Giám đốc do Chủ tịch HĐTV biểu quyết, Giám đốc không tự duyệt (05.1 Điều 9d) */
  approveFund: (u: U) => u.isChairman,
  /**
   * Ghi nhận ký hợp đồng lao động: người ký phía Công ty. Hợp đồng với Giám đốc: Chủ tịch HĐTV ký theo nghị quyết HĐTV
   * (Điều lệ Điều 12.2.đ); hợp đồng khác: Giám đốc
   */
  signLabor: (u: U, signer: 'GIAM_DOC' | 'CHU_TICH_HDTV') => (signer === 'CHU_TICH_HDTV' ? u.isChairman : is(u, 'GIAM_DOC')),
}
