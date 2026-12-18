import { NextRequest, NextResponse } from 'next/server'
import { getAgentRun } from '@/lib/agent'
import { agentErrorResponse } from '@/lib/agent-route'

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    return NextResponse.json({ ok: true, run: await getAgentRun(id) })
  } catch (e) {
    return agentErrorResponse(e)
  }
}
