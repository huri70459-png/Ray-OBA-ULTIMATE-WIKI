import { db } from "@/lib/db";
import { createAgentRun } from "@/lib/agent";
import { recordAudit } from "@/lib/audit";

export function computeNext(
  cadence: string,
  timeOfDay: string | null,
  weekday: number | null,
  from: Date = new Date()
): Date {
  const next = new Date(from.getTime());
  if (cadence === "hourly") {
    next.setUTCMinutes(0, 0, 0);
    next.setUTCHours(next.getUTCHours() + 1);
    return next;
  }
  const [hh, mm] = (timeOfDay ?? "09:00").split(":").map((x) => Number(x));
  if (!Number.isFinite(hh) || !Number.isFinite(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    throw new Error("bad-cadence");
  }
  if (cadence === "daily") {
    next.setUTCHours(hh, mm, 0, 0);
    if (next <= from) next.setUTCDate(next.getUTCDate() + 1);
    return next;
  }
  if (cadence === "weekly") {
    if (weekday === null || weekday < 0 || weekday > 6) throw new Error("bad-cadence");
    next.setUTCHours(hh, mm, 0, 0);
    let delta = (weekday - next.getUTCDay() + 7) % 7;
    if (delta === 0 && next <= from) delta = 7;
    next.setUTCDate(next.getUTCDate() + delta);
    return next;
  }
  throw new Error("bad-cadence");
}

export async function dispatchDueTriggers(now: Date = new Date()): Promise<number> {
  const due = await db.trigger.findMany({
    where: { enabled: true, nextRunAt: { lte: now } },
    orderBy: { nextRunAt: "asc" },
    take: 50,
  });
  let fired = 0;
  for (const t of due) {
    let nextRunAt: Date;
    try {
      nextRunAt = computeNext(t.cadence, t.timeOfDay, t.weekday, now);
    } catch {
      await db.trigger.update({ where: { id: t.id }, data: { enabled: false } });
      continue;
    }
    const claimed = await db.trigger.updateMany({
      where: { id: t.id, enabled: true, nextRunAt: { lte: now } },
      data: { lastRunAt: now, nextRunAt },
    });
    if (claimed.count === 0) continue;
    try {
      const run = await createAgentRun(t.goal, { source: "trigger", triggerId: t.id });
      await recordAudit({
        action: "agent.trigger.fired",
        entityType: "trigger",
        entityId: t.id,
        actor: "scheduler",
        details: { runId: run.id, status: run.status, governance: "approval-required" },
      });
      fired += 1;
    } catch (e) {
      await recordAudit({
        action: "agent.trigger.failed",
        entityType: "trigger",
        entityId: t.id,
        actor: "scheduler",
        details: { error: e instanceof Error ? e.message.slice(0, 300) : "trigger failed" },
      });
    }
  }
  return fired;
}

let started = false;

export function startScheduler() {
  if (started) return;
  if ((process.env.SCHEDULER_ENABLED ?? "true").toLowerCase() === "false") return;
  started = true;
  const timer = setInterval(() => {
    void dispatchDueTriggers().catch(() => {});
  }, 60_000);
  if (typeof timer.unref === "function") timer.unref();
}
