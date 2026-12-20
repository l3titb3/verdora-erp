'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { buttonClass } from './ui'

/** Tải bản vẽ DWG/DXF lên mục 1C. Gửi qua Route Handler (file có thể tới 100 MB, lớn hơn giới hạn Server Action) */
export function CadUpload({ estimateId }: { estimateId: string }) {
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)

  async function upload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const file = input.current?.files?.[0]
    if (!file) {
      setError('Chọn file bản vẽ .dwg hoặc .dxf')
      return
    }
    setBusy(true)
    setError(null)
    setOk(null)
    try {
      const fd = new FormData()
      fd.append('file', file)
      const res = await fetch(`/du-toan/${estimateId}/doc-ban-ve/tai-len`, { method: 'POST', body: fd })
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; id?: string; symbols?: number; areas?: number; error?: string }
      if (!res.ok || !body.ok) {
        setError(body.error ?? 'Không đọc được bản vẽ')
        return
      }
      setOk(`Đã đọc ${file.name}: ${body.areas} khu vực, ${body.symbols} loại ký hiệu.`)
      if (input.current) input.current.value = ''
      router.push(`/du-toan/${estimateId}/doc-ban-ve?bv=${body.id}`)
      router.refresh()
    } catch {
      setError('Mất kết nối tới máy chủ khi tải file')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={upload} className="flex flex-wrap items-center gap-3">
      <label className="text-sm text-ink">
        <span className="sr-only">File bản vẽ</span>
        <input ref={input} type="file" name="file" accept=".dwg,.dxf" className="text-sm file:mr-3 file:rounded-lg file:border file:border-line file:bg-white file:px-3 file:py-1.5 file:text-sm" />
      </label>
      <button type="submit" disabled={busy} className={buttonClass('primary', 'md')}>
        {busy ? 'Đang đọc bản vẽ...' : 'Tải lên và đọc'}
      </button>
      {error && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {error}
        </p>
      )}
      {ok && <p className="text-sm font-medium text-emerald-700">{ok}</p>}
    </form>
  )
}
