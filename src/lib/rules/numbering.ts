import type { ContractType } from '@prisma/client'

const pad = (n: number, width: number) => String(n).padStart(width, '0')

/** BM-KD-02: Số ...../20...../BG-VDR */
export function formatQuoteNumber(seq: number, year: number): string {
  return `${pad(seq, 3)}/${year}/BG-VDR`
}

/** Ký hiệu hợp đồng theo bộ mẫu 03.1 - 03.4, 03.9, 03.10 và Quy chế văn thư 06.1 */
export const CONTRACT_CODES: Record<ContractType, string> = {
  MUA_BAN: 'HĐMB',
  CHO_THUE: 'HĐCT',
  THI_CONG: 'HĐTC',
  CHAM_SOC: 'HĐDV',
  VSMT: 'HĐMT',
  THIET_KE: 'HĐTK',
}

/**
 * Số ...../20...../HĐMB/VDR-[viết tắt đối tác] (Quy chế văn thư 06.1, ví dụ 08/2026/HĐTC/VDR-ANR).
 * Khách hàng chưa có tên viết tắt thì dùng mã khách hàng.
 */
export function formatContractNumber(type: ContractType, seq: number, year: number, partner: string): string {
  const tag = partner.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toUpperCase().replace(/[^A-Z0-9]/g, '')
  return `${pad(seq, 3)}/${year}/${CONTRACT_CODES[type]}/VDR-${tag}`
}

/** Đề nghị thanh toán BM-KD-08: Số ...../20...../ĐNTT-VDR */
export const PAYMENT_REQUEST_SUFFIX = 'ĐNTT-VDR'

/** Quy chế phân bổ lợi nhuận Điều 4: mã công trình CT-YYYY-xxx */
export function formatProjectCode(seq: number, year: number): string {
  return `CT-${year}-${pad(seq, 3)}`
}

export function formatCustomerCode(seq: number): string {
  return `KH-${pad(seq, 4)}`
}

export function formatOpportunityCode(seq: number, year: number): string {
  return `CO-${year}-${pad(seq, 3)}`
}

export const COUNTER_KEYS = {
  customer: () => 'KH',
  opportunity: (year: number) => `CO-${year}`,
  quote: (year: number) => `BG-${year}`,
  contract: (type: ContractType, year: number) => `${CONTRACT_CODES[type]}-${year}`,
  project: (year: number) => `CT-${year}`,
}
