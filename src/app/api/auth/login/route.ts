import { NextRequest, NextResponse } from "next/server";
import { scryptSync, timingSafeEqual } from "node:crypto";
import { signSession, SESSION_COOKIE, SESSION_TTL_MS } from "@/lib/session-core";
import { guard } from "@/lib/rate-limit";
import { recordAudit } from "@/lib/audit";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const limited = guard(req, "login", 5, 60_000);
  if (limited) return limited;
  const { password } = await req.json().catch(() => ({ password: "" }));
  const spec = process.env.AUTH_PASSWORD_HASH ?? "";
  const secret = process.env.AUTH_SECRET ?? "";
  const fail = NextResponse.json({ error: "invalid-credentials" }, { status: 401 });
  if (!spec.startsWith("scrypt$") || secret.length < 32 || typeof password !== "string" || !password) {
    await recordAudit({ action: "auth.login.failed", entityType: "auth", details: {} });
    return fail;
  }
  const [, saltHex, hashHex] = spec.split("$");
  const want = Buffer.from(hashHex, "hex");
  const got = scryptSync(password, Buffer.from(saltHex, "hex"), want.length);
  if (got.length !== want.length || !timingSafeEqual(got, want)) {
    await recordAudit({ action: "auth.login.failed", entityType: "auth", details: {} });
    return fail;
  }
  const token = await signSession(secret);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_MS / 1000,
  });
  await recordAudit({ action: "auth.login.ok", entityType: "auth", details: {} });
  return res;
}
