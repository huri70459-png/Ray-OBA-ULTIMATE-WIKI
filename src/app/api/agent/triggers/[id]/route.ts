import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { computeNext } from "@/lib/trigger-scheduler";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const existing = await db.trigger.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "not-found" }, { status: 404 });
  let nextRunAt: Date | undefined;
  if (body.cadence) {
    try {
      nextRunAt = computeNext(
        String(body.cadence),
        body.timeOfDay ?? existing.timeOfDay,
        body.weekday ?? existing.weekday
      );
    } catch {
      return NextResponse.json({ error: "bad-cadence" }, { status: 400 });
    }
  }
  const updated = await db.trigger.update({
    where: { id },
    data: {
      enabled: typeof body.enabled === "boolean" ? body.enabled : undefined,
      goal: typeof body.goal === "string" ? body.goal : undefined,
      name: typeof body.name === "string" ? body.name : undefined,
      ...(body.cadence
        ? { cadence: String(body.cadence), timeOfDay: body.timeOfDay ?? existing.timeOfDay, weekday: body.weekday ?? existing.weekday, nextRunAt }
        : {}),
    },
  });
  return NextResponse.json({ trigger: updated });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await db.trigger.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
