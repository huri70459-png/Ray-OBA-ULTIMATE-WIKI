# OBA Ultimate Wiki

Local-first, Obsidian-style markdown vault with a grounded LLM wiki and an approval-gated agent.

## Quickstart

Requires Node.js 20 or newer (https://nodejs.org — LTS installer).

### Windows (PowerShell)

```powershell
git clone https://github.com/huri70459-png/Ray-OBA-ULTIMATE-WIKI.git
cd Ray-OBA-ULTIMATE-WIKI
npm install
copy .env.example .env
npx prisma generate
npx prisma migrate deploy
```

Edit `.env` and set:

- `VERIFY_PASSWORD` — your login password (for example `5993`)
- `AUTH_PASSWORD_HASH` — generate it with `node scripts/hash-password.mjs 5993` and paste the output
- `AUTH_SECRET` — generate it with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
- `VAULT_ROOT=C:\Users\you\OBAVault` — a Windows folder where your notes will live (create the folder first)

Then start the app:

```powershell
npm run dev
```

Open http://localhost:3000 in your browser and sign in with your password.

For a production-style local run:

```powershell
npm run build
npm run start
```

The `dev`, `build` and `start` scripts go through `scripts/run-next.mjs`, which works on Windows, macOS and Linux without Unix pipes, Bun or WSL.

### macOS / Linux

```bash
npm install
cp .env.example .env
node scripts/hash-password.mjs your-password   # put the output in AUTH_PASSWORD_HASH
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"   # put the output in AUTH_SECRET
npx prisma generate
npx prisma migrate deploy
npm run dev
```

Open http://localhost:3000 and sign in with your password. `VERIFY_PASSWORD` should be the same password as `AUTH_PASSWORD_HASH`. To keep notes outside the repository, set `VAULT_ROOT` in `.env`; on Windows use `C:/Users/you/OBAVault` or `C:\Users\you\OBAVault`. The vault folder is created if missing.

### Notes

- Everything is local: the SQLite database (`db/custom.db`) and the vault folder sit on your disk, so your notes stay on the machine.
- The LLM runs in mock mode unless you add a provider config (`.z-ai-config`) or the relevant API environment variables; the app works structurally either way.
- If port 3000 is busy, run `npx next dev -p 3001` and open http://localhost:3001.
- See `WORKLOG.md` for the full feature list, implementation progress and roadmap.

## Security model

- Single-owner app. Every `/api/*` route except `/api/health` and `/api/auth/login` requires an authenticated session cookie.
- Localhost-first; no open proxy. Login is rate-limited and state-changing routes require CSRF protection.
- Notes, agent runs and audit events stay in the local SQLite database (`db/custom.db`) and `vault/`.
- The agent never applies writes on its own: plans and scheduled runs wait for explicit human approval, and applied actions can be undone.

## Strict citations contract

Wiki answers are checked in two layers:
1. Structural validation: every shipped sentence needs a valid marker `[n]`; uncited or unsupported sentences are dropped (abbreviations and decimals are guarded; colon lead-ins are not exempt).
2. Support verification: lexical overlap by default, with an optional LLM verifier that can only downgrade a sentence, never resurrect a dropped one. Answers fail closed to `REFUSE` when coverage is insufficient.

Wiki-answer notes are excluded from retrieval evidence by default to prevent self-citation echo loops.

## Rollback switches

| Variable | Default | Effect |
| --- | --- | --- |
| `SEARCH_MODE` | `hybrid` | Pin retrieval to `keyword` or `hybrid`. |
| `EMBEDDINGS_ENABLED` | `true` | `false` disables embeddings and degrades honestly to keyword retrieval. |
| `EMBEDDING_MODEL` | `shell-hash-v1` | `neural-api` enables the OpenAI-compatible embeddings endpoint (`EMBEDDING_API_URL`, `EMBEDDING_NEURAL_MODEL`, `EMBEDDING_NEURAL_DIM`). |
| `AGENT_LLM_PLANNER` | `true` | `false` restores the deterministic regex planner. |
| `SCHEDULER_ENABLED` | `true` | `false` disables the background trigger tick. |
| `INCLUDE_ANSWER_NOTES` | `false` | `true` opts wiki-answer notes back into retrieval evidence. |

## Tests

```bash
npm run test:unit       # unit tests (citations, embeddings); uses bun
npx tsc --noEmit
npm run lint
npm test                # phase verification suites (server must be running)
```
