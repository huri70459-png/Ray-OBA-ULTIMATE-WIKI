// Server-side note mutation primitives shared by agent actions and wiki
// writeback. They go through the same redaction, revision, audit and vault
// mirror pipeline as the editor routes.

import { createHash } from 'crypto'
import { db } from './db'
import { recordAudit, snapshotRevision, hashContent } from './audit'
import { syncNoteToDisk, removeNoteFromVault } from './vault'
import { enqueueJob } from './jobs'
import { redactNote, persistRedactionEntries, resolveCaptureEnabled } from './privacy-redactor'

export class NoteServiceError extends Error {
  code: string
  status: number
  constructor(code: string, message: string, status = 409) {
    super(message)
    this.name = 'NoteServiceError'
    this.code = code
    this.status = status
  }
}

export class NoteConflictError extends Error {
  constructor(public noteId: string, public expected: string, public actual: string) {
    super('note-conflict')
    this.name = 'NoteConflictError'
  }
}

export const sha256Content = (s: string) =>
  createHash('sha256').update(s, 'utf8').digest('hex')

async function mirrorWithFallback(noteId: string, contentForJob: string): Promise<void> {
  const sync = await syncNoteToDisk(noteId)
  if (!sync.ok) {
    await enqueueJob({
      kind: 'SYNC_VAULT',
      payload: { noteId },
      dedupKey: `vault-note-${noteId}-${hashContent(contentForJob).slice(0, 12)}`,
    }).catch(() => undefined)
  }
}

export async function createNoteFromContent(params: {
  title: string
  content: string
  folderId?: string | null
  type?: string
  origin?: string
  actor: string
  auditAction?: string
  auditDetails?: Record<string, unknown>
}) {
  const stamp = new Date()
  let title = params.title.trim() || 'Untitled'
  let content = params.content
  let entries: Awaited<ReturnType<typeof redactNote>>['entries'] = []
  let redacted = 0
  if (await resolveCaptureEnabled()) {
    const report = await redactNote(content, { title })
    content = report.content
    if (report.title !== null) title = report.title
    entries = report.entries
    redacted = report.count
  }

  const note = await db.note.create({
    data: {
      title,
      content,
      folderId: params.folderId ?? null,
      type: params.type ?? 'markdown',
      origin: params.origin ?? 'user',
      order: stamp.getTime(),
    },
  })
  if (entries.length > 0) {
    await persistRedactionEntries(note.id, entries, params.actor)
  }
  await recordAudit({
    action: params.auditAction ?? 'note.create',
    entityType: 'note',
    entityId: note.id,
    actor: params.actor,
    details: {
      title,
      folderId: params.folderId ?? null,
      type: note.type,
      redacted,
      ...(params.auditDetails ?? {}),
    },
  })
  await mirrorWithFallback(note.id, content)
  return note
}

export async function updateNoteFromContent(params: {
  noteId: string
  title?: string
  content?: string
  expectedContentHash?: string
  actor: string
  auditAction?: string
  auditDetails?: Record<string, unknown>
}) {
  const prev = await db.note.findUnique({ where: { id: params.noteId } })
  if (!prev) throw new NoteServiceError('note-not-found', 'note not found', 404)
  if (params.expectedContentHash && sha256Content(prev.content) !== params.expectedContentHash) {
    throw new NoteConflictError(prev.id, params.expectedContentHash, sha256Content(prev.content))
  }
  if (prev.vaultSyncStatus === 'conflict') {
    throw new NoteServiceError(
      'vault-conflict',
      'This note changed on disk and in the app. Resolve the vault conflict first.',
      409
    )
  }

  const data: { title?: string; content?: string } = {}
  let entries: Awaited<ReturnType<typeof redactNote>>['entries'] = []
  let redacted = 0
  if (
    (params.content !== undefined || params.title !== undefined) &&
    (await resolveCaptureEnabled())
  ) {
    const report = await redactNote(
      typeof params.content === 'string' ? params.content : prev.content,
      params.title !== undefined ? { title: params.title } : {}
    )
    redacted = report.count
    if (params.content !== undefined) data.content = report.content
    if (params.title !== undefined && report.title !== null) data.title = report.title
    entries = report.entries
  } else {
    if (params.content !== undefined) data.content = params.content
    if (params.title !== undefined) data.title = params.title
  }

  const titleChanged = data.title !== undefined && data.title !== prev.title
  const contentChanged = data.content !== undefined && data.content !== prev.content
  if (titleChanged || contentChanged) {
    await snapshotRevision(params.noteId, { title: prev.title, content: prev.content }, 'editor')
  }

  const note = await db.note.update({ where: { id: params.noteId }, data })
  if (entries.length > 0) {
    await persistRedactionEntries(note.id, entries, params.actor)
  }
  await recordAudit({
    action: params.auditAction ?? 'note.update',
    entityType: 'note',
    entityId: note.id,
    actor: params.actor,
    details: {
      revision: titleChanged || contentChanged,
      titleChanged,
      contentChanged,
      redacted,
      ...(params.auditDetails ?? {}),
    },
  })
  await mirrorWithFallback(note.id, note.content)
  return { ...note, afterContentHash: sha256Content(note.content) }
}

export async function deleteNoteAndMirror(params: {
  noteId: string
  actor: string
  auditAction?: string
  auditDetails?: Record<string, unknown>
}) {
  const prev = await db.note.findUnique({ where: { id: params.noteId } })
  if (!prev) throw new NoteServiceError('note-not-found', 'note not found', 404)
  await snapshotRevision(params.noteId, { title: prev.title, content: prev.content }, 'delete')
  await db.note.delete({ where: { id: params.noteId } })
  await recordAudit({
    action: params.auditAction ?? 'note.delete',
    entityType: 'note',
    entityId: params.noteId,
    actor: params.actor,
    details: {
      title: prev.title,
      hadRevisionSnapshot: true,
      ...(params.auditDetails ?? {}),
    },
  })
  const removal = await removeNoteFromVault(params.noteId)
  if (!removal.ok) {
    await enqueueJob({
      kind: 'SYNC_VAULT',
      payload: { deletedNoteId: params.noteId },
      dedupKey: `vault-del-${params.noteId}`,
    }).catch(() => undefined)
  }
  await db.setting.deleteMany({ where: { key: `sq:${params.noteId}` } }).catch(() => undefined)
  await db.noteVector.deleteMany({ where: { noteId: params.noteId } }).catch(() => undefined)
  await db.redactionEntry.deleteMany({ where: { noteId: params.noteId } }).catch(() => undefined)
  return prev
}
