import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import * as z from 'zod/v4'

/**
 * Phần AI tùy chọn của mục 1C: nhờ Claude đoán các ký hiệu phần mềm chưa nhận ra.
 * Chỉ gửi tên khối, tên lớp, số lượng, nhãn bảng ký hiệu và vài dòng chữ gần ký hiệu; KHÔNG gửi file bản vẽ.
 * Kết quả luôn là "cần xác nhận": người lập phải duyệt từng ký hiệu trước khi đưa vào dự toán.
 */

export const CAD_AI_MODEL = 'claude-opus-5-5'
export const CAD_AI_MAX_SYMBOLS = 80

export type AiSymbolInput = {
  key: string
  block: string
  parent: string | null
  layers: string[]
  count: number
  nearTexts: string[]
  current: string | null
}

export type AiSymbolResult = { key: string; kind: 'CAY' | 'KHONG_PHAI_CAY' | 'CHUA_RO'; name: string | null; reason: string }

const Output = z.object({
  results: z.array(
    z.object({
      key: z.string(),
      kind: z.enum(['CAY', 'KHONG_PHAI_CAY', 'CHUA_RO']),
      name: z.string().nullable(),
      reason: z.string(),
    }),
  ),
})

const SYSTEM = `Bạn hỗ trợ kỹ sư dự toán cây xanh, cảnh quan ở Việt Nam đọc mặt bằng AutoCAD 2D.
Mỗi ký hiệu là một khối (block) đặt nhiều lần trên bản vẽ. Từ tên khối, tên lớp (layer), nhãn bảng ký hiệu của bản vẽ và chữ ghi chú gần ký hiệu, hãy cho biết ký hiệu đó là cây (ghi tên cây tiếng Việt thông dụng) hay không phải cây (mũi tên, kích thước, cao độ, đèn, cột, khung tên, hố ga...).
Quy tắc bắt buộc:
- Chỉ kết luận khi có căn cứ trong dữ liệu được cung cấp. Không đủ căn cứ thì kind = "CHUA_RO", name = null. Không đoán bừa.
- Tên cây ưu tiên khớp đúng với danh sách tên trong bảng giá nếu có.
- reason: một câu tiếng Việt ngắn nêu căn cứ (ví dụ: tên khối "MHyen" là viết tắt Muồng hoàng yến, lớp cũng ghi MHYen).
- Trả về đúng một kết quả cho mỗi key được hỏi, giữ nguyên key.`

export class CadAiError extends Error {}

export async function classifyWithClaude(
  apiKey: string,
  input: { symbols: AiSymbolInput[]; legend: string[]; priceNames: string[] },
): Promise<{ results: AiSymbolResult[]; model: string }> {
  const client = new Anthropic({ apiKey, maxRetries: 2, timeout: 240_000 })
  const payload = {
    bang_ky_hieu_tren_ban_ve: input.legend.slice(0, 60),
    ten_cay_trong_bang_gia: input.priceNames.slice(0, 300),
    ky_hieu_can_phan_loai: input.symbols.slice(0, CAD_AI_MAX_SYMBOLS).map((s) => ({
      key: s.key,
      ten_khoi: s.block,
      khoi_cha: s.parent,
      lop: s.layers.slice(0, 3),
      so_lan_xuat_hien: s.count,
      chu_gan_ky_hieu: s.nearTexts.slice(0, 5).map((t) => t.slice(0, 100)),
      goi_y_hien_tai: s.current,
    })),
  }
  try {
    const msg = await client.beta.messages.parse({
      model: CAD_AI_MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM,
      messages: [{ role: 'user', content: JSON.stringify(payload) }],
      output_config: { format: betaZodOutputFormat(Output) },
    })
    if (msg.stop_reason === 'refusal') throw new CadAiError('Dịch vụ AI từ chối yêu cầu này. Hãy tự xác nhận các ký hiệu.')
    if (!msg.parsed_output) throw new CadAiError('Dịch vụ AI không trả về kết quả hợp lệ. Thử lại sau.')
    const asked = new Set(payload.ky_hieu_can_phan_loai.map((s) => s.key))
    return { results: msg.parsed_output.results.filter((r) => asked.has(r.key)), model: msg.model }
  } catch (e) {
    if (e instanceof CadAiError) throw e
    if (e instanceof Anthropic.AuthenticationError) throw new CadAiError('Khóa API Anthropic không hợp lệ hoặc đã bị thu hồi. Giám đốc kiểm tra lại khóa.')
    if (e instanceof Anthropic.RateLimitError) throw new CadAiError('Dịch vụ AI đang giới hạn số lần gọi. Thử lại sau vài phút.')
    if (e instanceof Anthropic.APIConnectionError) throw new CadAiError('Máy chủ không kết nối được dịch vụ AI (kiểm tra mạng Internet).')
    if (e instanceof Anthropic.APIError) throw new CadAiError(`Dịch vụ AI báo lỗi (${e.status ?? ''}). Thử lại sau.`)
    throw e
  }
}
