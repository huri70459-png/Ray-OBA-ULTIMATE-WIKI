import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { computeNext } from "@/lib/trigger-scheduler";
import { guard } from "@/lib/rate-limit";

const Create = z.object({
  name: z.string().min(1).max(120),
  goal: z.string().min(1).max(2000),
  cadence: z.enum(["hourly", "daily", "weekly"]),
  timeOfDay: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  weekday: z.number().int().min(0).max(6).optional(),
});

export async function GET() {
  return NextResponse.json({ triggers: await db.trigger.findMany({ orderBy: { nextRunAt: "asc" } }) });
}

export async function POST(req: NextRequest) {
  const limited = guard(req, "triggers", 10, 60_000);
  if (limited) return limited;
  const parsed = Create.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  let nextRunAt: Date;
  try {
    nextRunAt = computeNext(parsed.data.cadence, parsed.data.timeOfDay ?? null, parsed.data.weekday ?? null);
  } catch {
    return NextResponse.json({ error: "bad-cadence" }, { status: 400 });
  }
  const t = await db.trigger.create({ data: { ...parsed.data, nextRunAt } });
  return NextResponse.json({ trigger: t }, { status: 201 });
}
