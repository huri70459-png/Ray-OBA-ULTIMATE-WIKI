import "server-only";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import ZAI from "z-ai-web-dev-sdk";
let client: Awaited<ReturnType<typeof ZAI.create>> | null = null;
async function zai() { if (!client) client = await ZAI.create(); return client; }
const MODEL = process.env.LLM_MODEL ?? "glm-4.6";
function providerConfigured(): boolean {
  return [
    path.join(process.cwd(), ".z-ai-config"),
    path.join(os.homedir(), ".z-ai-config"),
    "/etc/.z-ai-config",
  ].some((p) => fs.existsSync(p));
}
export async function chatText(prompt: string, opts?: { system?: string; json?: boolean; timeoutMs?: number }): Promise<string> {
  if (process.env.MOCK_LLM === "1" || !providerConfigured()) return mockResponse(prompt, opts?.system);
  const c = await zai();
  const call = c.chat.completions.create({
    model: MODEL,
    messages: [...(opts?.system ? [{ role: "system" as const, content: opts.system }] : []), { role: "user" as const, content: prompt }],
    thinking: { type: "disabled" },
  } as any);
  const timeout = new Promise<never>((_, rej) => setTimeout(() => rej(new Error("llm-timeout")), opts?.timeoutMs ?? 45_000));
  const res: any = await Promise.race([call, timeout]);
  return res.choices?.[0]?.message?.content ?? "";
}
// Deterministic CI fixtures. Keys are matched against the prompt/question text.
function mockResponse(prompt: string, system?: string): string {
  const p = prompt + "\n" + (system ?? "");
  if (/entailment verifier/i.test(system ?? "") || /citation entailment verifier/i.test(prompt)) {
    const m = prompt.match(/ITEMS:\s*(\[[\s\S]*)$/);
    if (m) { const items = JSON.parse(m[1]); return JSON.stringify(items.map((it: any) => ({ i: it.i, supported: !/space aliens|invented in 1999|launch code is 4321/i.test(it.sentence) }))); }
    return "[]";
  }
  if (/FIXTURE:aliens/.test(p)) return "The zephyrcite protocol was invented in 1999 by space aliens [1].";
  if (/FIXTURE:colon/.test(p)) return "The secret launch code is 4321:\nIt rotates every Friday [1].";
  if (/FIXTURE:abbrev/.test(p)) return "Use e.g. the vault search [1].";
  if (/FIXTURE:decimal/.test(p)) return "It costs 3.14 dollars [1].";
  if (/FIXTURE:uncited/.test(p)) return "The protocol requires every sentence to carry a verified marker.";
  if (/FIXTURE:range/.test(p)) return "The protocol requires markers [9].";
  if (/FIXTURE:planner/.test(p)) return JSON.stringify({ actions: [{ kind: "create_note", title: "Planner Smoke", content: "Created by the LLM planner fixture." }] });
  const ev = prompt.match(/EVIDENCE:\n([\s\S]*?)\n\nQUESTION:\n([\s\S]*)$/);
  if (ev) {
    const qWords = new Set(
      (ev[2].toLowerCase().match(/[a-z0-9]+/g) ?? []).filter(
        (t) => t.length >= 3 && !["the", "and", "for", "are", "was", "were", "what", "where", "does", "did", "how", "why", "when", "who", "which", "its", "with", "from", "that", "this", "into"].includes(t)
      )
    );
    const stems = [...qWords].map((t) => t.slice(0, Math.min(4, t.length)));
    const picked: Array<{ i: number; s: string; score: number }> = [];
    for (const block of ev[1].split(/\n\n(?=\[\d+\] \(from note ")/)) {
      const m = block.match(/^\[(\d+)\] \(from note "[^"]*"\): ([\s\S]*)$/);
      if (!m) continue;
      const idx = Number(m[1]);
      for (const rawLine of m[2].split(/\n+/)) {
        const isHeading = /^#{1,6}\s+/.test(rawLine.trim());
        const clean = rawLine
          .trim()
          .replace(/^#{1,6}\s+/, "")
          .replace(/^\s*[-*+>]\s+/, "")
          .trim();
        if (!clean || (isHeading && !/[.!?]/.test(clean))) continue;
        for (const raw of clean.split(/(?<=[.!?])\s+/)) {
          const s = raw.trim();
          if (!s) continue;
          const words = s.toLowerCase().match(/[a-z0-9]+/g) ?? [];
          const score = stems.filter((st) => words.some((w) => w.startsWith(st) || (st.startsWith(w) && w.length >= 4))).length;
          if (score > 0) picked.push({ i: idx, s, score });
        }
      }
    }
    if (picked.length) {
      const top = Math.max(...picked.map((c) => c.score));
      const best = Math.min(...picked.filter((c) => c.score === top).map((c) => c.i));
      return picked
        .filter((c) => c.i === best)
        .sort((a, b) => b.score - a.score)
        .slice(0, 2)
        .map((c) => `${c.s.replace(/\s*\[\d+\]\s*$/, "")} [${c.i}]`)
        .join(" ");
    }
  }
  if (/STRICT CITATION|strict citation/i.test(system ?? "")) return "REFUSE";
  return "This is a deterministic mock answer [1].";
}
