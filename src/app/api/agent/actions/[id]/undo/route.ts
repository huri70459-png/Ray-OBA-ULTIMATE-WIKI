import { NextRequest, NextResponse } from 'next/server'
import { undoAgentAction } from '@/lib/agent'
import { agentErrorResponse } from '@/lib/agent-route'
import { NoteConflictError } from '@/lib/note-service'

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const result = await undoAgentAction(id)
    return NextResponse.json({ ok: true, ...result })
  } catch (e) {
    if (e instanceof NoteConflictError) {
      return NextResponse.json(
        { ok: false, error: 'stale-undo', expected: e.expected, actual: e.actual },
        { status: 409 }
      )
    }
    return agentErrorResponse(e)
  }
}
