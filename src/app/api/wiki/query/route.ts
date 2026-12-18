import { NextRequest, NextResponse } from 'next/server'
import { queryWiki } from '@/lib/wiki'

export async function POST(req: NextRequest) {
  const body = await req.json()
  const q: string = (body.question || '').toString().trim()
  if (!q) return NextResponse.json({ error: 'question required' }, { status: 400 })
  const mode = body.mode === 'strict' ? 'strict' : 'grounded'
  try {
    // Phase 2 (§9.4): the full grounded result — answer with [n] citation
    // markers, validated citations, the evidence spans they point to, the
    // refusal flag + reason, and which retrieval mode answered.
    const result = await queryWiki(q, { mode })
    if (mode === 'strict' && result.refused) {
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
