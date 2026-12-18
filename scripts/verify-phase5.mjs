#!/usr/bin/env node
import { login } from "./verify-lib.mjs";
/**
 * verify-phase5.mjs — Phase 5 agent runtime (blueprint v2.0 WS-1).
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

const stamp = Date.now();
const suffix = String(stamp).slice(-6);
const fixtureTitle = `Inbox fixture ${suffix}`;
const fixtureMarker = `weekly-review-signal-${suffix}`;
const createdNotes = new Set();
let folderId = null;

async function cleanup() {
  for (const id of createdNotes) {
    try { await api(`/api/notes/${id}`, { method: "DELETE" }); } catch { /* best effort */ }
  }
  try {
    // fixture rows only — audit events stay append-only
    const runs = await db.agentRun.findMany({ where: { goal: { contains: suffix } } });
    const runIds = runs.map((r) => r.id);
    if (runIds.length) {
      await db.action.deleteMany({ where: { agentRunId: { in: runIds } } });
      await db.agentRun.deleteMany({ where: { id: { in: runIds } } });
    }
    await db.action.deleteMany({ where: { noteId: { in: Array.from(createdNotes) } } });
    await db.folder.deleteMany({ where: { name: "Weekly Reviews", _count: { notes: 0 } } }).catch(() => undefined);
    if (folderId) await db.folder.deleteMany({ where: { id: folderId } }).catch(() => undefined);
  } catch { /* best effort */ }
}

async function main() {
  // fixture: one inbox note, through the same public API the UI uses
  const folder = await api("/api/folders", { method: "POST", body: { name: `Inbox ${suffix}` } });
  folderId = folder.json?.folder?.id ?? folder.json?.id ?? null;
  const created = await api("/api/notes", {
    method: "POST",
    body: {
      title: fixtureTitle,
      ...(folderId ? { folderId } : {}),
    },
  });
  const source = created.json?.note ?? created.json;
  if (!source?.id) throw new Error(`fixture note creation failed: ${created.status} ${JSON.stringify(created.json)}`);
  createdNotes.add(source.id);
  const fixtureContent = `# ${fixtureTitle}\n\n${fixtureMarker}: finish the quarterly review and archive the old checklist.\n\n#inbox`;
  const savedFixture = await api(`/api/notes/${source.id}`, { method: "PUT", body: { content: fixtureContent } });
  const savedNote = savedFixture.json?.note ?? savedFixture.json;
  if (savedFixture.status !== 200 || !savedNote?.content?.includes(fixtureMarker)) throw new Error(`fixture content save failed: ${savedFixture.status}`);
  source.content = savedNote.content;
  source.title = savedNote.title;
  await new Promise((r) => setTimeout(r, 150));

  // 1. schema / contract
  const [runsCount, actionFields] = await Promise.all([
    db.agentRun.count(),
    db.action.findFirst({ select: { agentRunId: true, diffJson: true, applyOrder: true } }),
  ]);
  check("AgentRun + Action diff columns exist in SQLite", typeof runsCount === "number" && actionFields !== undefined || runsCount === 0, `runs=${runsCount}`);

  // 2. plan is proposed only — vault unchanged before approval
  const planRes = await api("/api/agent/runs", {
    method: "POST",
    body: { goal: `create a weekly-review note from my inbox [${suffix}]` },
  });
  const run = planRes.json?.run;
  check("create run returns awaiting_approval with proposed actions", planRes.status === 201 && run?.status === "awaiting_approval" && run.actions.length >= 1 && run.actions.every((a) => a.status === "proposed"), `status=${planRes.status} run=${run?.status} actions=${run?.actions?.length}`);
  const firstAction = run?.actions?.[0];
  check("plan diff proposes a new note containing the inbox backlink", firstAction?.diff?.operation === "create_note" && firstAction.diff.before === null && String(firstAction.diff.after?.content || "").includes(`[[${fixtureTitle}]]`), firstAction?.diff?.after?.title || "");
  const beforeTitleCount = await db.note.count({ where: { title: firstAction?.diff?.after?.title || "__none__", id: { not: source.id } } });
  check("no note exists in the vault before approval", beforeTitleCount === 0, `matches=${beforeTitleCount}`);

  // 3. server-side approval gate
  const earlyUndo = await api(`/api/agent/actions/${firstAction.id}/undo`, { method: "POST" });
  check("undo is refused before approval/apply", earlyUndo.status === 409 && earlyUndo.json?.code === "action-not-applied", `status=${earlyUndo.status}`);

  // 4. approve → applied + note + mirror
  const approveRes = await api(`/api/agent/runs/${run.id}/approve`, { method: "POST", body: {} });
  const doneRun = approveRes.json?.run;
  const createdNoteId = doneRun?.resultNoteId;
  const createdPayload = createdNoteId ? (await api(`/api/notes/${createdNoteId}`)).json : null;
  const createdNote = createdPayload?.id ? createdPayload : createdPayload?.note ?? null;
  check("approve applies the action and completes the run", approveRes.status === 200 && doneRun?.status === "done" && doneRun.actions[0].status === "applied" && !!createdNoteId, `status=${approveRes.status} run=${doneRun?.status}`);
  createdNotes.add(createdNoteId);
  check("created note has the approved title, content, and source wikilink", !!createdNote && createdNote.title === firstAction.diff.after.title && createdNote.content.includes(`[[${fixtureTitle}]]`), createdNote?.title || "missing");
  const mirror = createdNoteId ? await db.vaultMirror.findUnique({ where: { noteId: createdNoteId } }) : null;
  check("created note is mirrored to the vault folder", !!mirror?.vaultPath && fs.existsSync(path.join(ROOT, "vault", mirror.vaultPath)), mirror?.vaultPath || "no vault mirror");

  // 5. backlink on source
  const sourceAfter = (await api(`/api/notes/${source.id}`)).json;
  const backlinks = sourceAfter?.backlinks || sourceAfter?.note?.backlinks || [];
  check("source inbox note gains a backlink to the created review", backlinks.some((b) => (b.id || b.noteId) === createdNoteId || b.title === createdNote?.title), `backlinks=${backlinks.length}`);

  // 6. audit trail
  const audit = await db.auditEvent.findMany({ where: { entityId: run.id } });
  const actions = new Set(audit.map((a) => a.action));
  check("plan, approve, and apply are audited", actions.has("agent.plan") && actions.has("agent.approve") && actions.has("agent.apply"), Array.from(actions).join(","));

  // 7. undo restores vault
  const undoRes = await api(`/api/agent/actions/${firstAction.id}/undo`, { method: "POST" });
  const afterUndoNote = await api(`/api/notes/${createdNoteId}`);
  const sourceUndone = (await api(`/api/notes/${source.id}`)).json;
  const backlinksUndone = sourceUndone?.backlinks || sourceUndone?.note?.backlinks || [];
  check("undo marks action undone and clears the result note", undoRes.status === 200 && undoRes.json?.action?.status === "undone" && undoRes.json?.run?.resultNoteId === null, `status=${undoRes.status} action=${undoRes.json?.action?.status}`);
  const mirrorAfterUndo = createdNoteId ? await db.vaultMirror.findUnique({ where: { noteId: createdNoteId } }) : null;
  check("undo deletes the created note and its mirror", afterUndoNote.status === 404 && !mirrorAfterUndo && (!mirror?.vaultPath || !fs.existsSync(path.join(ROOT, "vault", mirror.vaultPath))), `noteStatus=${afterUndoNote.status} mirror=${mirrorAfterUndo ? "present" : "gone"}`);
  check("undo removes the source backlink", !backlinksUndone.some((b) => (b.id || b.noteId) === createdNoteId || b.title === createdNote?.title), `backlinks=${backlinksUndone.length}`);
  const undoAudit = await db.auditEvent.count({ where: { entityId: run.id, action: "agent.undo" } });
  check("undo is audited", undoAudit >= 1, `events=${undoAudit}`);

  // 8. update action + undo restores exact before text/title
  const appendText = `Follow-up ${suffix}`;
  const updatePlan = await api("/api/agent/runs", {
    method: "POST",
    body: { goal: `append "${appendText}" to "${fixtureTitle}" [${suffix}]` },
  });
  const updateRun = updatePlan.json?.run;
  const updAction = updateRun?.actions?.[0];
  check("append goal plans an update_note with before snapshot", updatePlan.status === 201 && updAction?.diff?.operation === "update_note" && updAction.diff.before?.content === source.content && updAction.diff.after?.content.includes(appendText), updAction?.diff?.operation || "none");
  const updApprove = await api(`/api/agent/runs/${updateRun.id}/approve`, { method: "POST", body: {} });
  const editedPayload = (await api(`/api/notes/${source.id}`)).json;
  const edited = editedPayload?.id ? editedPayload : editedPayload?.note;
  check("approved append updates the note", updApprove.status === 200 && !!edited?.content?.includes(appendText) && edited.content !== source.content, `status=${updApprove.status}`);
  const updUndo = await api(`/api/agent/actions/${updAction.id}/undo`, { method: "POST" });
  const restoredPayload = (await api(`/api/notes/${source.id}`)).json;
  const restored = restoredPayload?.id ? restoredPayload : restoredPayload?.note;
  check("undo restores the exact prior note content and title", updUndo.status === 200 && restored?.content === source.content && restored?.title === source.title, `status=${updUndo.status}`);

  // 9. step-by-step approval for a two-action plan
  const t1 = `Agent step A ${suffix}`;
  const t2 = `Agent step B ${suffix}`;
  const multiPlan = await api("/api/agent/runs", {
    method: "POST",
    body: { goal: `create a note titled "${t1}": first step [${suffix}] then create a note titled "${t2}": second step [${suffix}]` },
  });
  const multiRun = multiPlan.json?.run;
  check("multi-clause goal produces ordered proposed actions", multiPlan.status === 201 && multiRun?.actions?.length === 2 && multiRun.actions[0].applyOrder === 0 && multiRun.actions[1].applyOrder === 1, `actions=${multiRun?.actions?.length}`);
  if (multiRun?.actions?.length === 2) {
    const step = await api(`/api/agent/runs/${multiRun.id}/approve`, { method: "POST", body: { actionIds: [multiRun.actions[0].id] } });
    const stepRun = step.json?.run;
    check("step approval applies only the selected action and stays awaiting_approval", step.status === 200 && stepRun?.status === "awaiting_approval" && stepRun.actions[0].status === "applied" && stepRun.actions[1].status === "proposed", `status=${stepRun?.status}`);
    if (stepRun?.resultNoteId) createdNotes.add(stepRun.resultNoteId);
    const step2 = await api(`/api/agent/runs/${multiRun.id}/approve`, { method: "POST", body: {} });
    if (step2.json?.run?.resultNoteId) createdNotes.add(step2.json.run.resultNoteId);
    check("approving the remaining action completes the run", step2.status === 200 && step2.json?.run?.status === "done" && step2.json.run.actions[1].status === "applied", `status=${step2.status}`);
    for (const act of step2.json?.run?.actions || []) {
      if (act.status === "applied") await api(`/api/agent/actions/${act.id}/undo`, { method: "POST" });
    }
    const removedA = await db.note.count({ where: { title: t1, id: { in: Array.from(createdNotes) } } });
    check("undoing each step deletes both created notes", removedA === 0, `remaining=${removedA}`);
  }

  // 10. reject + cancel never touch the vault
  const rejectPlan = await api("/api/agent/runs", { method: "POST", body: { goal: `create a note titled "Rejected ${suffix}": nope` } });
  const rejRun = rejectPlan.json?.run;
  const rej = await api(`/api/agent/runs/${rejRun.id}/reject`, { method: "POST", body: {} });
  const rejectedNotes = await db.note.count({ where: { title: `Rejected ${suffix}` } });
  check("reject cancels the run and leaves the vault untouched", rej.status === 200 && rej.json?.run?.status === "cancelled" && rej.json.run.actions[0].status === "rejected" && rejectedNotes === 0, `status=${rej.status} notes=${rejectedNotes}`);
  const cancelPlan = await api("/api/agent/runs", { method: "POST", body: { goal: `create a note titled "Cancelled ${suffix}": nah` } });
  const cancelRes = await api(`/api/agent/runs/${cancelPlan.json?.run?.id}/cancel`, { method: "POST" });
  check("cancel marks pending actions rejected and the run cancelled", cancelRes.status === 200 && cancelRes.json?.run?.status === "cancelled" && cancelRes.json.run.actions.every((a) => a.status === "rejected"), `status=${cancelRes.status}`);

  // 11. invalid state and missing context return clean 4xx
  const badApprove = await api(`/api/agent/runs/${run.id}/approve`, { method: "POST", body: {} });
  check("approving a finished run is refused", badApprove.status === 409 && badApprove.json?.code === "invalid-run-state", `status=${badApprove.status}`);
  const noContext = await api("/api/agent/runs", { method: "POST", body: { goal: "create a note about quasar-xylophone-nonexistent-987654" } });
  check("unsupported create goal refuses with a clear 422", noContext.status === 422 && noContext.json?.code === "no-context", `status=${noContext.status} code=${noContext.json?.code}`);

  // 12. static UI wiring
  const sidebar = fs.readFileSync(path.join(ROOT, "src/components/obsidian/right-sidebar.tsx"), "utf8");
  const panel = fs.readFileSync(path.join(ROOT, "src/components/obsidian/agent-panel.tsx"), "utf8");
  check("Agent panel is mounted in the sidebar with approve/undo controls", sidebar.includes("<AgentPanel") && panel.includes("/approve") && panel.includes("/undo") && panel.includes("Approve all"), "sidebar + panel");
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
    console.log(`\nphase5: ${passed} passed, ${failed} failed${failed ? " — " + failures.join("; ") : ""}`);
    process.exit(failed === 0 ? 0 : 1);
  });
