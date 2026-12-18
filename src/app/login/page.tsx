"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
export default function Login() {
  const router = useRouter();
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const r = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password: pw }),
    });
    setBusy(false);
    if (r.ok) { router.replace("/"); router.refresh(); }
    else setErr(r.status === 429 ? "Too many attempts. Wait a minute." : "Wrong password.");
  }
  return (
    <main className="min-h-screen grid place-items-center bg-[#0a0a0a] text-[#f5f5f5]">
      <form onSubmit={submit} className="w-80 space-y-4 rounded-xl border border-neutral-800 p-6">
        <h1 className="text-lg font-semibold text-[#f5f5f5]">OBA Ultimate Wiki</h1>
        <input
          type="password"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          placeholder="Owner password"
          className="w-full rounded-md bg-neutral-900 border border-neutral-700 px-3 py-2"
          autoFocus
        />
        {err && <p className="text-sm text-red-400">{err}</p>}
        <button type="submit" disabled={busy || !pw} className="w-full rounded-md bg-[#047857] py-2 font-medium text-[#ffffff] disabled:cursor-not-allowed disabled:bg-[#404040] disabled:text-[#e5e5e5]">
          {busy ? "Checking…" : "Unlock vault"}
        </button>
      </form>
    </main>
  );
}
