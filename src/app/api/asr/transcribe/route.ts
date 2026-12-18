import { NextRequest, NextResponse } from 'next/server'
import { transcribeAudio } from '@/lib/ai'
import { guard } from '@/lib/rate-limit'

export async function POST(req: NextRequest) {
  const limited = guard(req, 'generate', 5, 60_000); if (limited) return limited
  try {
    const body = await req.json()
    const { audio } = body
    if (!audio) {
      return NextResponse.json({ error: 'audio (base64) is required' }, { status: 400 })
    }
    const text = await transcribeAudio({ audio })
    return NextResponse.json({ ok: true, text })
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message ?? 'asr failed' }, { status: 500 })
  }
}
