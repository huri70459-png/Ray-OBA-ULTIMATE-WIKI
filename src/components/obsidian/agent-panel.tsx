'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  FileText,
  Loader2,
  RotateCcw,
  Send,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useObsidianStore } from '@/lib/store'
import { qk } from '@/lib/queries'
import { toast } from 'sonner'

interface AgentDiff {
  operation?: 'create_note' | 'update_note'
  noteId?: string
  folderName?: string | null
  before: { title: string; content: string } | null
  after?: { title: string; content: string }
  resultNoteId?: string
  sources?: Array<{ noteId: string; title: string }>
}

interface AgentAction {
  id: string
  noteId: string
  kind: string
  status: 'proposed' | 'approved' | 'rejected' | 'applied' | 'undone' | string
  summary: string
  detail: string
  result: string
  applyOrder: number
  diff: AgentDiff
}

interface AgentRun {
  id: string
  goal: string
  status: string
  resultNoteId: string | null
  error: string | null
  plan: { summary?: string; sources?: Array<{ noteId: string; title: string }> }
  createdAt: string
  actions: AgentAction[]
}

async function agentFetch<T>(url: string, opts?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(opts?.headers || {}) },
  })
  const payload = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(payload.error || `${res.status} ${res.statusText}`) as Error & { code?: string }
    err.code = payload.code
    throw err
  }
  return payload as T
}

const STATUS_STYLE: Record<string, string> = {
  awaiting_approval: 'bg-[#30250f] text-[#f2b74a]',
  running: 'bg-[#1e2d3d] text-[#8ab4f8]',
  done: 'bg-[#1f3324] text-[#7ecb8f]',
  failed: 'bg-[#3a1d1d] text-[#e57373]',
  cancelled: 'bg-[#2a2a2a] text-[#a6a6a6]',
  proposed: 'bg-[#30250f] text-[#f2b74a]',
  approved: 'bg-[#1e2d3d] text-[#8ab4f8]',
  rejected: 'bg-[#2a2a2a] text-[#a6a6a6]',
  applied: 'bg-[#1f3324] text-[#7ecb8f]',
  undone: 'bg-[#2a2a2a] text-[#a6a6a6]',
}

export function AgentPanel() {
  const qc = useQueryClient()
  const [goal, setGoal] = useState('')
  const [runs, setRuns] = useState<AgentRun[]>([])
  const [active, setActive] = useState<AgentRun | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [triggers, setTriggers] = useState<Array<{ id: string; name: string; goal: string; cadence: string; enabled: boolean; nextRunAt: string }>>([])
  const [schedName, setSchedName] = useState('')
  const [schedGoal, setSchedGoal] = useState('')
  const [schedCadence, setSchedCadence] = useState<'hourly' | 'daily' | 'weekly'>('daily')
  const [showSchedule, setShowSchedule] = useState(false)

  const refreshTriggers = useCallback(async () => {
    try {
      const data = await agentFetch<{ triggers: typeof triggers }>('/api/agent/triggers')
      setTriggers(data.triggers ?? [])
    } catch {
      /* non-fatal */
    }
  }, [])

  const onAddSchedule = async () => {
    if (!schedName.trim() || !schedGoal.trim()) return
    setBusy('schedule')
    setError(null)
    try {
      await agentFetch('/api/agent/triggers', {
        method: 'POST',
        body: JSON.stringify({ name: schedName.trim(), goal: schedGoal.trim(), cadence: schedCadence }),
      })
      setSchedName('')
      setSchedGoal('')
      await refreshTriggers()
    } catch (e: any) {
      setError(e.message || 'Could not create schedule')
    } finally {
      setBusy(null)
    }
  }

  const refreshRuns = useCallback(async () => {
    try {
      const data = await agentFetch<{ runs: AgentRun[] }>('/api/agent/runs?limit=8')
      setRuns(data.runs)
      setActive((prev) => (prev ? data.runs.find((r) => r.id === prev.id) ?? prev : data.runs[0] ?? null))
    } catch {
      /* sidebar refresh is non-fatal */
    }
  }, [])

  useEffect(() => {
    const t = setTimeout(() => {
      void refreshRuns()
      void refreshTriggers()
    }, 0)
    return () => clearTimeout(t)
  }, [refreshRuns, refreshTriggers])

  const invalidateVault = () => {
    qc.invalidateQueries({ queryKey: qk.tree })
    qc.invalidateQueries({ queryKey: qk.notesFlat })
    qc.invalidateQueries({ queryKey: qk.graph })
    qc.invalidateQueries({ queryKey: ['note'] })
  }

  const setRun = (run: AgentRun) => {
    setActive(run)
    setRuns((prev) => [run, ...prev.filter((r) => r.id !== run.id)].slice(0, 8))
  }

  const onPlan = async () => {
    const text = goal.trim()
    if (!text) return
    setBusy('plan')
    setError(null)
    try {
      const data = await agentFetch<{ run: AgentRun }>('/api/agent/runs', {
        method: 'POST',
        body: JSON.stringify({ goal: text }),
      })
      setRun(data.run)
      setGoal('')
    } catch (e: any) {
      setError(e.message || 'Could not plan this goal')
    } finally {
      setBusy(null)
    }
  }

  const onApprove = async (run: AgentRun, actionIds?: string[]) => {
    setBusy(actionIds?.[0] ? `approve:${actionIds[0]}` : 'approve')
    setError(null)
    try {
      const data = await agentFetch<{ run: AgentRun }>(`/api/agent/runs/${run.id}/approve`, {
        method: 'POST',
        body: JSON.stringify(actionIds ? { actionIds } : {}),
      })
      setRun(data.run)
      invalidateVault()
      if (data.run.status === 'done' && data.run.resultNoteId) {
        useObsidianStore.getState().openNote(data.run.resultNoteId)
        toast.success('Agent action applied', { description: 'The note is open in the editor.' })
      } else {
        toast.success('Action applied')
      }
    } catch (e: any) {
      setError(e.message || 'Approval failed')
      await refreshRuns()
    } finally {
      setBusy(null)
    }
  }

  const onReject = async (run: AgentRun, actionIds?: string[]) => {
    setBusy(actionIds?.[0] ? `reject:${actionIds[0]}` : 'reject')
    setError(null)
    try {
      const data = await agentFetch<{ run: AgentRun }>(`/api/agent/runs/${run.id}/reject`, {
        method: 'POST',
        body: JSON.stringify(actionIds ? { actionIds } : {}),
      })
      setRun(data.run)
    } catch (e: any) {
      setError(e.message || 'Reject failed')
    } finally {
      setBusy(null)
    }
  }

  const onCancel = async (run: AgentRun) => {
    setBusy('cancel')
    setError(null)
    try {
      const data = await agentFetch<{ run: AgentRun }>(`/api/agent/runs/${run.id}/cancel`, { method: 'POST' })
      setRun(data.run)
    } catch (e: any) {
      setError(e.message || 'Cancel failed')
    } finally {
      setBusy(null)
    }
  }

  const onUndo = async (run: AgentRun, action: AgentAction) => {
    setBusy(`undo:${action.id}`)
    setError(null)
    try {
      const data = await agentFetch<{ run: AgentRun }>(`/api/agent/actions/${action.id}/undo`, { method: 'POST' })
      setRun(data.run)
      invalidateVault()
      toast.success('Undone', { description: 'The vault was restored to its previous state.' })
    } catch (e: any) {
      setError(e.message || 'Undo failed')
      await refreshRuns()
    } finally {
      setBusy(null)
    }
  }

  const toggle = (id: string) => setExpanded((prev) => ({ ...prev, [id]: !prev[id] }))
  const proposed = active?.actions.filter((a) => a.status === 'proposed') ?? []
  const canApprove = active?.status === 'awaiting_approval' && proposed.length > 0

  return (
    <div className="border-b border-[#2a2a2a]">
      <div className="flex h-8 items-center gap-2 px-3 text-[11px] font-semibold uppercase tracking-wide text-[#a6a6a6]">
        <Bot className="h-3 w-3 text-[#a78bfa]" />
        Agent
        <span className="ml-auto rounded bg-[#252525] px-1.5 py-0.5 text-[9px] normal-case text-[#a78bfa]">
          approval-gated
        </span>
      </div>
      <div className="px-2 pb-2">
        <textarea
          className="obs-input min-h-[54px] w-full resize-y text-[12px]"
          placeholder='Goal, e.g. "create a weekly-review note from my inbox"'
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void onPlan()
          }}
        />
        <div className="mt-1 flex items-center gap-1">
          <button className="obs-btn primary flex-1 justify-center" onClick={() => void onPlan()} disabled={busy !== null || !goal.trim()}>
            {busy === 'plan' ? <><Loader2 className="h-3 w-3 obs-spin" /> Planning…</> : <><Send className="h-3 w-3" /> Plan</>}
          </button>
          <button
            className="obs-btn"
            title="Refresh runs"
            onClick={() => void refreshRuns()}
            disabled={busy !== null}
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        </div>
        {error && (
          <div className="mt-1.5 rounded border border-[#5a2a2a] bg-[#2b1717] px-2 py-1 text-[10px] text-[#f0a3a3]">
            {error}
          </div>
        )}

        {active && (
          <div className="mt-2 rounded border border-[#2e2e2e] bg-[#181818] p-2">
            <div className="flex items-start gap-1.5">
              <div className="min-w-0 flex-1 text-[11px] text-[#dcddde]">{active.goal}</div>
              <span className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] ${STATUS_STYLE[active.status] || 'bg-[#2a2a2a] text-[#a6a6a6]'}`}>
                {active.status.replace('_', ' ')}
              </span>
            </div>
            {active.plan?.summary && <div className="mt-1 text-[10px] text-[#9a9a9a]">{active.plan.summary}</div>}
            {active.error && <div className="mt-1 text-[10px] text-[#e57373]">{active.error}</div>}

            <div className="mt-2 flex flex-col gap-1.5">
              {active.actions.map((action) => {
                const open = !!expanded[action.id]
                const d = action.diff
                const isBusy = busy === `approve:${action.id}` || busy === `reject:${action.id}` || busy === `undo:${action.id}`
                return (
                  <div key={action.id} className="rounded border border-[#2a2a2a] bg-[#1e1e1e]">
                    <div className="flex items-start gap-1.5 px-2 py-1.5">
                      <button className="mt-0.5 text-[#9a9a9a] hover:text-[#dcddde]" onClick={() => toggle(action.id)} title="Show diff">
                        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] text-[#dcddde]">{action.summary}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1">
                          <span className={`rounded px-1 py-0.5 text-[9px] ${STATUS_STYLE[action.status] || 'bg-[#2a2a2a] text-[#a6a6a6]'}`}>
                            {action.status}
                          </span>
                          <span className="text-[9px] text-[#9a9a9a]">
                            {d.operation === 'create_note' ? (d.folderName ? `new note · ${d.folderName}` : 'new note') : 'edit note'}
                          </span>
                        </div>
                        {action.result && <div className="mt-1 text-[10px] text-[#9a9a9a]">{action.result}</div>}
                      </div>
                      {action.status === 'applied' && (
                        <button
                          className="obs-btn !px-1.5 !py-1"
                          title="Undo and restore the vault"
                          disabled={busy !== null}
                          onClick={() => void onUndo(active, action)}
                        >
                          {isBusy ? <Loader2 className="h-3 w-3 obs-spin" /> : <RotateCcw className="h-3 w-3" />}
                        </button>
                      )}
                    </div>
                    {action.status === 'proposed' && active.status === 'awaiting_approval' && (
                      <div className="flex gap-1 border-t border-[#2a2a2a] px-2 py-1.5">
                        <button
                          className="obs-btn primary flex-1 justify-center !py-1"
                          disabled={busy !== null}
                          onClick={() => void onApprove(active, [action.id])}
                        >
                          {busy === `approve:${action.id}` ? <Loader2 className="h-3 w-3 obs-spin" /> : <Check className="h-3 w-3" />}
                          Approve step
                        </button>
                        <button
                          className="obs-btn !py-1"
                          disabled={busy !== null}
                          onClick={() => void onReject(active, [action.id])}
                          title="Reject this action"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                    {open && (
                      <div className="border-t border-[#2a2a2a] px-2 py-1.5 text-[10px] text-[#a6a6a6]">
                        {d.before && (
                          <div className="mb-1.5">
                            <div className="mb-0.5 text-[9px] uppercase tracking-wide text-[#9a9a9a]">Before · {d.before.title}</div>
                            <pre className="max-h-24 overflow-auto whitespace-pre-wrap break-words rounded bg-[#161616] p-1.5 font-mono text-[9px] text-[#b8b8b8]">
                              {d.before.content.slice(0, 500)}
                            </pre>
                          </div>
                        )}
                        {d.after && (
                          <div>
                            <div className="mb-0.5 text-[9px] uppercase tracking-wide text-[#9a9a9a]">After · {d.after.title}</div>
                            <pre className="max-h-36 overflow-auto whitespace-pre-wrap break-words rounded bg-[#161616] p-1.5 font-mono text-[9px] text-[#cfe6cf]">
                              {d.after.content.slice(0, 900)}
                            </pre>
                          </div>
                        )}
                        {(d.sources?.length ?? 0) > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {d.sources!.map((src) => (
                              <button
                                key={src.noteId}
                                className="rounded bg-[#252525] px-1.5 py-0.5 text-[9px] text-[#8ab4f8] hover:bg-[#2f2f2f]"
                                onClick={() => useObsidianStore.getState().openNote(src.noteId)}
                              >
                                {src.title}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            {canApprove && (
              <div className="mt-2 flex gap-1">
                <button
                  className="obs-btn primary flex-1 justify-center !py-1"
                  disabled={busy !== null}
                  onClick={() => void onApprove(active)}
                >
                  {busy === 'approve' ? <Loader2 className="h-3 w-3 obs-spin" /> : <ShieldCheck className="h-3 w-3" />}
                  Approve all ({proposed.length})
                </button>
                <button className="obs-btn !py-1" disabled={busy !== null} onClick={() => void onReject(active)} title="Reject all remaining">
                  <XCircle className="h-3 w-3" />
                </button>
                <button className="obs-btn !py-1" disabled={busy !== null} onClick={() => void onCancel(active)} title="Cancel run">
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}
            {active.status === 'cancelled' && active.resultNoteId && (
              <button
                className="obs-btn mt-2 w-full justify-center !py-1"
                onClick={() => useObsidianStore.getState().openNote(active.resultNoteId!)}
              >
                <FileText className="h-3 w-3" /> Open result note
              </button>
            )}
          </div>
        )}

        <div className="mt-2 border-t border-[#262626] pt-1.5">
          <button
            className="flex w-full items-center justify-between text-[9px] uppercase tracking-wide text-[#9a9a9a] hover:text-[#dcddde]"
            onClick={() => setShowSchedule((v) => !v)}
          >
            <span>Schedules{triggers.length ? ` (${triggers.length})` : ''}</span>
            {showSchedule ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
          </button>
          {showSchedule && (
            <div className="mt-1.5 flex flex-col gap-1.5">
              <input
                className="obs-input !py-1 text-[11px]"
                placeholder="Schedule name"
                aria-label="Schedule name"
                value={schedName}
                onChange={(e) => setSchedName(e.target.value)}
              />
              <input
                className="obs-input !py-1 text-[11px]"
                placeholder='Goal, e.g. create note titled "Weekly Review"'
                aria-label="Schedule goal"
                value={schedGoal}
                onChange={(e) => setSchedGoal(e.target.value)}
              />
              <div className="flex gap-1">
                <select
                  className="obs-input !py-1 text-[11px]"
                  aria-label="Schedule cadence"
                  value={schedCadence}
                  onChange={(e) => setSchedCadence(e.target.value as 'hourly' | 'daily' | 'weekly')}
                >
                  <option value="hourly">Hourly</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                </select>
                <button
                  className="obs-btn primary justify-center !py-1 text-[11px]"
                  disabled={busy !== null || !schedName.trim() || !schedGoal.trim()}
                  onClick={() => void onAddSchedule()}
                >
                  {busy === 'schedule' ? <Loader2 className="h-3 w-3 obs-spin" /> : 'Add'}
                </button>
              </div>
              <div className="text-[9px] text-[#9a9a9a]">Scheduled goals only propose runs — nothing changes until you approve.</div>
              {triggers.map((t) => (
                <div key={t.id} className="flex items-center gap-1.5 rounded border border-[#2a2a2a] bg-[#181818] px-1.5 py-1 text-[10px]">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[#dcddde]">{t.name}</div>
                    <div className="truncate text-[9px] text-[#9a9a9a]">{t.cadence} · {t.enabled ? 'enabled' : 'paused'}</div>
                  </div>
                  <button
                    className="obs-btn !px-1.5 !py-0.5 text-[9px]"
                    onClick={() => void agentFetch(`/api/agent/triggers/${t.id}`, { method: 'PATCH', body: JSON.stringify({ enabled: !t.enabled }) }).then(refreshTriggers)}
                  >
                    {t.enabled ? 'Pause' : 'Resume'}
                  </button>
                  <button
                    className="obs-btn !px-1.5 !py-0.5 text-[9px]"
                    title="Delete schedule"
                    onClick={() => void agentFetch(`/api/agent/triggers/${t.id}`, { method: 'DELETE' }).then(refreshTriggers)}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {runs.length > 0 && (
          <div className="mt-2 border-t border-[#262626] pt-1.5">
            <div className="mb-1 text-[9px] uppercase tracking-wide text-[#9a9a9a]">Recent runs</div>
            <div className="flex flex-col gap-0.5">
              {runs.slice(0, 5).map((r) => (
                <button
                  key={r.id}
                  className={`flex items-center gap-1.5 rounded px-1.5 py-1 text-left text-[10px] hover:bg-[#252525] ${active?.id === r.id ? 'bg-[#252525]' : ''}`}
                  onClick={() => setActive(r)}
                  title={r.goal}
                >
                  <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${r.status === 'done' ? 'bg-[#7ecb8f]' : r.status === 'failed' ? 'bg-[#e57373]' : r.status === 'awaiting_approval' ? 'bg-[#f2b74a]' : 'bg-[#7a7a7a]'}`} />
                  <span className="min-w-0 flex-1 truncate text-[#c9c9c9]">{r.goal}</span>
                  <span className="shrink-0 text-[9px] text-[#8a8a8a]">{r.status.replace('_', ' ')}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
