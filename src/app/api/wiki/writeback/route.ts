import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { recordAudit } from '@/lib/audit'
import { createNoteFromContent } from '@/lib/note-service'
import { guard } from '@/lib/rate-limit'

function normalize(s: string): string {
  return s.replace(/\s+/g, ' ').trim()
}

function answerTitle(question: string): string {
  const clean = question.replace(/\s+/g, ' ').trim().replace(/[?#*<>:"/\\|]/g, '').slice(0, 90)
  return `Q: ${clean || 'Vault answer'}`
}

async function findOrCreateAnswersFolder() {
  const existing = await db.folder.findFirst({ where: { name: 'Wiki Answers', parentId: null } })
  if (existing) return existing
  return db.folder.create({ data: { name: 'Wiki Answers', order: Date.now() } })
}

export async function POST(req: NextRequest) {
  const limited = guard(req, 'writeback', 20, 60_000); if (limited) return limited
  const body = await req.json().catch(() => ({}))
  const answerId = String(body.answerId || '').trim()
  if (!answerId) return NextResponse.json({ ok: false, error: 'answerId required' }, { status: 400 })

  const saved = await db.wikiAnswer.findUnique({
    where: { id: answerId },
    include: { citations: { orderBy: [{ index: 'asc' }, { chunkIndex: 'asc' }] } },
  })
  if (!saved) return NextResponse.json({ ok: false, error: 'answer not found' }, { status: 404 })

  if (saved.writtenNoteId) {
    const existing = await db.note.findUnique({ where: { id: saved.writtenNoteId } })
    if (existing) {
      return NextResponse.json({
        ok: true,
        created: false,
        noteId: existing.id,
        title: existing.title,
        answerId,
        citations: saved.citations.length,
      })
    }
  }

  if (saved.citations.length === 0) {
    return NextResponse.json(
      { ok: false, code: 'no-citations', error: 'answer has no persisted citations' },
      { status: 409 }
    )
  }

  const sourceIds = Array.from(new Set(saved.citations.map((c) => c.sourceId)))
  const sourceNotes = await db.note.findMany({
    where: { id: { in: sourceIds } },
    select: { id: true, title: true, content: true },
  })
  const byId = new Map(sourceNotes.map((n) => [n.id, n]))
  const missing = sourceIds.filter((id) => !byId.has(id))
  if (missing.length > 0) {
    return NextResponse.json(
      { ok: false, code: 'citation-source-missing', error: 'cited source note no longer exists', missing },
      { status: 409 }
    )
  }

  const stale: string[] = []
  for (const c of saved.citations) {
    const note = byId.get(c.sourceId)!
    if (
      c.offsetStart < 0 ||
      c.offsetEnd > note.content.length ||
      c.offsetEnd <= c.offsetStart ||
      normalize(note.content.slice(c.offsetStart, c.offsetEnd)) !== normalize(c.quote)
    ) {
      stale.push(c.id)
    }
  }
  if (stale.length > 0) {
    return NextResponse.json(
      {
        ok: false,
        code: 'citation-stale',
        error: 'cited source changed after the answer was generated; re-ask before writing back',
        stale,
      },
      { status: 409 }
    )
  }

  const title = answerTitle(saved.question)
  const seen = new Set<string>()
  const references: string[] = []
  for (const c of saved.citations) {
    const key = `${c.sourceId}:${c.offsetStart}:${c.offsetEnd}`
    if (seen.has(key)) continue
    seen.add(key)
    const source = byId.get(c.sourceId)!
    references.push(
      `- [${c.index}] [[${source.title}]] — characters ${c.offsetStart}–${c.offsetEnd}: “${normalize(c.quote).slice(0, 180)}${normalize(c.quote).length > 180 ? '…' : ''}”`
    )
  }
  const content = [
    `# ${title}`,
    '',
    `> **Question:** ${saved.question}`,
    '',
    saved.answer.trim(),
    '',
    '## References',
    '',
    ...references,
    '',
  ].join('\n')

  const folder = await findOrCreateAnswersFolder()
  const note = await createNoteFromContent({
    title,
    content,
    folderId: folder.id,
    origin: 'wiki-answer',
    actor: 'wiki',
    auditAction: 'wiki.writeback',
    auditDetails: { answerId, citations: saved.citations.length },
  })
  await db.wikiAnswer.update({ where: { id: answerId }, data: { writtenNoteId: note.id } })
  await recordAudit({
    action: 'wiki.writeback',
    entityType: 'wiki',
    entityId: answerId,
    actor: 'wiki',
    details: { noteId: note.id, title: note.title, citations: saved.citations.length },
  })

  return NextResponse.json({
    ok: true,
    created: true,
    noteId: note.id,
    title: note.title,
    folderId: folder.id,
    answerId,
    citations: saved.citations.length,
  })
}
