# Audit traceability

| Finding | Fix | Test / evidence |
| --- | --- | --- |
| F1 auth + open proxy | Auth gate on `/api/*`, CSRF, rate limiting, headers, Caddy proxy removed (Phase 7) | `scripts/verify-phase7.mjs` |
| F2 semantic citations | Two-layer strict citations with support verification and fail-closed refusal (Phase 8) | `tests/citations.test.ts`, `scripts/verify-phase8.mjs` |
| F3 colon bypass | Colon lead-in exemption deleted from sentence splitting (Phase 8) | `tests/citations.test.ts` colon fixture, `verify-phase8.mjs` |
| F4 public history | Database untracked/ignored; purge-history script provided (Phase 7) | `.gitignore`, `scripts/purge-history.sh` |
| F5 lost updates | Expected-content-hash checks on update/undo, DB run leases, 409 conflict (Phase 8) | `scripts/verify-phase8.mjs` F5 |
| F6 regex-only agent | LLM planner emits constrained actions behind existing approval gate, regex fallback (Phase 9) | `scripts/verify-phase9.mjs` planner check |
| F7 lexical-only embeddings | Async neural embeddings provider slot with honest degradation (Phase 9) | `tests/embeddings.test.ts` |
| F8 weak test gates | CI workflow, unit tests, tsc, lint, all phase suites in test command (Phase 8/9) | `.github/workflows/ci.yml`, `package.json` |
| F9 hygiene/hardening | README, state docs, vendored `oba-ultimate` excluded from lint/typecheck, echo-loop exclusion (Phase 9) | `README.md`, `eslint.config.mjs`, `scripts/verify-phase8.mjs` |
