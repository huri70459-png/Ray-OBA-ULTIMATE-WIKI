import { NextRequest, NextResponse } from 'next/server'
import { approveAgentRun } from '@/lib/agent'
import { agentErrorResponse } from '@/lib/agent-route'
import { NoteConflictError } from '@/lib/note-service'

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const body = await req.json().catch(() => ({}))
    const actionIds = Array.isArray(body.actionIds) ? body.actionIds.map(String) : undefined
    const run = await approveAgentRun(id, { actionIds })
    return NextResponse.json({ ok: true, run })
  } catch (e) {
    if (e instanceof NoteConflictError) {
      return NextResponse.json(
        { ok: false, error: 'stale-before', expected: e.expected, actual: e.actual },
        { status: 409 }
      )
    }
    return agentErrorResponse(e)
  }
}
