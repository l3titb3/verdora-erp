import type {
  ActivityType,
  BrokerKind,
  ContractStatus,
  ContractType,
  CustomerStatus,
  CustomerType,
  OpportunityStage,
  PaymentMethod,
  PayoutStatus,
  QuoteStatus,
  Role,
  SignerLevel,
} from '@prisma/client'

export const ROLE_LABEL: Record<Role, string> = {
  GIAM_DOC: 'Giám đốc',
  CHU_TICH_HDTV: 'Chủ tịch HĐTV',
  PGD_KINH_DOANH: 'PGĐ phụ trách Kinh doanh',
  PGD_KY_THUAT: 'PGĐ phụ trách Kỹ thuật - Thi công',
  KE_TOAN: 'Kế toán',
  NV_KINH_DOANH: 'Nhân viên kinh doanh',
}

export const CUSTOMER_TYPE_LABEL: Record<CustomerType, string> = {
  CA_NHAN: 'Khách lẻ / cá nhân',
  TO_CHUC: 'Doanh nghiệp, tổ chức',
}

export const CUSTOMER_STATUS_LABEL: Record<CustomerStatus, string> = {
  TIEM_NANG: 'Tiềm năng',
  DANG_GIAO_DICH: 'Đang giao dịch',
  NGUNG: 'Ngừng giao dịch',
}

/** Phân khúc khách hàng (Quy chế tổ chức và hoạt động: nhiệm vụ Phòng KD - Marketing) */
export const INDUSTRIES = [
  'Khách sạn',
  'Resort',
  'Tòa nhà văn phòng',
  'Khu đô thị',
  'Biệt thự, nhà ở',
  'Quán cà phê',
  'Nhà hàng',
  'Trường học',
  'Cơ quan nhà nước',
  'Doanh nghiệp sự kiện',
  'Doanh nghiệp khác',
  'Chủ đầu tư, nhà thầu',
]

/** Kênh tiếp nhận (QT-KD-01 bước 1, nhiệm vụ Marketing) */
export const SOURCES = [
  'Điện thoại',
  'Zalo',
  'Zalo OA',
  'Fanpage',
  'TikTok',
  'Google Business',
  'Website',
  'Giới thiệu',
  'Chủ động tiếp cận',
  'Mời thầu',
]

export const OPPORTUNITY_STAGES: OpportunityStage[] = ['TIEP_NHAN', 'KHAO_SAT', 'BAO_GIA', 'DAM_PHAN', 'THANG', 'THUA']

export const STAGE_LABEL: Record<OpportunityStage, string> = {
  TIEP_NHAN: 'Tiếp nhận',
  KHAO_SAT: 'Khảo sát',
  BAO_GIA: 'Báo giá',
  DAM_PHAN: 'Đàm phán',
  THANG: 'Đã ký',
  THUA: 'Không thành',
}

export const ACTIVITY_LABEL: Record<ActivityType, string> = {
  GOI_DIEN: 'Gọi điện',
  ZALO: 'Nhắn Zalo',
  GAP_MAT: 'Gặp trực tiếp',
  EMAIL: 'Email',
  KHAO_SAT: 'Khảo sát',
  GUI_BAO_GIA: 'Gửi báo giá',
  CHAM_SOC_SAU_BAN: 'Chăm sóc sau bán',
  NHAC_NO: 'Nhắc nợ',
  KHIEU_NAI: 'Bảo hành, khiếu nại',
  GHI_CHU: 'Ghi chú',
}

export const QUOTE_STATUS_LABEL: Record<QuoteStatus, string> = {
  NHAP: 'Nháp',
  CHO_DUYET: 'Chờ duyệt',
  DA_DUYET: 'Đã duyệt',
  TU_CHOI: 'Bị trả lại',
  DA_GUI: 'Đã gửi khách',
  THANG: 'Khách đồng ý',
  THUA: 'Không thành',
  HUY: 'Đã hủy',
}

export const CONTRACT_TYPE_LABEL: Record<ContractType, string> = {
  MUA_BAN: 'Mua bán cây xanh - vật tư (mẫu 03.1)',
  CHO_THUE: 'Cho thuê cây cảnh (mẫu 03.2)',
  THI_CONG: 'Thi công cảnh quan - hạ tầng (mẫu 03.3)',
  CHAM_SOC: 'Dịch vụ chăm sóc - duy trì (mẫu 03.4)',
  VSMT: 'Vệ sinh môi trường - thu gom rác (mẫu 03.9)',
  THIET_KE: 'Thiết kế cảnh quan (mẫu 03.10)',
}

export const CONTRACT_TYPE_SHORT: Record<ContractType, string> = {
  MUA_BAN: 'Mua bán',
  CHO_THUE: 'Cho thuê cây',
  THI_CONG: 'Thi công',
  CHAM_SOC: 'Chăm sóc',
  VSMT: 'Vệ sinh môi trường',
  THIET_KE: 'Thiết kế',
}

export const CONTRACT_STATUS_LABEL: Record<ContractStatus, string> = {
  SOAN_THAO: 'Soạn thảo',
  CHO_DUYET: 'Chờ duyệt ký',
  DA_KY: 'Đã ký, đang thực hiện',
  HOAN_THANH: 'Đã nghiệm thu, giao xong',
  THANH_LY: 'Đã thanh lý',
  HUY: 'Đã hủy',
}

export const SIGNER_LABEL: Record<SignerLevel, string> = {
  PGD_KINH_DOANH: 'PGĐ Kinh doanh',
  GIAM_DOC: 'Giám đốc',
  CHU_TICH: 'Chủ tịch HĐTV',
  HDTV: 'HĐTV (nghị quyết)',
}

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  CHUYEN_KHOAN: 'Chuyển khoản',
  TIEN_MAT: 'Tiền mặt',
}

export const PRODUCT_GROUPS: Record<string, string> = {
  CX: 'Cây xanh, cây công trình',
  CC: 'Cây chậu, cây cảnh',
  CB: 'Cỏ, cây bụi',
  CH: 'Chậu',
  VT: 'Vật tư, giá thể',
  DV: 'Dịch vụ',
}

export const VAT_RATES = [0, 5, 8, 10]

export const BROKER_KIND_LABEL: Record<BrokerKind, string> = {
  NOI_BO: 'Người lao động, thành viên Ban Giám đốc',
  BEN_NGOAI: 'Bên môi giới ngoài Công ty',
}

export const PAYOUT_STATUS_LABEL: Record<PayoutStatus, string> = {
  DE_NGHI: 'Đề nghị chi',
  DA_DUYET: 'Đã duyệt, chờ chuyển khoản',
  DA_CHI: 'Đã chuyển khoản',
  HUY: 'Đã hủy',
}

/** Nguồn khách theo Kế hoạch kinh doanh 2027 (sheet Gia dinh) */
export const SOURCE_GROUPS: Record<string, string> = {
  N1: 'Dự án cảnh quan (chủ đầu tư, nhà thầu chính, KCN, khu đô thị, resort)',
  N2: 'Hợp đồng duy trì cảnh quan định kỳ',
  N3: 'Khách lẻ tại vườn và online',
  N4: 'Cây thuê, cây tặng doanh nghiệp (Tết, khai trương, sự kiện)',
}

/** Khu vực theo Kế hoạch kinh doanh 2027 */
export const REGIONS: Record<string, string> = {
  R1: 'Nha Trang và phụ cận',
  R2: 'Bắc Khánh Hòa (Ninh Hòa, Vạn Ninh, KKT Vân Phong)',
  R3: 'Nam Khánh Hòa (Cam Lâm, Cam Ranh, khu vực Ninh Thuận cũ)',
  R4: 'Ngoài tỉnh',
}

/** Mảng theo Kế hoạch kinh doanh 2027, dùng để báo cáo (duyệt giá theo mảng kinh doanh của quy chế) */
export const PLAN_LINES: Record<string, string> = {
  L1: 'Thi công cảnh quan, cây xanh công trình',
  L2: 'Duy tu, chăm sóc cây xanh định kỳ',
  L3: 'Cung cấp cây xanh, hoa, cây cảnh',
  L4: 'Vật tư nông nghiệp: đất trồng, giá thể, phân bón',
  L5: 'Biển hiệu, quảng cáo, in ấn',
  L6: 'Cho thuê cây cảnh, thiết bị sự kiện',
}

/** Kênh của Công ty: khách hàng tự liên hệ qua các kênh này không áp dụng chi phí môi giới (QC-KD-01 Điều 4) */
export const COMPANY_CHANNELS = ['Zalo OA', 'Fanpage', 'TikTok', 'Google Business', 'Website']

/** Nhóm chi phí của Bảng dự toán chi phí BM-KD-14 (bộ biểu mẫu VERDORA v5) */
export const COST_GROUPS: Record<string, string> = {
  A: 'Cây xanh, vật tư',
  B: 'Nhân công',
  C: 'Máy, vận chuyển',
  D: 'Chi phí khác',
}

/** Nhu cầu ghi trên Phiếu khảo sát hiện trạng BM-KD-01 */
export const SURVEY_NEEDS = ['Mua cây', 'Thuê cây', 'Thi công', 'Chăm sóc']

/** Kênh bán lẻ (QC-KD-02 Điều 1.1) */
export const RETAIL_CHANNEL_LABEL: Record<string, string> = {
  TAI_VUON: 'Tại vườn, cửa hàng',
  WEBSITE: 'Website',
  ZALO: 'Zalo',
  FACEBOOK: 'Facebook',
  TIKTOK: 'TikTok',
  SAN_TMDT: 'Sàn thương mại điện tử',
}

export const RETAIL_CLAIM_KIND_LABEL: Record<string, string> = {
  LOI_GIAO: 'Lỗi giao hàng (Điều 5.2)',
  BAO_HANH: 'Bảo hành cây (Điều 6)',
}

export const RETAIL_CLAIM_STATUS_LABEL: Record<string, string> = {
  CHO_KIEM_TRA: 'Chờ kiểm tra',
  CHO_DUYET: 'Chờ Giám đốc duyệt',
  DA_XU_LY: 'Đã xử lý',
  TU_CHOI: 'Không chấp nhận',
}

export const RETAIL_CLAIM_RESULT_LABEL: Record<string, string> = {
  GIAO_BU: 'Giao bù sản phẩm đúng loại, quy cách',
  THAY_CAY: 'Thay cây cùng loại, cùng quy cách',
  HOAN_TIEN: 'Hoàn tiền bằng chuyển khoản',
  KHONG_BAO_HANH: 'Không thuộc trường hợp bảo hành',
}

/** Module dự toán theo định mức (đặc tả GĐ1, Ken duyệt 18/12/2026) */
export const ESTIMATE_STATUS_LABEL: Record<string, string> = { NHAP: 'Nháp', CHO_DUYET: 'Chờ duyệt', DA_DUYET: 'Đã duyệt', THAY_THE: 'Đã thay thế' }
export const ESTIMATE_STATUS_TONE: Record<string, 'gray' | 'amber' | 'green' | 'blue'> = { NHAP: 'gray', CHO_DUYET: 'amber', DA_DUYET: 'green', THAY_THE: 'blue' }
export const PRICE_TABLE_KIND_LABEL: Record<string, string> = { NHAN_CONG: 'Nhân công', CA_MAY: 'Ca máy', VAT_LIEU: 'Vật liệu', BAO_GIA: 'Báo giá nhà cung cấp' }
export const VERIFY_LABEL: Record<string, string> = { A: 'A - đã đọc bản gốc', B: 'B - nguồn thứ cấp', C: 'C - chưa xác minh' }
export const RESOURCE_KIND_LABEL: Record<string, string> = { VL: 'Vật liệu', NC: 'Nhân công', MAY: 'Máy thi công' }
export const COST_RATE_KIND_LABEL: Record<string, string> = {
  CPC_TRUC_TIEP: 'Bảng 3.3 Chi phí chung (% chi phí trực tiếp)',
  CPC_NHAN_CONG: 'Bảng 3.4 Chi phí chung (% chi phí nhân công)',
  KHONG_XD_KL: 'Bảng 3.5 Công việc không xác định được khối lượng',
  TNCT: 'Bảng 3.6 Thu nhập chịu thuế tính trước',
  NHA_TAM: 'Bảng 3.7 Nhà tạm để ở và điều hành thi công',
}
