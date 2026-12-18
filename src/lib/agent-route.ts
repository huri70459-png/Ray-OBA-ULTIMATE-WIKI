import { NextResponse } from 'next/server'
import { AgentError } from './agent'
import { NoteServiceError } from './note-service'

export function agentErrorResponse(e: unknown) {
  if (e instanceof AgentError) {
    return NextResponse.json(
      { ok: false, code: e.code, error: e.message, ...(e.details !== undefined ? { details: e.details } : {}) },
      { status: e.status }
    )
  }
  if (e instanceof NoteServiceError) {
    return NextResponse.json({ ok: false, code: e.code, error: e.message }, { status: e.status })
  }
  const error = e instanceof Error ? e.message : 'agent request failed'
  return NextResponse.json({ ok: false, error }, { status: 500 })
}
