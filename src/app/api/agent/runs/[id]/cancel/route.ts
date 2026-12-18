import { NextRequest, NextResponse } from 'next/server'
import { cancelAgentRun } from '@/lib/agent'
import { agentErrorResponse } from '@/lib/agent-route'

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const run = await cancelAgentRun(id)
    return NextResponse.json({ ok: true, run })
  } catch (e) {
    return agentErrorResponse(e)
  }
}
