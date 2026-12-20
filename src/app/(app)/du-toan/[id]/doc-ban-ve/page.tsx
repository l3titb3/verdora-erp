import Link from 'next/link'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { can } from '@/lib/permissions'
import { estimateView } from '@/lib/queries/estimate-view'
import { Badge, Card, Notice, Table, Td, Th, type Tone } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { Field, Input, Select } from '@/components/form'
import { ScreenTitle } from '@/components/estimate-screen'
import { CadUpload } from '@/components/cad-upload'
import { formatVnd } from '@/lib/rules/money'
import { formatDate } from '@/lib/rules/dates'
import { displayBlock, selectedCount, type AreaKind, type CadArea, type CadPreview, type SymbolConfidence, type SymbolSource } from '@/lib/rules/cad-analysis'
import { CAD_DECISIONS, CAD_DECISION_LABEL } from '@/lib/rules/cad-push'
import { findDwgread } from '@/lib/cad/read'
import { anthropicKeyStatus } from '@/lib/cad/ai-key'
import { CAD_AI_MODEL } from '@/lib/cad/ai-classify'
import { classifyCadWithAi, deleteCadDrawing, pushCadToEstimate, saveCadAiKey, saveCadAreas, saveCadSymbols, suggestCadPrices } from './actions'

export const metadata = { title: 'Đọc bản vẽ CAD' }

const AREA_KIND: Record<AreaKind, { label: string; tone: Tone }> = {
  BAN_VE: { label: 'Mặt bằng', tone: 'green' },
  CHI_TIET: { label: 'Hình chi tiết', tone: 'amber' },
  NHO: { label: 'Cụm nhỏ', tone: 'gray' },
  BANG_KY_HIEU: { label: 'Bảng ký hiệu', tone: 'indigo' },
  GOC_TOA_DO: { label: 'Gần gốc tọa độ', tone: 'red' },
}

const CONFIDENCE: Record<SymbolConfidence, { label: string; tone: Tone }> = {
  CHAC: { label: 'Chắc chắn', tone: 'green' },
  CAN_XAC_NHAN: { label: 'Cần xác nhận', tone: 'amber' },
  CHUA_NHAN_RA: { label: 'Chưa nhận ra', tone: 'red' },
  KHONG_PHAI_CAY: { label: 'Không phải cây', tone: 'gray' },
}

const SOURCE: Record<SymbolSource, string> = {
  BANG_KY_HIEU: 'Bảng ký hiệu',
  TEN_KY_HIEU: 'Tên khối',
  TEN_LOP: 'Tên lớp',
  GHI_CHU_GAN: 'Ghi chú gần',
  AI: 'AI',
}

const PALETTE = ['#047857', '#b45309', '#1d4ed8', '#be123c', '#7c3aed', '#0e7490', '#a16207', '#4d7c0f', '#c2410c', '#475569']

/** Hình xem trước một khu vực: mỗi chấm là một ký hiệu, màu theo 10 ký hiệu nhiều nhất */
function AreaPreview({ data }: { data: CadPreview['areas'][string] | undefined }) {
  if (!data || !data.points.length) return <div className="h-24 w-32 rounded border border-line bg-zinc-50" />
  const [x0, y0, x1, y1] = data.bbox
  const w = Math.max(x1 - x0, 1e-6)
  const h = Math.max(y1 - y0, 1e-6)
  const scale = Math.min(120 / w, 88 / h)
  return (
    <svg viewBox="0 0 128 96" className="h-24 w-32 rounded border border-line bg-white" aria-hidden="true">
      {data.points.map(([x, y, c], i) => (
        <circle key={i} cx={4 + (x - x0) * scale} cy={92 - (y - y0) * scale} r={1.3} fill={c >= 0 ? PALETTE[c % PALETTE.length] : '#a1a1aa'} />
      ))}
    </svg>
  )
}

const json = <T,>(v: Prisma.JsonValue) => v as unknown as T

/** 1C. Đọc bản vẽ CAD 2D: tải DWG/DXF, phần mềm tự tách từng bản vẽ, tự nhận bảng ký hiệu và phân loại; người lập xác nhận rồi đưa vào dự toán */
export default async function CadPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ bv?: string }> }) {
  const { id } = await params
  const sp = await searchParams
  const { e, canEdit, user } = await estimateView(id)
  const drawings = await prisma.cadDrawing.findMany({ where: { estimateId: id }, orderBy: { createdAt: 'desc' }, select: { id: true, fileName: true, createdAt: true, format: true } })
  const currentId = drawings.find((d) => d.id === sp.bv)?.id ?? drawings[0]?.id
  const [drawing, priceItems, keyStatus] = await Promise.all([
    currentId
      ? prisma.cadDrawing.findUnique({
          where: { id: currentId },
          include: { createdBy: { select: { name: true } }, symbols: { orderBy: { sortOrder: 'asc' }, include: { pushedLine: { select: { id: true } } } } },
        })
      : null,
    canEdit
      ? prisma.priceItem.findMany({
          where: { priceTable: { kind: 'BAO_GIA', status: 'DA_DUYET' } },
          orderBy: [{ resource: { name: 'asc' } }],
          select: { id: true, price: true, resource: { select: { name: true, unit: true } }, priceTable: { select: { supplier: true, isTest: true } } },
        })
      : [],
    anthropicKeyStatus(),
  ])
  const hasDwgTool = !!findDwgread()
  const priceOptions = priceItems.map((q) => ({
    value: q.id,
    label: `${q.resource.name} (${q.resource.unit}) · ${formatVnd(q.price)} đ${q.priceTable.supplier ? ` · ${q.priceTable.supplier}` : ''}${q.priceTable.isTest ? ' · THỬ NGHIỆM' : ''}`,
  }))
  const decisionOptions = CAD_DECISIONS.map((d) => ({ value: d, label: CAD_DECISION_LABEL[d] }))
  const itemOptions = e.items.map((i) => ({ value: i.id, label: i.name }))

  const areas = drawing ? json<CadArea[]>(drawing.areas) : []
  const preview = drawing ? json<CadPreview>(drawing.preview) : { areas: {}, symbols: [] }
  const stats = drawing ? json<{ inserts: number; texts: number; ignored?: { block: string; count: number }[] }>(drawing.stats) : null
  const selected = new Set(areas.filter((a) => a.selected).map((a) => a.key))
  const rows = (drawing?.symbols ?? []).map((s) => ({ ...s, qty: selectedCount(json<Record<string, number>>(s.areaCounts), selected), layers: json<string[]>(s.layers) }))
  const shown = rows.filter((r) => r.qty > 0)
  const hidden = rows.filter((r) => r.qty === 0)
  const undecided = shown.filter((r) => !r.decision).length
  const plants = shown.filter((r) => r.decision === 'CAY')
  const mainAreas = areas.filter((a) => a.kind !== 'NHO')
  const smallAreas = areas.filter((a) => a.kind === 'NHO')
  const legendKeys = new Set(preview.symbols)
  const colorOf = (key: string) => {
    const i = preview.symbols.indexOf(key)
    return i >= 0 ? PALETTE[i % PALETTE.length] : null
  }

  const areaRow = (a: CadArea) => (
    <label key={a.key} className={`flex items-start gap-3 rounded-xl border p-2 ${a.selected ? 'border-brand bg-emerald-50' : 'border-line bg-white'}`}>
      <input type="checkbox" name="area" value={a.key} defaultChecked={a.selected} disabled={!canEdit} className="mt-1 size-4 accent-brand" />
      <AreaPreview data={preview.areas[a.key]} />
      <span className="min-w-0 text-sm">
        <span className="block font-semibold text-ink">{a.title}</span>
        <span className="mt-1 flex flex-wrap items-center gap-1">
          <Badge tone={AREA_KIND[a.kind].tone}>{AREA_KIND[a.kind].label}</Badge>
          <span className="text-xs text-muted">{a.count.toLocaleString('vi-VN')} ký hiệu</span>
        </span>
      </span>
    </label>
  )

  return (
    <>
      <ScreenTitle
        no="1C"
        title="Đọc bản vẽ CAD"
        description="Tải mặt bằng cây xanh 2D (DWG hoặc DXF). Phần mềm tự tách từng bản vẽ trong file, tự đọc bảng ký hiệu và tự phân loại ký hiệu; ký hiệu không chắc được đánh dấu để người lập xác nhận trước khi đưa vào dự toán."
      />

      {canEdit ? (
        <Card title="Tải bản vẽ">
          <CadUpload estimateId={id} />
          <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-muted">
            <li>Chỉ đọc bản vẽ 2D (mặt bằng). Bản vẽ 3D, ảnh quét, PDF không đếm được.</li>
            <li>File gốc không lưu trên máy chủ: đọc xong xóa ngay, chỉ giữ kết quả đếm và mã kiểm tra SHA-256.</li>
            <li>Số lượng là số lần đặt ký hiệu (khối) trên bản vẽ. Cây vẽ bằng nét rời, hatch, hoặc ghi số lượng bằng chữ thì phần mềm không đếm được.</li>
          </ul>
          {!hasDwgTool && (
            <div className="mt-3">
              <Notice tone="amber">
                Máy chủ chưa có công cụ đọc DWG (LibreDWG, miễn phí). Trong lúc chờ cài, lưu bản vẽ thành DXF (AutoCAD: Save As, chọn DXF) rồi tải lên.
              </Notice>
            </div>
          )}
        </Card>
      ) : (
        <Notice tone="indigo">Chỉ người lập dự toán nháp mới tải được bản vẽ. Dự toán đã duyệt thì tạo phiên bản mới để sửa.</Notice>
      )}

      {drawings.length > 1 && (
        <div className="flex flex-wrap gap-2" aria-label="Các bản vẽ đã đọc">
          {drawings.map((d) => (
            <Link
              key={d.id}
              href={`/du-toan/${id}/doc-ban-ve?bv=${d.id}`}
              aria-current={d.id === currentId ? 'page' : undefined}
              className={`rounded-full border px-3 py-1 text-sm ${d.id === currentId ? 'border-brand bg-brand text-white' : 'border-line bg-white hover:border-brand'}`}
            >
              {d.fileName}
            </Link>
          ))}
        </div>
      )}

      {!drawing && <Notice tone="indigo">Chưa có bản vẽ nào được đọc cho dự toán này.</Notice>}

      {drawing && (
        <>
          <Card
            title={`Bản vẽ: ${drawing.fileName}`}
            badge={<Badge tone="gray">{drawing.format}{drawing.version ? ` ${drawing.version}` : ''}</Badge>}
            actions={
              canEdit ? (
                <ActionForm action={deleteCadDrawing.bind(null, drawing.id)} submitLabel="Xóa kết quả đọc" variant="ghost" size="sm" inline confirm={`Xóa kết quả đọc ${drawing.fileName}? Dòng đã đưa vào dự toán vẫn giữ nguyên.`} />
              ) : undefined
            }
          >
            <p className="text-sm text-muted">
              Đọc lúc {drawing.createdAt.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} bởi {drawing.createdBy.name}. {stats?.inserts.toLocaleString('vi-VN')} lần đặt ký hiệu, {stats?.texts.toLocaleString('vi-VN')} dòng chữ, {mainAreas.length} khu vực chính
              {smallAreas.length ? `, ${smallAreas.length} cụm nhỏ` : ''}.
              {drawing.aiAt ? ` AI (${drawing.aiModel}) đã gợi ý lúc ${formatDate(drawing.aiAt)}.` : ''}
            </p>
          </Card>

          <Card title="Bước 1. Chọn khu vực (bản vẽ) cần đếm">
            <p className="mb-3 text-sm text-muted">
              Một file thường chứa nhiều bản vẽ: mặt bằng chính, hình chi tiết phóng to, bảng ký hiệu. Phần mềm chỉ chọn sẵn mặt bằng lớn nhất. Hình chi tiết thường vẽ lại một đoạn của mặt bằng, chọn cả hai sẽ đếm trùng.
            </p>
            <ActionForm action={saveCadAreas.bind(null, drawing.id)} submitLabel="Lưu khu vực đếm" size="sm" className="space-y-3">
              <div className="grid gap-2 lg:grid-cols-2">{mainAreas.map(areaRow)}</div>
              {smallAreas.length > 0 && (
                <details className="rounded-xl border border-line p-2">
                  <summary className="cursor-pointer text-sm font-medium text-ink">
                    {smallAreas.length} cụm nhỏ (tổng {smallAreas.reduce((s, a) => s + a.count, 0).toLocaleString('vi-VN')} ký hiệu): thường là mặt cắt, hình chi tiết; mở ra nếu cần chọn
                  </summary>
                  <div className="mt-2 grid gap-2 lg:grid-cols-2">{smallAreas.map(areaRow)}</div>
                </details>
              )}
            </ActionForm>
          </Card>

          <Card
            title="Bước 2. Xác nhận ký hiệu"
            badge={undecided ? <Badge tone="amber">{undecided} ký hiệu chưa xác nhận</Badge> : <Badge tone="green">Đã xác nhận hết</Badge>}
            actions={
              canEdit ? (
                <div className="flex flex-wrap gap-2">
                  <ActionForm action={suggestCadPrices.bind(null, drawing.id)} submitLabel="Gợi ý giá theo tên cây" variant="secondary" size="sm" inline />
                  {keyStatus.set && <ActionForm action={classifyCadWithAi.bind(null, drawing.id)} submitLabel="Nhờ AI phân loại ký hiệu còn thiếu" pendingLabel="AI đang phân loại..." variant="secondary" size="sm" inline />}
                </div>
              ) : undefined
            }
          >
            <p className="mb-3 text-sm text-muted">
              Số lượng tính trong các khu vực đã chọn ở bước 1. Gợi ý &quot;Chắc chắn&quot; đã được chọn sẵn là cây; các dòng khác phải chọn loại trước khi đưa vào dự toán. Số trong ngoặc là ký hiệu mẫu ở bảng ký hiệu (không tính).
            </p>
            {shown.length === 0 ? (
              <Notice tone="amber">Không có ký hiệu nào trong khu vực đã chọn.</Notice>
            ) : (
              <ActionForm action={saveCadSymbols.bind(null, drawing.id)} submitLabel="Lưu xác nhận" size="sm" className="space-y-3">
                <Table>
                  <thead>
                    <tr>
                      <Th>Ký hiệu</Th>
                      <Th className="text-right">Số lượng</Th>
                      <Th>Phần mềm gợi ý</Th>
                      <Th>Xác nhận</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((s) => {
                      const conf = CONFIDENCE[s.confidence as SymbolConfidence] ?? CONFIDENCE.CHUA_NHAN_RA
                      const color = legendKeys.has(s.key) ? colorOf(s.key) : null
                      const locked = !canEdit || !!s.pushedLine
                      return (
                        <tr key={s.id} className="align-top">
                          <Td>
                            <div className="flex items-center gap-2 font-medium text-ink">
                              {color && <span className="inline-block size-2.5 rounded-full" style={{ background: color }} aria-hidden="true" />}
                              {s.parent ? `${s.parent} > ${displayBlock(s.block)}` : displayBlock(s.block)}
                            </div>
                            <div className="text-xs text-muted">Lớp: {s.layers.slice(0, 2).join(', ') || '—'}</div>
                          </Td>
                          <Td className="text-right tabular-nums">
                            <span className="font-semibold">{s.qty.toLocaleString('vi-VN')}</span>
                            {s.legendCount > 0 && <span className="text-xs text-muted"> ({s.legendCount})</span>}
                          </Td>
                          <Td className="max-w-md">
                            <div className="flex flex-wrap items-center gap-1">
                              <Badge tone={conf.tone}>{conf.label}</Badge>
                              {s.source && <span className="text-xs text-muted">{SOURCE[s.source as SymbolSource] ?? s.source}</span>}
                            </div>
                            {s.suggestedName && <div className="mt-1 font-medium text-ink">{s.suggestedName}</div>}
                            {s.note && <div className="mt-0.5 text-xs text-muted">{s.note}</div>}
                          </Td>
                          <Td className="min-w-72">
                            {s.pushedLine ? (
                              <div className="text-sm">
                                <Badge tone="green">Đã đưa vào dự toán</Badge>
                                <div className="mt-1 text-ink">{s.plantName}</div>
                              </div>
                            ) : (
                              <div className="grid gap-1.5">
                                <Select name={`decision_${s.id}`} defaultValue={s.decision ?? ''} options={decisionOptions} placeholder="Chưa xác nhận" disabled={locked} aria-label="Loại ký hiệu" />
                                <Input
                                  name={`name_${s.id}`}
                                  defaultValue={s.plantName ?? s.suggestedName ?? ''}
                                  placeholder="Tên cây"
                                  disabled={locked}
                                  aria-label="Tên cây"
                                  list={candidatesOf(s.evidence).length ? `cand_${s.id}` : undefined}
                                />
                                {candidatesOf(s.evidence).length > 0 && (
                                  <datalist id={`cand_${s.id}`}>
                                    {candidatesOf(s.evidence).map((c) => (
                                      <option key={c} value={c} />
                                    ))}
                                  </datalist>
                                )}
                                <Select name={`price_${s.id}`} defaultValue={s.priceItemId ?? ''} options={priceOptions} placeholder="Chọn hạng mục báo giá" disabled={locked} aria-label="Hạng mục báo giá" />
                              </div>
                            )}
                          </Td>
                        </tr>
                      )
                    })}
                  </tbody>
                </Table>
                {priceOptions.length === 0 && canEdit && (
                  <Notice tone="amber">
                    Chưa có bảng báo giá nào được duyệt. Nhập giá cây tại <Link className="underline" href="/du-toan/danh-muc">Định mức, bảng giá</Link> để chọn giá.
                  </Notice>
                )}
              </ActionForm>
            )}
            {hidden.length > 0 && (
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer text-muted">{hidden.length} ký hiệu chỉ có ở khu vực chưa chọn</summary>
                <p className="mt-2 text-xs text-muted">{hidden.map((s) => (s.parent ? `${s.parent} > ${displayBlock(s.block)}` : displayBlock(s.block))).join('; ')}</p>
              </details>
            )}
            {stats?.ignored && stats.ignored.length > 0 && (
              <details className="mt-2 text-sm">
                <summary className="cursor-pointer text-muted">Ký hiệu kỹ thuật đã loại, không đếm ({stats.ignored.reduce((s, x) => s + x.count, 0).toLocaleString('vi-VN')} lần đặt)</summary>
                <p className="mt-2 text-xs text-muted">{stats.ignored.map((x) => `${x.block} (${x.count})`).join('; ')}</p>
              </details>
            )}
          </Card>

          {canEdit && (
            <Card title="Bước 3. Đưa vào dự toán">
              <p className="mb-3 text-sm text-muted">
                Tạo dòng báo giá cho {plants.filter((p) => !p.pushedLine).length} ký hiệu đã xác nhận là cây (ký hiệu cùng hạng mục báo giá được cộng thành một dòng). Diễn giải khối lượng ghi rõ file, khu vực và từng ký hiệu. Sửa hoặc xóa dòng ở <Link className="underline" href={`/du-toan/${id}/hang-muc`}>Dự toán hạng mục</Link>.
              </p>
              <ActionForm action={pushCadToEstimate.bind(null, drawing.id)} submitLabel="Đưa vào dự toán" className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Hạng mục">
                    <Select name="itemId" options={itemOptions} placeholder={itemOptions.length ? 'Chọn hạng mục' : 'Dự toán chưa chia hạng mục'} defaultValue={itemOptions[0]?.value ?? ''} />
                  </Field>
                  <Field label="Nhóm công việc (tùy chọn)">
                    <Input name="section" placeholder="Ví dụ: Cung cấp, trồng cây" />
                  </Field>
                </div>
              </ActionForm>
            </Card>
          )}
        </>
      )}

      <Card title="AI hỗ trợ phân loại (tùy chọn)">
        <p className="text-sm text-muted">
          Phần mềm tự đọc bảng ký hiệu, tên khối, tên lớp và ghi chú miễn phí, không cần Internet. Khi có khóa API Anthropic, nút &quot;Nhờ AI phân loại ký hiệu còn thiếu&quot; gửi tên khối, tên lớp, số lượng và vài dòng chữ gần ký hiệu (không gửi file bản vẽ) cho Claude ({CAD_AI_MODEL}) gợi ý. Kết quả AI luôn ở trạng thái &quot;Cần xác nhận&quot;. Phí gọi AI tính theo tài khoản Anthropic của công ty.
        </p>
        <p className="mt-2 text-sm">
          Trạng thái: {keyStatus.set ? <Badge tone="green">Đã có khóa ...{keyStatus.last4}{keyStatus.from === 'ENV' ? ' (biến môi trường)' : ''}</Badge> : <Badge tone="gray">Chưa có khóa</Badge>}
        </p>
        {can.approveEstimate(user) && (
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <ActionForm action={saveCadAiKey} submitLabel="Lưu khóa" size="sm" inline>
              <Field label="Khóa API Anthropic (Giám đốc nhập)">
                <Input name="apiKey" type="password" autoComplete="off" placeholder="sk-ant-..." className="w-80" />
              </Field>
            </ActionForm>
            {keyStatus.set && keyStatus.from === 'FILE' && (
              <ActionForm action={saveCadAiKey} submitLabel="Xóa khóa" variant="ghost" size="sm" inline confirm="Xóa khóa API? Nút AI sẽ ẩn cho đến khi nhập khóa mới.">
                <input type="hidden" name="clear" value="1" />
              </ActionForm>
            )}
          </div>
        )}
      </Card>
    </>
  )
}

/** Các tên cây gợi ý cho một ký hiệu (khi tên khối có nhiều cách hiểu hoặc là viết tắt) */
function candidatesOf(evidence: unknown): string[] {
  const c = (evidence as { candidates?: unknown } | null)?.candidates
  return Array.isArray(c) ? c.filter((x): x is string => typeof x === 'string') : []
}
