import type { ReactNode } from 'react'

/** Tiêu đề một màn hình con của dự toán (số mục theo menu, tên, mô tả ngắn, nút) */
export function ScreenTitle({ no, title, description, actions }: { no: string; title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h2 className="text-lg font-bold text-ink">
          <span className="mr-2 text-brand">{no}.</span>
          {title}
        </h2>
        {description && <div className="mt-0.5 text-sm text-muted">{description}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}
