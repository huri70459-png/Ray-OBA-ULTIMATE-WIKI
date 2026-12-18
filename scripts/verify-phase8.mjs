import { strict as assert } from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { login, authed } from "./verify-lib.mjs";
const db = new PrismaClient();
const api = authed(await login());
let pass = 0;
const ok = (m) => { pass++; console.log("  ✓", m); };
async function q(question) {
  const r = await api("/api/wiki/query", { method: "POST", body: JSON.stringify({ question, mode: "strict" }) });
  return { status: r.status, body: await r.json() };
}
await db.note.upsert({
  where: { id: "phase8-evidence" },
  update: { content: "The zephyrcite protocol requires every sentence to carry a verified marker. It rotates every Friday. Use the vault search. It costs 3.14 dollars." },
  create: {
    id: "phase8-evidence",
    title: "Zephyrcite Protocol",
    content: "The zephyrcite protocol requires every sentence to carry a verified marker. It rotates every Friday. Use the vault search. It costs 3.14 dollars.",
    origin: "seed",
  },
});
const a = await q("FIXTURE:aliens zephyrcite protocol marker");
assert.ok(a.body.refused === true || !/space aliens/i.test(a.body.answer ?? ""), "fabrication must not ship");
ok("F2 fabrication blocked end-to-end");
const c = await q("FIXTURE:colon secret launch code rotates Friday");
assert.ok(!/4321/.test(c.body.answer ?? ""), "colon bypass closed");
ok("F3 colon bypass closed end-to-end");
const e = await q("FIXTURE:abbrev vault search");
assert.ok(/vault search/i.test(e.body.answer ?? "") && /\[1\]/.test(e.body.answer ?? ""), "e.g. sentence survives");
ok("abbreviation false-refusal fixed");
const d = await q("FIXTURE:decimal costs 3.14 dollars");
assert.ok(/3\.14/.test(d.body.answer ?? ""), "decimal sentence survives");
ok("decimal guard");
const u = await q("FIXTURE:uncited zephyrcite protocol marker");
assert.ok(u.body.refused === true || u.status === 422, "uncited refused");
ok("fail-closed intact");

const prevVaultRoot = await db.setting.findUnique({ where: { key: "vault.root" } });
const testVaultRoot = fs.mkdtempSync(path.join(os.tmpdir(), "oba-phase8-vault-"));
await db.setting.upsert({
  where: { key: "vault.root" },
  update: { value: testVaultRoot },
  create: { key: "vault.root", value: testVaultRoot },
});
let target;
let ans;
try {
  target = await db.note.create({ data: { title: "Phase8 Conflict Target", content: "original body", origin: "user" } });
  const runRes = await api("/api/agent/runs", { method: "POST", body: JSON.stringify({ goal: `append "extra line" to "Phase8 Conflict Target"` }) });
  const run = await runRes.json();
  const runId = run.id ?? run.run?.id;
  await api(`/api/notes/${target.id}`, { method: "PUT", body: JSON.stringify({ content: "edited by human while proposed" }) });
  const approve = await api(`/api/agent/runs/${runId}/approve`, { method: "POST", body: "{}" });
  assert.ok([409, 200].includes(approve.status));
  const after = await db.note.findUnique({ where: { id: target.id } });
  assert.equal(after.content, "edited by human while proposed", "human edit must survive stale agent apply");
  ok("F5 lost-update closed");

  ans = await db.note.create({ data: { title: "Phase8 Echo Probe", content: "uniqueechostring zephyrcite", origin: "wiki-answer" } });
  const echo = await q("uniqueechostring");
  assert.ok(!(echo.body.evidence ?? []).some((ev) => ev.noteId === ans.id), "wiki-answer notes must not be evidence");
  ok("echo loop excluded");
} finally {
  if (prevVaultRoot) {
    await db.setting.upsert({
      where: { key: "vault.root" },
      update: { value: prevVaultRoot.value },
      create: { key: "vault.root", value: prevVaultRoot.value },
    });
  } else {
    await db.setting.deleteMany({ where: { key: "vault.root" } });
  }
  const ids = [target?.id, ans?.id, "phase8-evidence"].filter(Boolean);
  await db.vaultMirror.deleteMany({ where: { noteId: { in: ids } } }).catch(() => {});
  await db.note.deleteMany({ where: { id: { in: ids } } });
  fs.rmSync(testVaultRoot, { recursive: true, force: true });
}
await db.$disconnect();
console.log(`PHASE 8 PASS (${pass} checks)`);
