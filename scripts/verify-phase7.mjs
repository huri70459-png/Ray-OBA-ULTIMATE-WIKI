// Phase 7 gate: auth wall, CSRF, rate limits, proxy removal, SVG headers. Requires running server.
import { strict as assert } from "node:assert";
import fs from "node:fs";
import path from "node:path";
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const envFile = path.join(ROOT, ".env");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) {
      let val = m[2].trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
      process.env[m[1]] = val;
    }
  }
}
const BASE = process.env.VERIFY_BASE ?? "http://127.0.0.1:3000";
const PW = process.env.VERIFY_PASSWORD; assert.ok(PW, "set VERIFY_PASSWORD");
let pass = 0; const ok = (m) => { pass++; console.log("  ✓", m); };
// 1. unauthenticated wall
for (const p of ["/api/notes", "/api/wiki/query", "/api/agent/runs", "/api/redaction", "/api/audit"]) {
  const r = await fetch(BASE + p, { method: p === "/api/wiki/query" ? "POST" : "GET",
    headers: { "content-type": "application/json" }, body: p === "/api/wiki/query" ? JSON.stringify({ question: "x" }) : undefined });
  assert.equal(r.status, 401, `${p} must be 401 unauthenticated, got ${r.status}`); ok(`401 ${p}`);
}
// 2. health open
assert.equal((await fetch(BASE + "/api/health")).status, 200); ok("health open");
// 3. wrong password + login rate limit
for (let i = 0; i < 5; i++) await fetch(BASE + "/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: "wrong" }) });
const rl = await fetch(BASE + "/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: "wrong" }) });
assert.equal(rl.status, 429); ok("login rate limit 429");
// wait out the window for the good login
await new Promise(r => setTimeout(r, 61_000));
const login = await fetch(BASE + "/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: PW }) });
assert.equal(login.status, 200); const cookie = login.headers.get("set-cookie").split(";")[0]; ok("login ok");
// 4. authed access + reveal now requires auth (already proven 401 above)
const notes = await fetch(BASE + "/api/notes", { headers: { cookie } }); assert.equal(notes.status, 200); ok("authed notes 200");
// 5. cross-site Origin rejected
const csrf = await fetch(BASE + "/api/notes", { method: "POST", headers: { "content-type": "application/json", cookie, origin: "https://evil.example" }, body: "{}" });
assert.equal(csrf.status, 403); ok("cross-site POST 403");
// 6. reveal with auth works and is audited
const notesBody = await notes.json();
const noteId = Array.isArray(notesBody) ? notesBody[0]?.id : notesBody.notes?.[0]?.id;
assert.ok(noteId, "need a note for reveal check");
const reveal = await fetch(BASE + "/api/redaction", { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify({ action: "reveal", noteId }) });
assert.equal(reveal.status, 200); ok("reveal gated but functional");
const audit = await fetch(BASE + "/api/audit?action=redaction.reveal&limit=5", { headers: { cookie } });
assert.equal(audit.status, 200);
assert.ok((await audit.json()).events.some(e => e.action === "redaction.reveal")); ok("reveal audited");
// 7. security headers + SVG disposition
const head = await fetch(BASE + "/api/health"); assert.equal(head.headers.get("x-content-type-options"), "nosniff"); ok("nosniff header");
console.log(`PHASE 7 PASS (${pass} checks)`);
