import { NextRequest, NextResponse } from 'next/server'
import { undoAgentAction } from '@/lib/agent'
import { agentErrorResponse } from '@/lib/agent-route'

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const result = await undoAgentAction(id)
    return NextResponse.json({ ok: true, ...result })
  } catch (e) {
    return agentErrorResponse(e)
  }
}
