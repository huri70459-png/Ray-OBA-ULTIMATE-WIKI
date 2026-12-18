import { NextResponse } from "next/server";
import { dispatchDueTriggers } from "@/lib/trigger-scheduler";

export async function POST() {
  return NextResponse.json({ fired: await dispatchDueTriggers() });
}
