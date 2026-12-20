import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import type { CadModel } from '@/lib/rules/cad-analysis'
import { parseDwgJson } from './dwg-json'
import { parseDxf } from './dxf'

/**
 * Đọc file bản vẽ 2D trên máy chủ, không cần AutoCAD (Ken chốt 20/12/2026: máy hết ổ C, không cài CAD).
 * - DXF: đọc trực tiếp.
 * - DWG: dùng công cụ miễn phí LibreDWG (dwgread) chuyển sang JSON rồi đọc. Bản Windows đặt ở tools\libredwg\dwgread.exe
 *   trong thư mục phần mềm, hoặc chỉ đường dẫn qua biến môi trường LIBREDWG_DWGREAD.
 */

export class CadReadError extends Error {}

const DWG_TIMEOUT_MS = 180_000

export function findDwgread(): string | null {
  const env = process.env.LIBREDWG_DWGREAD
  if (env) return existsSync(env) ? env : null
  const exe = process.platform === 'win32' ? 'dwgread.exe' : 'dwgread'
  for (const dir of [path.join(process.cwd(), 'tools', 'libredwg'), path.join(process.cwd(), 'tools'), path.join(process.cwd(), 'tools', 'libredwg', 'bin')]) {
    const p = path.join(dir, exe)
    if (existsSync(p)) return p
  }
  // Máy có cài sẵn LibreDWG trong PATH
  const dirs = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean)
  for (const d of dirs) {
    const p = path.join(d, exe)
    if (existsSync(p)) return p
  }
  return null
}

/** Chạy dwgread -O JSON. LibreDWG có thể báo lỗi phụ (mã thoát khác 0) nhưng vẫn xuất đủ dữ liệu: chấp nhận khi tệp JSON có nội dung */
function dwgToJson(exe: string, input: string, output: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, ['-O', 'JSON', '-o', output, input], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true })
    let err = ''
    child.stderr.on('data', (b: Buffer) => {
      err = (err + b.toString('latin1')).slice(-2000)
    })
    const timer = setTimeout(() => {
      child.kill()
      reject(new CadReadError('Đọc file DWG quá 3 phút, đã dừng. Thử lưu bản vẽ thành DXF hoặc tách bớt bản vẽ.'))
    }, DWG_TIMEOUT_MS)
    child.on('error', (e) => {
      clearTimeout(timer)
      reject(new CadReadError(`Không chạy được công cụ đọc DWG: ${e.message}`))
    })
    child.on('close', async (code) => {
      clearTimeout(timer)
      const size = await stat(output).then((s) => s.size).catch(() => 0)
      if (size > 0) resolve()
      else reject(new CadReadError(`Công cụ đọc DWG không xuất được dữ liệu (mã ${code}). ${err.split('\n').filter(Boolean).slice(-2).join(' ')}`.trim()))
    })
  })
}

export async function readCadFile(file: string, ext: 'dwg' | 'dxf', workDir: string): Promise<CadModel> {
  if (ext === 'dxf') {
    const buf = await readFile(file)
    if (buf.subarray(0, 22).toString('latin1') === 'AutoCAD Binary DXF\r\n\x1a\0'.slice(0, 22)) {
      throw new CadReadError('DXF dạng nhị phân chưa hỗ trợ. Lưu lại bản vẽ dạng DXF ASCII (mặc định của AutoCAD).')
    }
    return parseDxf(buf.toString('latin1'))
  }
  const exe = findDwgread()
  if (!exe) {
    throw new CadReadError('Máy chủ chưa có công cụ đọc DWG (LibreDWG). Chép thư mục libredwg vào tools\\libredwg trong thư mục phần mềm, hoặc lưu bản vẽ thành DXF rồi tải lên.')
  }
  const out = path.join(workDir, 'drawing.json')
  await dwgToJson(exe, file, out)
  const model = await parseDwgJson(out)
  return { ...model, format: 'DWG' }
}
