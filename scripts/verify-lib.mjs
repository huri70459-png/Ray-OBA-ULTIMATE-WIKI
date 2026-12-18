export async function login(base = process.env.VERIFY_BASE ?? "http://127.0.0.1:3000") {
  // separate client key per test run so suites don't exhaust the login bucket
  const client = `verify-${process.pid}-${Date.now()}`;
  const r = await fetch(base + "/api/auth/login", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": client }, body: JSON.stringify({ password: process.env.VERIFY_PASSWORD }) });
  if (!r.ok) throw new Error("verify login failed: " + r.status);
  return r.headers.get("set-cookie").split(";")[0];
}
export function authed(cookie) { return (path, init = {}) => fetch((process.env.VERIFY_BASE ?? "http://127.0.0.1:3000") + path, { ...init, headers: { "content-type": "application/json", cookie, ...(init.headers ?? {}) } }); }
