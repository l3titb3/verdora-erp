import { chmod, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

/**
 * Khóa API Anthropic cho phần AI tùy chọn của mục 1C (Ken chọn 20/12/2026: "Cả hai, AI là tùy chọn").
 * Lưu trong tệp riêng trên máy chủ (thư mục data, không nằm trong cơ sở dữ liệu nên không đi theo bản sao lưu),
 * không bao giờ gửi về trình duyệt; giao diện chỉ hiện 4 ký tự cuối. Biến môi trường ANTHROPIC_API_KEY (nếu có) được ưu tiên.
 */

const dataDir = () => process.env.VERDORA_DATA_DIR || path.join(process.cwd(), 'data')
const keyFile = () => path.join(dataDir(), 'anthropic-api-key.txt')

export async function getAnthropicKey(): Promise<{ key: string; from: 'ENV' | 'FILE' } | null> {
  const env = process.env.ANTHROPIC_API_KEY?.trim()
  if (env) return { key: env, from: 'ENV' }
  const saved = await readFile(keyFile(), 'utf8').then((s) => s.trim()).catch(() => '')
  return saved ? { key: saved, from: 'FILE' } : null
}

export async function anthropicKeyStatus(): Promise<{ set: boolean; last4: string | null; from: 'ENV' | 'FILE' | null }> {
  const k = await getAnthropicKey()
  return k ? { set: true, last4: k.key.slice(-4), from: k.from } : { set: false, last4: null, from: null }
}

export async function saveAnthropicKey(key: string | null): Promise<void> {
  if (!key) {
    await rm(keyFile(), { force: true })
    return
  }
  await mkdir(dataDir(), { recursive: true })
  await writeFile(keyFile(), key.trim() + '\n', { encoding: 'utf8', mode: 0o600 })
  await chmod(keyFile(), 0o600).catch(() => undefined)
}
