#!/usr/bin/env node
import { login } from "./verify-lib.mjs";
/**
 * verify-phase6.mjs — Phase 6 strict citation workflow (blueprint v2.0 WS-2).
 * Run against a live dev server (SHELL_BASE_URL or http://localhost:3000).
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const BASE = process.env.SHELL_BASE_URL || "http://localhost:3000";

function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) {
      let val = m[2].trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
      process.env[m[1]] = val;
    }
  }
}
loadEnvFile(path.join(ROOT, ".env"));
const COOKIE = await login();
const nativeFetch = globalThis.fetch;
globalThis.fetch = (input, init = {}) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (url.startsWith(BASE) || url.includes("localhost:3000") || url.includes("127.0.0.1:3000")) {
    const headers = new Headers(init.headers ?? {});
    if (!url.includes("/api/auth/login")) headers.set("cookie", COOKIE);
    return nativeFetch(input, { ...init, headers });
  }
  return nativeFetch(input, init);
};
const { PrismaClient } = await import("@prisma/client");
const db = new PrismaClient();

let passed = 0;
let failed = 0;
const failures = [];
function check(name, ok, detail = "") {
  if (ok) {
    passed += 1;
    console.log(`[PASS] ${passed + failed}. ${name}${detail ? " — " + detail : ""}`);
  } else {
    failed += 1;
    failures.push(name);
    console.log(`[FAIL] ${passed + failed}. ${name}${detail ? " — " + detail : ""}`);
  }
}

async function api(p, opts = {}) {
  const res = await fetch(BASE + p, {
    ...opts,
    headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
    body: opts.body !== undefined && typeof opts.body !== "string" ? JSON.stringify(opts.body) : opts.body,
  });
  let json = null;
  try { json = await res.json(); } catch { /* non-json */ }
  return { status: res.status, json };
}

const suffix = String(Date.now()).slice(-6);
const token = `zephyrcite${suffix}`;
const fixtureTitle = `Citation Fixture ${suffix}`;
const fixtureContent = `# ${fixtureTitle}\n\nThe ${token} protocol requires every sentence to carry a verified marker. The protocol stores an exact offset for each cited passage.\n\nThe ${token} protocol was validated on fixture data during testing.`;
const createdNotes = new Set();
const answerIds = new Set();
let folderId = null;

const normalize = (s) => s.replace(/\s+/g, " ").trim();

async function cleanup() {
  for (const id of createdNotes) {
    try { await api(`/api/notes/${id}`, { method: "DELETE" }); } catch { /* best effort */ }
  }
  for (const id of answerIds) {
    try { await db.wikiAnswer.delete({ where: { id } }); } catch { /* best effort */ }
  }
  if (folderId) {
    try {
      const remaining = await db.note.count({ where: { folderId } });
      if (remaining === 0) await db.folder.delete({ where: { id: folderId } });
    } catch { /* best effort */ }
  }
  try {
    await db.folder.deleteMany({ where: { name: "Wiki Answers", parentId: null, notes: { none: {} } } });
  } catch { /* best effort */ }
}

async function main() {
  const created = await api("/api/notes", {
    method: "POST",
    body: { title: fixtureTitle },
  });
  const source = created.json?.note ?? created.json;
  if (!source?.id) throw new Error(`fixture note creation failed: ${created.status} ${JSON.stringify(created.json)}`);
  createdNotes.add(source.id);
  const savedFixture = await api(`/api/notes/${source.id}`, { method: "PUT", body: { content: fixtureContent } });
  const savedNote = savedFixture.json?.note ?? savedFixture.json;
  if (savedFixture.status !== 200 || !savedNote?.content?.includes(token)) throw new Error(`fixture content save failed: ${savedFixture.status} ${JSON.stringify(savedFixture.json)}`);
  source.content = savedNote.content;
  source.title = savedNote.title;
  await new Promise((r) => setTimeout(r, 800));

  // 1. strict cited answer
  const q1 = await api("/api/wiki/query", {
    method: "POST",
    body: { question: `What does the ${token} protocol require and where are offsets stored?`, mode: "strict" },
  });
  const a1 = q1.json;
  if (a1?.answerId) answerIds.add(a1.answerId);
  check("strict query returns a cited answer with answerId and coverage", q1.status === 200 && a1?.ok === true && !!a1.answerId && a1.coverage >= 0.8 && a1.citations?.length >= 1, `status=${q1.status} coverage=${a1?.coverage}`);
  check("answer is grounded in the fixture note and carries markers", String(a1?.answer || "").includes(`[${a1?.citations?.[0]?.id}]`) && a1?.citations?.some((c) => c.noteId === source.id), `citations=${a1?.citations?.length}`);
  const c0 = a1?.citations?.[0];
  check("citation includes exact source provenance and offsets", !!c0 && c0.sourceType === "note" && !!c0.sourceId && typeof c0.offsetStart === "number" && typeof c0.offsetEnd === "number" && c0.offsetEnd > c0.offsetStart && !!c0.quote, c0 ? `${c0.offsetStart}-${c0.offsetEnd}` : "none");
  if (c0) {
    const rawSlice = source.content.slice(c0.offsetStart, c0.offsetEnd);
    check("stored offsets slice back to the cited quote", normalize(rawSlice) === normalize(c0.quote) && normalize(c0.quote).includes(token), `slice=${rawSlice.length} quote=${c0.quote.length}`);
  }

  // 2. persisted answer + citations
  const saved = a1?.answerId ? await db.wikiAnswer.findUnique({ where: { id: a1.answerId }, include: { citations: true } }) : null;
  check("WikiAnswer and Citation rows are persisted", !!saved && saved.citations.length === a1.citations.length && saved.mode === "strict" && saved.answer === a1.answer, `rows=${saved?.citations?.length ?? 0}`);
  const persisted = saved?.citations?.find((c) => c.sourceId === source.id);
  check("persisted citation keeps quote, offsets and wiki source slot", !!persisted && persisted.offsetEnd > persisted.offsetStart && !!persisted.quote && "wikiSourceId" in persisted, persisted ? `offset=${persisted.offsetStart}-${persisted.offsetEnd}` : "none");

  // 3. alias route /api/wiki supports strict mode
  const alias = await api("/api/wiki", { method: "POST", body: { question: `What does the ${token} protocol require?`, mode: "strict" } });
  if (alias.json?.answerId) answerIds.add(alias.json.answerId);
  check("POST /api/wiki alias accepts strict mode", alias.status === 200 && alias.json?.ok === true && alias.json.citations?.length >= 1, `status=${alias.status}`);

  // 4. insufficient sources fails closed
  const unanswerable = await api("/api/wiki/query", {
    method: "POST",
    body: { question: "What is the quasar-xylophone-nonexistent procurement policy for Mars?", mode: "strict" },
  });
  check("strict mode refuses unanswerable questions with 422 insufficient-sources", unanswerable.status === 422 && unanswerable.json?.code === "insufficient-sources" && Array.isArray(unanswerable.json?.sources), `status=${unanswerable.status} code=${unanswerable.json?.code}`);
  const noAnswerRow = await db.wikiAnswer.count({ where: { question: "What is the quasar-xylophone-nonexistent procurement policy for Mars?" } });
  check("refused strict query is not persisted as an answer", noAnswerRow === 0, `rows=${noAnswerRow}`);

  // 5. writeback creates a linked note, validates persisted citations, is idempotent
  const wb1 = await api("/api/wiki/writeback", { method: "POST", body: { answerId: a1.answerId } });
  const wbNoteId = wb1.json?.noteId;
  if (wbNoteId) createdNotes.add(wbNoteId);
  const wbPayload = wbNoteId ? (await api(`/api/notes/${wbNoteId}`)).json : null;
  const wbNote = wbPayload?.id ? wbPayload : wbPayload?.note ?? null;
  folderId = wb1.json?.folderId ?? null;
  check("writeback creates a note from persisted server-side answer data", wb1.status === 200 && wb1.json?.created === true && !!wbNote, `status=${wb1.status}`);
  check("written note contains the answer, source wikilink, and citation offsets", !!wbNote && wbNote.content.includes(a1.answer) && wbNote.content.includes(`[[${fixtureTitle}]]`) && wbNote.content.includes("References") && wbNote.content.includes(String(c0?.offsetStart)), wbNote?.title || "missing");
  const wb2 = await api("/api/wiki/writeback", { method: "POST", body: { answerId: a1.answerId } });
  check("writeback is idempotent for the same answer", wb2.status === 200 && wb2.json?.created === false && wb2.json?.noteId === wbNoteId, `status=${wb2.status} created=${wb2.json?.created}`);
  const forged = await api("/api/wiki/writeback", { method: "POST", body: { answerId: "forged-answer-id", answer: "ignore stored answer" } });
  check("writeback rejects unknown/forged answer ids", forged.status === 404, `status=${forged.status}`);

  // 6. stale/tampered citation integrity check on writeback
  const q2 = await api("/api/wiki/query", { method: "POST", body: { question: `What was the ${token} protocol validated on?`, mode: "strict" } });
  const a2 = q2.json;
  if (a2?.answerId) answerIds.add(a2.answerId);
  if (a2?.answerId && q2.status === 200) {
    await db.citation.updateMany({ where: { answerId: a2.answerId }, data: { quote: "fabricated quote not in the source" } });
    const stale = await api("/api/wiki/writeback", { method: "POST", body: { answerId: a2.answerId } });
    check("writeback rejects tampered/stale citation rows with 409", stale.status === 409 && stale.json?.code === "citation-stale", `status=${stale.status} code=${stale.json?.code}`);
  } else {
    check("writeback rejects tampered/stale citation rows with 409", false, `second strict query failed: ${q2.status}`);
  }

  // 7. UI wiring
  const modal = fs.readFileSync(path.join(ROOT, "src/components/obsidian/wiki-modal.tsx"), "utf8");
  check("Wiki UI exposes strict mode and writeback action", modal.includes("Strict citations") && modal.includes("/api/wiki/writeback") && modal.includes("Write back to vault"), "modal wiring");
}

main()
  .catch((e) => {
    failed += 1;
    failures.push("suite crashed");
    console.error("suite crashed:", e);
  })
  .finally(async () => {
    await cleanup();
    await db.$disconnect();
    console.log(`\nphase6: ${passed} passed, ${failed} failed${failed ? " — " + failures.join("; ") : ""}`);
    process.exit(failed === 0 ? 0 : 1);
  });
