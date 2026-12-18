import { NextRequest, NextResponse } from "next/server";
import { verifySession, SESSION_COOKIE } from "@/lib/session-core";
export async function GET(req: NextRequest) {
  const ok = await verifySession(process.env.AUTH_SECRET ?? "", req.cookies.get(SESSION_COOKIE)?.value);
  return NextResponse.json({ authenticated: ok }, { status: ok ? 200 : 401 });
}
