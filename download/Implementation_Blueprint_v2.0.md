# OBA Ultimate Wiki — Full Implementation Blueprint v2.0
## Executing the "Beat the Tier-1" Plan (Obsidian · Notion AI · NotebookLM)

Companion to: Comparative_Review_and_Implementation_Blueprint_v1.2 (current shipped state: phases 0–4 verified, 72/72 tests).
This document turns the seven competitive bets into an executable engineering program against the
**actual codebase**: Next.js App Router + Prisma/SQLite, route handlers in `src/app/api/*`,
domain libs in `src/lib/*` (retrieval, embeddings, wiki, jobs, audit, vault, privacy-redactor),
models `Note / WikiSource / NoteVector / Action / AuditEvent / JobQueue / VaultMirror / NoteRevision`.

---

## 0. Where we are (baseline)

| Capability area | Shipped today | Gap vs Tier-1 |
|---|---|---|
| Notes + editor + links | Folders/Notes, graph, quick switcher, canvas | Editor polish, plugin ecosystem |
| AI Q&A | `src/lib/wiki.ts` + `/api/wiki`, `NoteVector` retrieval | Answers not **citation-enforced**; no refuse-if-outside-vault |
| Generators | `/api/generators/{audio,deck,mindmap}` | Single-voice audio, no video overview, no infographics |
| Ingest | `capture.ts` / `capture-router.ts`, inbox | No DOCX/PPTX/YouTube/OCR, no auto-linking on ingest |
| Agents | None (wiki answers read-only) | No agent that *edits* the vault |
| Trust | `AuditEvent`, `privacy-redactor.ts`, `trust-boot.ts` | No RBAC, no E2E sync, no SSO, no agent undo UI |
| Data | `properties` JSON string on Note | No lightweight database (base) views over frontmatter |

---

## 1. Architecture target (one diagram in words)

```
Vault (SQLite + file mirror)  ──  Retrieval core (vectors + graph + citations)
        │                                  │
   Ingest Queue ────────────────►  Canonical Source Store (WikiSource + Asset snapshots)
        │                                  │
   Agent Runtime (plans → proposed Actions → approval → apply → audit + undo)
        │                    │                       │
  Studio Outputs        MCP Server (Echo Bridge)   Enterprise layer
  (audio 2-voice,       (read + propose, never     (SSO, RBAC, E2E sync,
   video, slides,        silent write)              on-prem LLM, audit export)
   infographics)
```

Rule that runs through everything: **the vault is the source of truth; every AI write is a
proposed `Action` record that a human approves or rejects; every AI read is a citation.**

---

## 2. The seven workstreams

### WS-1 · Agent Runtime: LLM Wiki becomes an agent that edits the vault
*Beats Notion AI's Custom Agents with a stricter trust model.*

**Design.** A server-side planner loop (`src/lib/agent.ts`) that: takes a goal → retrieves
context → emits a **plan of `Action` rows** (existing `Action` model, `prisma/schema.prisma:226`)
→ executes only after approval → writes via the same note API the UI uses → logs every step to
`AuditEvent` with a reversible diff (`NoteRevision` already exists).

**Data model (additive).**
- `AgentRun { id, goal, status: planning|awaiting_approval|running|done|failed|cancelled, planJson, resultNoteId, createdAt }`
- Reuse `Action` — add `agentRunId`, `status: proposed|approved|rejected|applied|undone`, `diffJson`, `applyOrder`.

**API.** `POST /api/agent/runs` (goal) → `GET /api/agent/runs/:id` (poll) →
`POST /api/agent/runs/:id/approve|reject|cancel` → `POST /api/agent/actions/:id/undo`.
Approval is a **server-side gate**, not a client checkbox: `applyAction()` refuses any action not in `approved`.

**UI.** Agent panel in the right sidebar: goal input, streaming plan as diff cards
(before/after note preview), Approve all / step-by-step / Reject, live run log, one-click Undo.

**Limits & safety.** Max 25 actions per run, max 2 min per planning step, agent cannot touch
`vault/` outside `Note` records, redaction runs on every generated diff before display.

**Test.** verify-phase5: create run "create a weekly-review note from my inbox" → assert plan has
≥1 proposed action → approve → assert note exists with backlink → undo → assert restored →
assert `AuditEvent` rows for plan/approve/apply/undo.

---

### WS-2 · Citation-first answers that refuse beyond the vault
*Closes the NotebookLM citation gap; becomes our headline trust feature.*

**Design.** Change the wiki contract in `src/lib/wiki.ts` + `src/app/api/wiki`:
1. Retrieval returns passages **with `WikiSource` ids and offsets** (extend `NoteVector` hits with note/asset provenance).
2. Prompt requires: every sentence carries `[n]` markers; model may only use retrieved passages.
3. Post-generation **verifier pass** (`src/lib/citations.ts`): parse `[n]` markers, drop any
   claim whose marker is missing/mismatched; if coverage < threshold (target: every paragraph
   has ≥1 citation), return `422 { code: 'insufficient-sources' }` with the closest sources instead of the answer.
4. "Write back as note" button creates a note with the answer + a **References section** of
   `[[wikilinks]]` to the cited notes, so citations survive into the vault graph.

**Data model.** Add `Citation { answerId, index, sourceType: note|asset, sourceId, quote, offsetStart, offsetEnd }`.

**API.** `/api/wiki` gains `mode: 'answer' | 'strict'` (strict = refuse rather than answer
outside the vault); new `/api/wiki/writeback`.

**Test.** verify-phase6: strict mode on a vault with 2 notes → question answerable → 100% of
sentences cited; question unanswerable → 422 with sources listed; writeback → note exists, links resolve in graph.

---

### WS-3 · Studio Outputs: two-voice podcast, video overview, slides, infographics

**3a. Two-voice Audio Overviews.** `speak()` in `src/lib/ai.ts` already supports voice/wpm per
call and a real provider path (local eSpeak only when unconfigured). Build a **script generator**
(`/api/generators/audio` accepts `{ mode: 'podcast' }`): produce a dialogue script
(HOST-A/HOST-B turns with headings) from wiki sources, then synthesize per-turn with alternating
voices and concat WAVs (simple PCM concat + 300 ms silence). Store script + audio as `Asset`.

**3b. Video Overview.** The repo already has `/api/video` and `/api/image`. Compose: slide frames
(rendered HTML → image via the existing pipeline) + audio track + crossfade — output MP4 via
`ffmpeg` (add as a system dep, invoked server-side, never bundled). Start with "narrated slides";
true animated video is out of scope for v2.

**3c. Infographics.** New `/api/generators/infographic`: LLM produces a strict JSON spec
(sections, stats, icons, palette) → rendered server-side as SVG → saved as `Asset`, embeddable in notes. No raster AI images (keeps text crisp and redactable).

**3d. Slide decks** already exist (`/api/generators/deck`) — upgrade to pull citations from WS-2 so each slide carries source footnotes.

**Test.** verify-phase7: podcast run → WAV has ≥2 distinct voice segments and a script asset;
infographic → valid SVG referencing vault stats; video → MP4 with expected duration ≈ audio length.

---

### WS-4 · Ingest Queue v2: DOCX, PPTX, YouTube, OCR, auto-linking

**Design.** Extend `capture-router.ts` with format detectors and parsers (server-side):
- **DOCX/PPTX** → `mammoth` / text extraction; slide titles become headings.
- **YouTube** → transcript fetch + chapter timestamps.
- **OCR** → PDFs and images route through `tesseract.js` (or the existing `/api/vision` when configured); extracted text lands under `## OCR` with confidence markers.
- **Auto-linking** (the differentiator): after text extraction, run embedding + entity match
  against existing `NoteVector`s; propose `[[wikilinks]]` and a "Related notes" section as a
  **pending diff the user accepts** (never silently mutate existing notes).

**Data model.** `IngestItem { id, kind, sourceUri, status: queued|parsing|linked|ready|failed, extractedNoteId, linkProposalsJson }` — visible as a queue with progress, retry, and "review links".

**Test.** verify-phase8: upload DOCX + paste YouTube URL → two notes created with extracted text,
≥1 link proposal generated and applied, queue shows `ready`.

---

### WS-5 · Echo Bridge becomes an MCP server

**Design.** Expose the vault over the Model Context Protocol so external AIs (Claude, Cursor, anything MCP) read and propose against it. New `src/mcp/server.ts` (stdio + optional HTTP/SSE transport) with tools:
- `search_notes(query)` · `read_note(path)` · `graph_neighbors(note)` — read-only
- `propose_edit(note, diff, rationale)` — creates an `Action` in `proposed` state; **applied only in the app's approval UI**. The MCP server can never write directly.

Reuse `src/lib/wiki.ts` and the note service so MCP and UI share one code path. Auth: per-client token in Settings; every MCP call logged to `AuditEvent` with `origin: 'mcp'`.

**Test.** verify-phase9: script an MCP client → search returns notes → propose_edit → assert
action appears `proposed` in DB and vault file unchanged until approved in-app.

---

### WS-6 · Enterprise trust layer

Phased because it changes the security boundary:

**6a. Agent audit log + undo (ships with WS-1).** Every plan, approval, apply, undo is an
`AuditEvent`; `/settings/audit` renders a filterable log with per-action revert.

**6b. RBAC + SSO.** Add `User`, `Membership (role: owner|editor|viewer)`, `Workspace` models;
Notes get `workspaceId`. Auth via passkeys first, then OIDC SSO (any provider) behind an
`/api/auth` layer; middleware guards all mutating routes by role. Viewer role blocks
`POST/PATCH/DELETE` server-side, not just in UI.

**6c. E2E-encrypted sync.** Vault mirror (`VaultMirror`, `vaultSyncStatus`) gains per-note
envelopes: client-generated key, X25519+AES-GCM via WebCrypto, server stores ciphertext only;
key recovery via passphrase-derived backup. Server-side retrieval (embeddings, wiki) must then
run client-side or in a trusted local service — **this is the biggest architectural trade-off;
ship as an opt-in "Private Vault" mode** while standard mode keeps server-side AI.

**6d. On-prem LLM option.** `src/lib/ai.ts` already abstracts the provider; add a base-URL
setting so enterprises point at an internal gateway or Ollama. Add a redaction pre-flight toggle
(exists in `privacy-redactor.ts`) enforced before any external call.

**6e. Audit export.** Signed JSONL export of `AuditEvent` for SIEM ingestion.

**Test.** verify-phase10: viewer cannot write (403); SSO round-trip with a local test IdP;
Private Vault mode → server DB inspected, note content is ciphertext; audit export signature verifies.

---

### WS-7 · Lightweight databases over frontmatter

*Beats Dataview-without-plugins and gives Notion's database feel without its weight.*

**Design.** `Note.properties` (JSON string, already in schema) becomes a typed record. New
`src/lib/base.ts`: schema inference (type per key), validation, sort/filter/group.
New note `type: 'base'` renders a table/kanban/gallery view whose **rows are live queries over
other notes** (`filter: folder=X AND tag=Y`), not copies — like Notion databases but stored as
plain frontmatter in the vault, keeping files portable.

**API.** `/api/base` (list/infer/aggregate); views saved as `properties` on the base note.

**Test.** verify-phase11: create 3 notes with properties in a folder → create base note
filtering on them → table shows 3 rows → edit one property → base reflects change.

---

## 3. Phasing (value-ordered, each phase ends shippable)

| Phase | Contents | Why this order |
|---|---|---|
| **P5 — Trust core** | WS-1 agent runtime + undo, WS-2 citations strict mode | Highest differentiation × lowest risk; everything else builds on Actions + citations |
| **P6 — Studio** | WS-3 audio 2-voice, infographics, cited decks; WS-4 DOCX/YouTube/OCR + auto-linking | The visible "wow" demo; reuses P5 citations |
| **P7 — Platform** | WS-5 MCP server, WS-7 databases | Makes the product an ecosystem node, not just an app |
| **P8 — Enterprise** | WS-6 RBAC/SSO → audit export → Private Vault E2E → on-prem LLM | Sold last, built last; requires P5's audit foundation |

Each phase = new `scripts/verify-phaseN.mjs` added to the `test` script chain, same pattern as phases 0–4.

## 4. Risks

- **Agent safety** (writes): mitigated by server-side approve-gate, revisions, undo, redaction on diffs.
- **E2E sync vs server AI** (fundamental tension): solved by opt-in mode split, not by breaking one for the other.
- **ffmpeg/binary deps**: system packages behind feature flags when absent.
- **Citation verifier false positives**: strict mode opt-in per query until recall is tuned (calibration pattern already exists: `scripts/calibrate-retrieval.mjs`).
- **SQLite → multi-tenant**: RBAC phase moves to Postgres/Neon (Prisma provider swap; the schema is portable).

## 5. Out of scope for v2

Marketplace/plugin SDK, native mobile apps, real-time multiplayer editing, animated AI video, Outlook/Slack connectors beyond MCP.
