// Strict wiki citations v2 — structural validity + deterministic support verification.
// Pure module: no server-only imports, no path aliases (bun unit tests import it directly).
export interface CitationEvidence {
  index: number; noteId: string; noteTitle: string; chunkIndex: number; span: string;
  quote?: string; offsetStart?: number; offsetEnd?: number;
  sourceType?: string; sourceId?: string; wikiSourceId?: string | null;
  coverage?: number; cosine?: number; score?: number;
}
export interface StrictCitation {
  id: number; noteId: string; noteTitle: string; chunkIndex: number; span: string;
  quote?: string; offsetStart?: number; offsetEnd?: number;
  sourceType?: string; sourceId?: string; wikiSourceId?: string | null;
  supportScore?: number; verifier?: string;
}
export interface ParsedSentence {
  raw: string; plain: string; citedIds: number[]; invalidIds: number[];
  terms: string[]; numbers: string[]; lineIndex: number; prefix: string;
}
export interface ParsedAnswer {
  lines: Array<{ kind: "raw"; text: string } | { kind: "sentences"; prefix: string; items: ParsedSentence[] }>;
  sentences: ParsedSentence[]; strippedIds: number[];
}
export type DropReason = "missing-citation" | "invalid-citation" | "unsupported-claim" | "numeric-mismatch";
export interface Verdict { supported: boolean; reason?: DropReason; score: number; verifier: "lexical" | "llm" }
export interface StrictValidationResult {
  ok: boolean; text: string; coverage: number; total: number; cited: number;
  dropped: Array<{ text: string; reason: DropReason }>; strippedIds: number[];
  citations: StrictCitation[]; sentences: ParsedSentence[]; citedIds: number[];
  supportMinOverlap: number; verifierMode: "lexical" | "llm" | "lexical-degraded";
}
export const MARKER_RE = /\[(\d{1,3}(?:\s*,\s*\d{1,3})*)\]/;
const MARKER_RE_G = /\[(\d{1,3}(?:\s*,\s*\d{1,3})*)\]/g;
const HEADING_RE = /^\s*#{1,6}\s+\S/;
const HR_RE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
const FENCE_RE = /^\s*```/;
const LIST_PREFIX_RE = /^(\s*(?:[-*+]|\d+\.)\s+)(.*)$/;
const ABBREV = ["e.g.", "i.e.", "etc.", "vs.", "cf.", "Dr.", "Mr.", "Mrs.", "Ms.", "Prof.", "Fig.", "No.", "approx.", "dept.", "est."];
const STOP = new Set(["the","a","an","is","are","was","were","of","in","on","to","and","or","for","with","how","what","which","who","when","where","why","do","does","did","can","could","should","would","i","you","it","that","this","there","their","my","me","we","at","by","from","as","be","been","has","have","had","will","may","might"]);
// Negation words are deliberately CONTENT terms: flipping them must break lexical support.
function tokens(t: string): string[] { return (t.toLowerCase().match(/[a-z0-9\u4e00-\u9fff]+/g) ?? []); }
function contentTerms(t: string): string[] { return Array.from(new Set(tokens(t).filter((x) => x.length >= 2 && !STOP.has(x)))); }
function numbers(t: string): string[] { return Array.from(new Set(t.match(/\d+(?:[.,]\d+)?/g) ?? [])); }
function norm(t: string): string { return t.toLowerCase().replace(/\s+/g, " ").trim(); }
export function stripMarkers(t: string): string { return t.replace(MARKER_RE_G, "").replace(/\s+/g, " ").trim(); }
function protectAbbrevs(line: string): { text: string; restore: (s: string) => string } {
  const map = new Map<string, string>(); let out = line; let i = 0;
  for (const a of ABBREV) {
    const re = new RegExp(a.replace(/\./g, "\\."), "gi");
    out = out.replace(re, (m) => { const k = `\u0001A${i++}\u0001`; map.set(k, m); return k; });
  }
  out = out.replace(/\b([A-Z])\.(?=\s+[A-Z]\.)/g, (_m, l) => { const k = `\u0001I${i++}\u0001`; map.set(k, l + "."); return k; });
  return { text: out, restore: (s) => { let r = s; for (const [k, v] of map) r = r.split(k).join(v); return r; } };
}
export function splitLineIntoSentences(line: string): string[] {
  const { text, restore } = protectAbbrevs(line);
  const raw: string[] = []; let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if ((ch === "." || ch === "!" || ch === "?") && (i + 1 >= text.length || /\s/.test(text[i + 1]))) {
      if (ch === "." && /\d/.test(text[i - 1] ?? "") && /\d/.test(text[i + 1] ?? "")) continue; // decimals
      raw.push(text.slice(start, i + 1)); start = i + 1;
    }
  }
  if (start < text.length) raw.push(text.slice(start));
  const merged: string[] = [];
  for (const piece of raw) {
    const m = piece.match(/^\s*((?:\[\d{1,3}(?:\s*,\s*\d{1,3})*\]\s*)+)/);
    if (m && merged.length) {
      merged[merged.length - 1] += " " + m[1].trim();
      const rest = piece.slice(m[0].length); if (rest.trim()) merged.push(rest.trim());
    } else if (piece.trim()) merged.push(piece.trim());
  }
  return merged.map(restore);
}
export function parseStrictAnswer(answer: string, evidence: CitationEvidence[]): ParsedAnswer {
  const byIndex = new Map(evidence.map((e) => [e.index, e]));
  const strippedIds: number[] = [];
  const lines: ParsedAnswer["lines"] = []; const sentences: ParsedSentence[] = [];
  let inFence = false; let li = 0;
  for (const rawLine of answer.replace(/\r\n/g, "\n").split("\n")) {
    li++;
    if (FENCE_RE.test(rawLine)) { inFence = !inFence; lines.push({ kind: "raw", text: rawLine }); continue; }
    if (inFence || !rawLine.trim() || HEADING_RE.test(rawLine) || HR_RE.test(rawLine)) { lines.push({ kind: "raw", text: rawLine }); continue; }
    const lm = rawLine.match(LIST_PREFIX_RE);
    const prefix = lm ? lm[1] : ""; const body = lm ? lm[2] : rawLine;
    const items: ParsedSentence[] = [];
    for (const s of splitLineIntoSentences(body)) {
      const plain = stripMarkers(s);
      if (!plain || !/[a-z0-9\u4e00-\u9fff]/i.test(plain)) continue;
      const citedIds: number[] = []; const invalidIds: number[] = [];
      for (const m of s.matchAll(MARKER_RE_G)) {
        for (const id of m[1].split(",").map((x) => parseInt(x.trim(), 10))) {
          if (byIndex.has(id)) { if (!citedIds.includes(id)) citedIds.push(id); }
          else { invalidIds.push(id); if (!strippedIds.includes(id)) strippedIds.push(id); }
        }
      }
      const ps: ParsedSentence = { raw: s, plain, citedIds, invalidIds, terms: contentTerms(plain), numbers: numbers(plain), lineIndex: li, prefix };
      items.push(ps); sentences.push(ps);
    }
    lines.push(items.length ? { kind: "sentences", prefix, items } : { kind: "raw", text: rawLine });
  }
  return { lines, sentences, strippedIds };
}
function sixGrams(t: string[]): Set<string> { const g = new Set<string>(); for (let i = 0; i + 6 <= t.length; i++) g.add(t.slice(i, i + 6).join(" ")); return g; }
export function quoteMatchesEvidence(sentence: string, span: string): boolean {
  const sg = sixGrams(tokens(sentence)); if (!sg.size) return false;
  const eg = sixGrams(tokens(span)); for (const g of sg) if (eg.has(g)) return true; return false;
}
export function lexicalVerdicts(parsed: ParsedAnswer, evidence: CitationEvidence[], opts?: { minOverlap?: number }): Map<ParsedSentence, Verdict> {
  const minOverlap = opts?.minOverlap ?? 0.5;
  const byIndex = new Map(evidence.map((e) => [e.index, e]));
  const out = new Map<ParsedSentence, Verdict>();
  for (const s of parsed.sentences) {
    if (!s.citedIds.length) { out.set(s, { supported: false, reason: s.invalidIds.length ? "invalid-citation" : "missing-citation", score: 0, verifier: "lexical" }); continue; }
    const spans = s.citedIds.map((id) => byIndex.get(id)!).map((e) => e.span + "\n" + (e.quote ?? ""));
    const spanText = norm(spans.join("\n")); const spanTokens = new Set(tokens(spanText));
    // Numeric fidelity: every number in the sentence must exist in the cited evidence.
    const numOk = s.numbers.every((n) => spanText.includes(n) || spanText.includes(n.replace(/,/g, "")));
    if (!numOk) { out.set(s, { supported: false, reason: "numeric-mismatch", score: 0, verifier: "lexical" }); continue; }
    const quoteOk = spans.some((sp) => quoteMatchesEvidence(s.plain, sp));
    const hits = s.terms.filter((t) => spanTokens.has(t)).length;
    const overlap = s.terms.length ? hits / s.terms.length : 1; // no content terms → nothing factual to support
    const supported = quoteOk || overlap >= minOverlap;
    out.set(s, { supported, reason: supported ? undefined : "unsupported-claim", score: Number(overlap.toFixed(3)), verifier: "lexical" });
  }
  return out;
}
export function finalizeStrictAnswer(parsed: ParsedAnswer, verdicts: Map<ParsedSentence, Verdict>, evidence: CitationEvidence[], opts?: { minCoverage?: number; minOverlap?: number }): StrictValidationResult {
  const minCoverage = opts?.minCoverage ?? 0.8;
  const byIndex = new Map(evidence.map((e) => [e.index, e]));
  const dropped: StrictValidationResult["dropped"] = [];
  const used = new Set<number>(); let total = 0; let cited = 0;
  const outLines: string[] = []; const keptSentences: ParsedSentence[] = [];
  let llmUsed = false;
  for (const line of parsed.lines) {
    if (line.kind === "raw") { outLines.push(line.text); continue; }
    const kept: string[] = [];
    for (const s of line.items) {
      total++;
      const v = verdicts.get(s) ?? { supported: false, reason: "missing-citation" as DropReason, score: 0, verifier: "lexical" as const };
      if (v.verifier === "llm") llmUsed = true;
      if (!v.supported) { dropped.push({ text: s.raw.trim(), reason: v.reason ?? "unsupported-claim" }); continue; }
      cited++; keptSentences.push(s);
      for (const id of s.citedIds) used.add(id);
      kept.push(s.raw.replace(/\s+([.,!?])/g, "$1").replace(/[ \t]{2,}/g, " ").trim());
    }
    if (kept.length) outLines.push(line.prefix + kept.join(" "));
  }
  const text = outLines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  const coverage = total ? cited / total : 0;
  const ok = used.size > 0 && cited > 0 && coverage >= minCoverage;
  const citations: StrictCitation[] = Array.from(used).sort((a, b) => a - b).map((id) => {
    const e = byIndex.get(id)!;
    const scores = keptSentences.filter((s) => s.citedIds.includes(id)).map((s) => verdicts.get(s)?.score ?? 0);
    return { id, noteId: e.noteId, noteTitle: e.noteTitle, chunkIndex: e.chunkIndex, span: e.span,
      quote: e.quote, offsetStart: e.offsetStart, offsetEnd: e.offsetEnd, sourceType: e.sourceType,
      sourceId: e.sourceId, wikiSourceId: e.wikiSourceId,
      supportScore: scores.length ? Number((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(3)) : undefined,
      verifier: llmUsed ? "llm" : "lexical" };
  });
  return { ok, text: ok ? text : "", coverage: Number(coverage.toFixed(4)), total, cited, dropped,
    strippedIds: parsed.strippedIds, citations, sentences: keptSentences,
    citedIds: Array.from(used).sort((a, b) => a - b),
    supportMinOverlap: opts?.minOverlap ?? 0.5, verifierMode: llmUsed ? "llm" : "lexical" };
}
// Back-compatible sync entry point (lexical layer only).
export function validateStrictCitations(answer: string, evidence: CitationEvidence[], opts?: { minCoverage?: number; minOverlap?: number }): StrictValidationResult {
  const parsed = parseStrictAnswer(answer, evidence);
  return finalizeStrictAnswer(parsed, lexicalVerdicts(parsed, evidence, opts), evidence, opts);
}
