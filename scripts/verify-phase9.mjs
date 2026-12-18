import { strict as assert } from "node:assert";
import { PrismaClient } from "@prisma/client";
import { login, authed } from "./verify-lib.mjs";
const db = new PrismaClient();
const api = authed(await login());
let pass = 0;
const ok = (m) => { pass++; console.log("  ✓", m); };
const staleRuns = await db.agentRun.findMany({ where: { goal: { contains: "Phase9 Scheduled" } }, select: { id: true } });
for (const r of staleRuns) {
  await db.action.deleteMany({ where: { agentRunId: r.id } });
  await db.agentRun.delete({ where: { id: r.id } });
}
await db.trigger.deleteMany({ where: { name: "phase9" } });
const tRes = await api("/api/agent/triggers", { method: "POST", body: JSON.stringify({ name: "phase9", goal: 'create note titled "Phase9 Scheduled"', cadence: "hourly" }) });
const t = await tRes.json();
assert.ok(t.trigger?.id, "trigger created: " + JSON.stringify(t));
await db.trigger.update({ where: { id: t.trigger.id }, data: { nextRunAt: new Date(Date.now() - 1000) } });
const tick = await (await api("/api/agent/triggers/tick", { method: "POST", body: "{}" })).json();
assert.ok(tick.fired >= 1, "tick fired: " + JSON.stringify(tick));
ok("trigger fired");
const runs = await db.agentRun.findMany({ where: { goal: { contains: "Phase9 Scheduled" } } });
assert.ok(runs.length === 1, "exactly one run (dedupe)");
assert.ok(["proposed", "pending", "awaiting_approval"].includes(runs[0].status), "scheduled run must wait for approval");
ok("governance preserved: no auto-apply");
const tick2 = await (await api("/api/agent/triggers/tick", { method: "POST", body: "{}" })).json();
assert.equal((await db.agentRun.findMany({ where: { goal: { contains: "Phase9 Scheduled" } } })).length, 1);
ok("dedupe on repeat tick (" + tick2.fired + " fired)");

const runRes = await api("/api/agent/runs", { method: "POST", body: JSON.stringify({ goal: "FIXTURE:planner smoke" }) });
const run = await runRes.json();
assert.ok(run.id ?? run.run?.id, "planner path produces a reviewable run: " + JSON.stringify(run));
ok("planner path produces a reviewable run");

const q = await (await api("/api/wiki/query", { method: "POST", body: JSON.stringify({ question: "zephyrcite protocol marker", mode: "keyword" }) })).json();
assert.ok(q.effectiveMode === "keyword" || q.mode === "keyword", "mode transparency: " + JSON.stringify({ mode: q.mode, effectiveMode: q.effectiveMode }));
ok("mode transparency intact");

await db.agentRun.deleteMany({ where: { goal: { contains: "Phase9 Scheduled" } } });
await db.trigger.deleteMany({ where: { name: "phase9" } });
await db.$disconnect();
console.log(`PHASE 9 PASS (${pass} checks)`);
