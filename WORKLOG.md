# OBA Ultimate Wiki — Worklog

Last updated: 2026-12-18

## Overview

OBA Ultimate Wiki is a local-first, Obsidian-style markdown knowledge base with a grounded LLM wiki, NotebookLM-style generators, and an approval-gated agent that can propose edits to the vault.

Stack: Next.js 16 (App Router) + React 19 + Tailwind CSS 4 + Prisma 6 + SQLite. Markdown notes are stored in the local SQLite database (`db/custom.db`) and mirrored as files in a vault folder (`vault/` or `VAULT_ROOT`). No cloud dependency is required to run the app; LLM features run in mock mode unless a provider is configured.

Key principle: **the vault is the source of truth; every AI write is a proposed Action that a human approves or rejects; every AI answer is cited or refused.**

## Features and functions

### Notes, folders, and editor
- Create, edit, move, pin, favorite, tag, and delete markdown notes and nested folders.
- Rich editor pane with live preview, wikilinks, backlinks, tags, and frontmatter properties.
- Quick switcher, command palette, bookmarks, question/suggested-questions panel, and status bar.
- Graph view of links between notes (`/api/graph`).
- Tabbed workspace with a mounted-apps panel (iframe apps managed from Apps, with a `bridge.js` postMessage API).
- Recovery and local-PIN pages (`/recover`, `/local-pin`).
- Daily capture modal and hotkey (`Alt+S`) for quick notes routed into the right folder (`/api/capture`).

### Vault mirror and sync
- Every note is mirrored to a markdown file under `VAULT_ROOT` with YAML frontmatter (`vaultSyncStatus`: `pending | synced | conflict | failed`).
- Boot reconciliation (`src/lib/trust-boot.ts`, `src/instrumentation.ts`) repairs missing mirrors and records conflicts.
- Note revisions support history and rollback; conflict resolution flow via `/api/vault/conflict/[noteId]`.
- Attachments and generated audio assets are content-addressed by SHA-256 under `vault/.assets/`.

### Retrieval and search
- Hybrid retrieval (`src/lib/retrieval.ts`: keyword + vector search) with configurable modes and rollback switches.
- `shell-hash-v1` deterministic embeddings by default; optional OpenAI-compatible neural embeddings via `EMBEDDING_MODEL=neural-api`.
- Wiki-answer notes are excluded from evidence by default to prevent self-citation echo loops (`INCLUDE_ANSWER_NOTES`).
- Search and suggested-questions API (`/api/search`, `/api/questions`) plus a calibration/golden smoke set under `scripts/`.

### Grounded LLM Wiki with strict citations
- Four wiki surfaces in the Wiki modal: Ingest, Query, Audit, Sources.
- **Ingest**: compile a URL or pasted text into a structured wiki source note (`/api/wiki/ingest`).
- **Query**: ask the vault a question in `grounded` or `strict` mode (`/api/wiki/query`).
- **Strict citations (two-layer check)**:
  1. Structural validation — every shipped sentence needs a valid `[n]` marker; uncited/unsupported sentences are dropped. Abbreviations and decimals are guarded; colon lead-ins are not exempt.
  2. Support verification — lexical overlap by default, with an optional LLM verifier (`src/lib/citation-verifier.ts`) that can only downgrade a sentence, never resurrect a dropped one.
- Answers fail closed to `REFUSE` when coverage is insufficient. Citations store source id, chunk index, span, quote, offsets, support score and verifier.
- Optional writeback of an answer into a wiki-answer note (`/api/wiki/writeback`), excluded from future retrieval evidence by default.

### Agent runtime (approval-gated)
- `AgentRun` holds a goal and a reviewable plan of `Action` rows with before/after `diffJson`.
- Planner (`src/lib/agent.ts`): LLM planner emits constrained actions (create/update/append/link notes) when `AGENT_LLM_PLANNER=true`; deterministic regex planner fallback when disabled or unavailable.
- Server-side approval gate: actions remain `proposed` until a human approves; apply refuses anything not approved.
- Step-by-step or bulk approve/reject, cancel, and one-click undo restoring the previous note content and vault mirror.
- Expected-content-hash checks on update/undo plus database run leases and 409 conflict responses prevent lost updates.
- Scheduled triggers (`/api/agent/triggers`, `src/lib/trigger-scheduler.ts`): cadence-based runs are proposed automatically and still wait for human approval; background tick controlled by `SCHEDULER_ENABLED`.
- Agent panel in the right sidebar with goal input, diff cards, approvals, run history, schedules, and audit trail.

### NotebookLM-style generators
- **Audio overview** (`/api/generators/audio`): two-host audio summary using the TTS route; output cached by `(kind, sourceContentHash)` in the `Asset` ledger.
- **Mind map** (`/api/generators/mindmap`): 3-level outline with tree view and Mermaid export.
- **Flashcard deck** (`/api/generators/deck`): cloze and Q/A cards, openable in the Flashcards app.
- Additional media routes: TTS (`/api/tts/speak`), ASR transcription (`/api/asr/transcribe`), image generate/edit/search (`/api/image/*`), vision describe (`/api/vision/describe`), video understand (`/api/video/understand`).
- Assets are content-addressed and outlive source note deletion; regenerating unchanged content reuses cached results.

### Privacy and audit
- Privacy redactor (`src/lib/privacy-redactor.ts`) detects configured secret patterns and writes `[REDACTED:<name>-<n>]` placeholders into notes, with originals isolated in `RedactionEntry` (`/api/redaction`).
- Append-only audit events (`AuditEvent`) for note edits, agent plan/approve/apply/undo, scheduler runs, and auth-sensitive actions; exposed read-only at `/api/audit`.
- Fallback JSONL audit log (`logs/audit-fallback.jsonl`) when DB audit writes fail.

### Security
- Single-owner authentication: password login with scrypt hash (`AUTH_PASSWORD_HASH`) and signed session cookie (`AUTH_SECRET`); session and logout routes (`/api/auth/*`).
- Login rate limiting (`src/lib/rate-limit.ts`) and CSRF protection on state-changing routes.
- Security headers and a global API auth gate for every `/api/*` route except `/api/health` and `/api/auth/login`.
- Localhost-first; no open proxy; sandboxed mounted apps (`src/lib/app-sandbox.ts`).
- Optional `MOCK_LLM` mode for CI and offline runs.

### Background jobs and trust boot
- `JobQueue` model, job API (`/api/jobs`), and worker (`src/lib/job-worker.ts`) for queued background work with retry/replay on boot.
- `src/instrumentation.ts` runs boot reconciliation (vault mirror sync, trust checks, scheduler loop).
- Settings persisted via `/api/settings`, including vault root and app configuration.
- Health endpoint `GET /api/health`.

## API surface

- **Auth**: `/api/auth/login`, `/api/auth/logout`, `/api/auth/session`
- **Notes & vault**: `/api/notes`, `/api/notes/[id]`, `/api/folders`, `/api/bookmarks`, `/api/vault`, `/api/vault/conflict/[noteId]`, `/api/vault/attachment/[name]`, `/api/graph`
- **Search & capture**: `/api/search`, `/api/questions`, `/api/capture`
- **Wiki**: `/api/wiki`, `/api/wiki/query`, `/api/wiki/ingest`, `/api/wiki/audit`, `/api/wiki/writeback`
- **Agent**: `/api/agent/runs`, `/api/agent/runs/[id]`, `/api/agent/runs/[id]/approve`, `/api/agent/runs/[id]/reject`, `/api/agent/runs/[id]/cancel`, `/api/agent/actions/[id]/undo`, `/api/agent/triggers`, `/api/agent/triggers/[id]`, `/api/agent/triggers/tick`
- **Actions & audit**: `/api/actions`, `/api/actions/[id]`, `/api/audit`
- **Generators & media**: `/api/generators`, `/api/generators/audio`, `/api/generators/mindmap`, `/api/generators/deck`, `/api/assets/[id]`, `/api/tts/speak`, `/api/asr/transcribe`, `/api/image/generate`, `/api/image/edit`, `/api/image/search`, `/api/vision/describe`, `/api/video/understand`
- **Ops**: `/api/health`, `/api/settings`, `/api/jobs`, `/api/apps`, `/api/apps/[id]`, `/api/redaction`

## Data model (Prisma / SQLite)

`Folder`, `Note`, `Bookmark`, `WikiSource`, `NoteVector`, `NoteRevision`, `VaultMirror`, `Action`, `AuditEvent`, `JobQueue`, `AppConfig`/mounted app tables, `AgentRun`, `WikiAnswer`, `Citation`, `RedactionEntry`, `Asset`, agent triggers. Migrations live in `prisma/migrations/` (initial schema plus phases 5, 7, 8, 9).

## Configuration

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | SQLite database path (`file:../db/custom.db` by default) |
| `AUTH_SECRET` | Session signing secret |
| `AUTH_PASSWORD_HASH` | scrypt hash from `node scripts/hash-password.mjs <password>` |
| `VERIFY_PASSWORD` | Plaintext password used by local verification scripts |
| `VAULT_ROOT` | Folder for markdown mirrors and assets (defaults to `vault/` in repo) |
| `MOCK_LLM` | `1` forces deterministic mock LLM responses |
| `SEARCH_MODE`, `EMBEDDINGS_ENABLED`, `EMBEDDING_MODEL` | Retrieval and embedding switches |
| `AGENT_LLM_PLANNER` | Enable/disable LLM planner |
| `SCHEDULER_ENABLED` | Enable/disable background trigger tick |
| `INCLUDE_ANSWER_NOTES` | Include wiki-answer notes in retrieval evidence |

See README.md for Windows, macOS and Linux startup instructions.

## Current implementation progress

| Phase | Scope | Status |
| --- | --- | --- |
| 0–4 | Core notes/editor/vault mirror, retrieval, wiki, generators, ingest, capture, privacy redactor, audit, apps | Implemented and verified |
| 5 | Agent runtime with approval gate, reversible actions, undo, citations storage | Implemented and verified (`scripts/verify-phase5.mjs`) |
| 6 | Strict citations v1 (structural enforcement, fail-closed refusal) | Implemented and verified (`scripts/verify-phase6.mjs`) |
| 7 | Security: auth gate, CSRF, rate limits, headers, sandbox hardening, history hygiene | Implemented and verified (`scripts/verify-phase7.mjs`) |
| 8 | Citations v2 support verification, concurrency safety (content hashes/leases), echo-loop exclusion, real quality gates | Implemented and verified (`scripts/verify-phase8.mjs`, `tests/citations.test.ts`) |
| 9 | Neural embedding provider slot, LLM planner behind approval gate, scheduled proposed runs, CI workflow, repo hygiene | Implemented and verified (`scripts/verify-phase9.mjs`, `tests/embeddings.test.ts`) |

Quality gates: `npm run test:unit`, `npx tsc --noEmit`, `npm run lint`, `npm run build`, and `npm test` (phase 0–9 verification suites against a running server). GitHub Actions CI (`.github/workflows/ci.yml`) runs typecheck, lint, unit tests, build and all phase suites on push/PR.

Windows-safe local startup is implemented in `scripts/run-next.mjs` and smoke-tested with `npm run start` (production server, relative SQLite URL resolution, isolated vault).

## Known limitations

- LLM provider configuration (`.z-ai-config` or provider env vars) is not present by default, so agent/wiki/generator AI calls use deterministic mock mode until configured.
- Audio overview is single-provider TTS composition (two-host script over local TTS); it is not a neural multi-speaker podcast model.
- SQLite and the vault folder are local disk artifacts, so the app targets a single persistent machine/server rather than stateless serverless hosting.
- No Dockerfile/compose file is included yet.
- Wiki strict citations trade recall for faithfulness; strict mode is opt-in per query.

## Roadmap

Planned work follows the blueprint (`download/Implementation_Blueprint_v2.0.md`) and the remaining gaps:

### Near term
- Provider configuration UI and documented `.z-ai-config` / OpenAI-compatible endpoint setup; real-LLM evaluation set with accuracy, latency, and cost reporting.
- Windows packaging and deployment docs: optional Dockerfile/compose, PM2/service instructions, backup/restore for `db/custom.db` and the vault.
- Studio outputs completion (WS-3): richer two-voice audio, cited slide decks, infographic export, and optional video overview.
- Ingest Queue v2 (WS-4): DOCX/PPTX parsing, YouTube transcript ingestion, OCR, auto-linking proposals on ingest, and a visible queue with retry.

### Mid term
- Echo Bridge as an MCP server (WS-5): per-client tokens, read + propose-edit tools, every MCP call audited, writes still require in-app approval.
- Lightweight databases over frontmatter (WS-7): typed properties, live table/kanban/gallery views stored as plain frontmatter.
- Expanded agent skills and templates, richer diff review, and trigger management UI improvements.

### Long term (Enterprise trust layer, WS-6)
- RBAC and SSO/passkeys with workspace membership (owner/editor/viewer enforced server-side); likely Postgres migration for multi-user.
- Opt-in end-to-end encrypted "Private Vault" sync mode.
- On-prem LLM / Ollama base-URL setting and enforced redaction pre-flight before external calls.
- Signed JSONL audit export for SIEM ingestion.

### Explicitly out of scope for v2
Plugin marketplace/plugin SDK, native mobile apps, real-time multiplayer editing, animated AI video, and non-MCP Slack/Outlook connectors.

## Change log

- **2026-12-18**: Added Windows-safe launcher (`scripts/run-next.mjs`), updated README with Windows PowerShell setup, added WORKLOG with features, progress, limitations, and roadmap; phases 5–9 (agent runtime, strict citations v2, security, triggers, embeddings, CI) implemented and verified; repository cleanup of test fixtures.
