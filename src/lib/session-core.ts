// Edge+Node compatible session tokens: base64url(payload).base64url(HMAC-SHA256)
const enc = new TextEncoder();
function b64url(bytes: Uint8Array): string {
  let s = ""; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function unb64url(s: string): Uint8Array {
  const pad = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(pad); const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function key(secret: string) {
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
export const SESSION_COOKIE = "oba_session";
export const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
export async function signSession(secret: string): Promise<string> {
  const payload = b64url(enc.encode(JSON.stringify({ sub: "owner", exp: Date.now() + SESSION_TTL_MS, n: crypto.randomUUID() })));
  const sig = b64url(new Uint8Array(await crypto.subtle.sign("HMAC", await key(secret), enc.encode(payload))));
  return `${payload}.${sig}`;
}
export async function verifySession(secret: string, token: string | undefined): Promise<boolean> {
  if (!token || !secret || secret.length < 32) return false;
  const dot = token.indexOf("."); if (dot < 1) return false;
  const payload = token.slice(0, dot), sig = token.slice(dot + 1);
  try {
    const ok = await crypto.subtle.verify("HMAC", await key(secret), unb64url(sig) as unknown as BufferSource, enc.encode(payload));
    if (!ok) return false;
    const data = JSON.parse(new TextDecoder().decode(unb64url(payload)));
    return data.sub === "owner" && typeof data.exp === "number" && data.exp > Date.now();
  } catch { return false; }
}
