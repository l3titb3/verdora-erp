import { readFile } from 'node:fs/promises'
import path from 'node:path'
import type { DocCompany } from '@/components/doc-header'
import { pngSize, type DocxLetterhead } from './docx'

let logoCache: Buffer | null | undefined

/** Đầu trang Word theo tiêu đề thư công ty (cùng nội dung khối Letterhead của bản in); logo cao 19 mm */
export async function companyLetterhead(company: DocCompany): Promise<DocxLetterhead> {
  if (logoCache === undefined) {
    try {
      logoCache = await readFile(path.join(process.cwd(), 'public', 'logo-verdora.png'))
    } catch {
      logoCache = null
    }
  }
  const size = logoCache ? pngSize(logoCache) : null
  return {
    companyName: company.name,
    lines: [
      ...(company.englishName ? [company.englishName] : []),
      `MST: ${company.taxCode} | ĐT: ${company.phone} | Email: ${company.email}`,
      `Địa chỉ: ${company.address}`,
    ],
    slogan: company.slogan,
    logo: logoCache && size ? { data: logoCache, ...size, heightMm: 19 } : undefined,
  }
}

export function docxResponse(file: Buffer, name: string): Response {
  return new Response(new Uint8Array(file), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'Content-Disposition': `attachment; filename="${name.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      'Cache-Control': 'no-store',
    },
  })
}
