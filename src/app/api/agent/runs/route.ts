import { NextRequest, NextResponse } from 'next/server'
import { createAgentRun, listAgentRuns } from '@/lib/agent'
import { agentErrorResponse } from '@/lib/agent-route'

export async function GET(req: NextRequest) {
  try {
    const limit = Number(new URL(req.url).searchParams.get('limit') || '20')
    const runs = await listAgentRuns(Number.isFinite(limit) ? limit : 20)
    return NextResponse.json({ ok: true, runs })
  } catch (e) {
    return agentErrorResponse(e)
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const run = await createAgentRun(String(body.goal || ''))
    return NextResponse.json({ ok: true, run }, { status: 201 })
  } catch (e) {
    return agentErrorResponse(e)
  }
}
