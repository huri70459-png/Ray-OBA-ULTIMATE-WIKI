// In-process token bucket. Single-instance tool; resets on restart (documented).
const buckets = new Map<string, { tokens: number; at: number }>();
export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const b = buckets.get(key) ?? { tokens: limit, at: now };
  b.tokens = Math.min(limit, b.tokens + ((now - b.at) / windowMs) * limit);
  b.at = now;
  if (b.tokens < 1) { buckets.set(key, b); return false; }
  b.tokens -= 1; buckets.set(key, b);
  return true;
}
export function clientIp(req: Request): string {
  // Trust XFF only behind the local Caddy (same host). Direct exposure: use socket-less fallback.
  return (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
}
export function guard(req: Request, bucket: string, limit: number, windowMs: number): Response | null {
  if (rateLimit(`${clientIp(req)}:${bucket}`, limit, windowMs)) return null;
  return Response.json({ error: "rate-limited", bucket }, { status: 429, headers: { "Retry-After": "60" } });
}
