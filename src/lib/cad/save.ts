import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { audit } from '@/lib/audit'
import { analyzeCad, type CadAnalysis, type CadModel } from '@/lib/rules/cad-analysis'

/** Tên cây trong các bảng báo giá đã duyệt: bổ sung vào từ điển nhận tên cây (tên khối, ghi chú gần ký hiệu) */
export async function priceTablePlantNames(): Promise<string[]> {
  const items = await prisma.priceItem.findMany({
    where: { priceTable: { kind: 'BAO_GIA', status: 'DA_DUYET' } },
    select: { resource: { select: { name: true } } },
  })
  return [...new Set(items.map((i) => i.resource.name))]
}

/** Phân tích bản vẽ và lưu kết quả; ký hiệu sắp xếp theo số lượng giảm dần */
export async function saveCadAnalysis(input: {
  estimateId: string
  userId: string
  fileName: string
  fileSize: number
  sha256: string
  model: CadModel
}): Promise<{ id: string; analysis: CadAnalysis }> {
  const analysis = analyzeCad(input.model, { extraNames: await priceTablePlantNames() })
  const json = (v: unknown) => v as Prisma.InputJsonValue
  const drawing = await prisma.$transaction(async (tx) => {
    const d = await tx.cadDrawing.create({
      data: {
        estimateId: input.estimateId,
        fileName: input.fileName,
        fileSize: input.fileSize,
        sha256: input.sha256,
        format: input.model.format,
        version: input.model.version ?? null,
        areas: json(analysis.areas),
        preview: json(analysis.preview),
        stats: json(analysis.stats),
        createdById: input.userId,
      },
    })
    await tx.cadSymbol.createMany({
      data: analysis.symbols.map((s, i) => ({
        drawingId: d.id,
        key: s.key,
        block: s.block,
        parent: s.parent,
        layers: json(s.layers),
        areaCounts: json(s.areaCounts),
        legendCount: s.legendCount,
        source: s.source,
        confidence: s.confidence,
        suggestedName: s.suggestedName,
        note: s.note,
        evidence: json(s.evidence),
        // Gợi ý chắc chắn: đặt sẵn quyết định để người lập chỉ cần soát lại; còn lại để trống chờ xác nhận
        decision: s.confidence === 'CHAC' ? 'CAY' : s.confidence === 'KHONG_PHAI_CAY' ? 'KHONG_PHAI_CAY' : null,
        plantName: s.confidence === 'CHAC' ? s.suggestedName : null,
        sortOrder: i,
      })),
    })
    await audit(tx, { userId: input.userId, action: 'DOC_BAN_VE', entity: 'Estimate', entityId: input.estimateId, detail: `${input.fileName} (${analysis.symbols.length} ký hiệu, ${analysis.areas.length} khu vực)` })
    return d
  })
  return { id: drawing.id, analysis }
}
