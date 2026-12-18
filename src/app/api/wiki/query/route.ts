import { NextRequest, NextResponse } from 'next/server'
import { queryWiki } from '@/lib/wiki'
import { guard } from '@/lib/rate-limit'

export async function POST(req: NextRequest) {
  const limited = guard(req, 'query', 10, 60_000); if (limited) return limited
  const body = await req.json()
  const q: string = (body.question || '').toString().trim()
  if (!q) return NextResponse.json({ error: 'question required' }, { status: 400 })
  const rawMode = body.mode === 'strict' ? 'strict' : body.mode === 'keyword' ? 'keyword' : 'grounded'
  try {
    // Phase 2 (§9.4): the full grounded result — answer with [n] citation
    // markers, validated citations, the evidence spans they point to, the
    // refusal flag + reason, and which retrieval mode answered.
    const result = await queryWiki(q, { mode: rawMode })
    if (rawMode === 'strict' && result.refused) {
      return NextResponse.json(
        {
          ok: false,
          code: 'insufficient-sources',
          error: result.refusalReason || 'insufficient sources',
          sources: result.evidence,
          ...result,
        },
        { status: 422 }
      )
    }
    return NextResponse.json({ ok: true, ...result })
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message ?? 'query failed' }, { status: 500 })
  }
}
