// Strict, sentence-level citation verification for grounded answers.
// Pure module: no DB or framework imports so it can be exercised directly.

export interface CitationEvidence {
  index: number;
  noteId: string;
  noteTitle: string;
  chunkIndex: number;
  span: string;
  quote: string;
  offsetStart: number;
  offsetEnd: number;
  sourceId?: string;
  wikiSourceId?: string | null;
  coverage?: number;
  cosine?: number;
  score?: number;
}

export interface StrictCitation {
  id: number;
  noteId: string;
  sourceType: "note";
  sourceId: string;
  wikiSourceId: string | null;
  noteTitle: string;
  chunkIndex: number;
  span: string;
  quote: string;
  offsetStart: number;
  offsetEnd: number;
}

export interface DroppedSentence {
  text: string;
  reason: "missing-citation" | "invalid-citation";
  markers: number[];
}

export interface StrictValidation {
  ok: boolean;
  text: string;
  citations: StrictCitation[];
  citedIds: number[];
  strippedIds: number[];
  dropped: DroppedSentence[];
  totalSentences: number;
  citedSentences: number;
  coverage: number;
  minCoverage: number;
  reason: string | null;
}

const MARKER_RE = /\[(\d{1,3}(?:\s*,\s*\d{1,3})*)\]/g;
const STRUCTURAL_LEAD_IN_RE = /^\s*(?:#{1,6}\s+.+|[^.!?\[\]]{1,90}:\s*)$/;

function stripMarkers(text: string): string {
  return text.replace(MARKER_RE, "").replace(/\s+/g, " ").trim();
}

function meaningful(text: string): boolean {
  return /[\p{L}\p{N}]/u.test(text);
}

/** Split one line into claims while keeping `claim. [1]` attached to its claim. */
function splitLineIntoSentences(line: string): string[] {
  const raw: string[] = [];
  let start = 0;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if ((ch === "." || ch === "!" || ch === "?") && (i + 1 >= line.length || /\s/.test(line[i + 1]))) {
      // decimal numbers and common abbreviations are not sentence ends
      if (ch === "." && /\d/.test(line[i - 1] ?? "") && /\d/.test(line[i + 1] ?? "")) continue;
      raw.push(line.slice(start, i + 1));
      start = i + 1;
    }
  }
  if (start < line.length) raw.push(line.slice(start));

  const merged: string[] = [];
  for (const piece of raw) {
    const leading = piece.match(/^\s*((?:\[\d{1,3}(?:\s*,\s*\d{1,3})*\]\s*)+)/);
    if (leading && merged.length > 0) {
      merged[merged.length - 1] += " " + leading[1].trim();
      const rest = piece.slice(leading[0].length);
      if (rest.trim()) merged.push(rest.trim());
    } else if (piece.trim()) {
      merged.push(piece.trim());
    }
  }
  return merged;
}

/**
 * Verify an answer sentence by sentence:
 * - every non-structural sentence must carry at least one marker that maps to
 *   a retrieved evidence chunk;
 * - fabricated/out-of-range markers are stripped;
 * - unsupported sentences are dropped;
 * - if fewer than `minCoverage` of claim sentences survive, fail closed.
 */
export function validateStrictCitations(
  answer: string,
  evidence: CitationEvidence[],
  options: { minCoverage?: number } = {}
): StrictValidation {
  const minCoverage = Math.max(0, Math.min(1, options.minCoverage ?? 0.8));
  const byIndex = new Map(evidence.map((e) => [e.index, e]));
  const strippedIds: number[] = [];
  const usedIds = new Set<number>();
  const dropped: DroppedSentence[] = [];
  let totalSentences = 0;
  let citedSentences = 0;

  const lines = answer.replace(/\r\n/g, "\n").split("\n");
  const outLines: string[] = [];

  for (const rawLine of lines) {
    if (!rawLine.trim()) {
      if (outLines.length && outLines[outLines.length - 1] !== "") outLines.push("");
      continue;
    }
    if (STRUCTURAL_LEAD_IN_RE.test(rawLine)) {
      outLines.push(rawLine.trimEnd());
      continue;
    }

    const listMatch = rawLine.match(/^(\s*(?:[-*+]|\d+\.)\s+)(.*)$/);
    const prefix = listMatch ? listMatch[1] : "";
    const body = listMatch ? listMatch[2] : rawLine;
    const sentences = splitLineIntoSentences(body);
    const kept: string[] = [];

    for (const sentence of sentences) {
      const plain = stripMarkers(sentence);
      if (!plain || !meaningful(plain)) continue;
      totalSentences += 1;

      const localInvalid: number[] = [];
      const validForSentence: number[] = [];
      const rewritten = sentence.replace(MARKER_RE, (_full, group: string) => {
        const ids = group.split(",").map((s) => parseInt(s.trim(), 10));
        const keep = ids.filter((id) => byIndex.has(id));
        const bad = ids.filter((id) => !byIndex.has(id));
        for (const id of bad) {
          localInvalid.push(id);
          if (!strippedIds.includes(id)) strippedIds.push(id);
        }
        if (keep.length === 0) return "";
        for (const id of keep) {
          validForSentence.push(id);
          usedIds.add(id);
        }
        return "[" + keep.join(",") + "]";
      });

      if (validForSentence.length === 0) {
        dropped.push({
          text: sentence.trim(),
          reason: localInvalid.length > 0 ? "invalid-citation" : "missing-citation",
          markers: localInvalid,
        });
        continue;
      }

      citedSentences += 1;
      kept.push(rewritten.replace(/\s+([.,!?])/g, "$1").replace(/[ \t]{2,}/g, " ").trim());
    }

    if (kept.length > 0) {
      outLines.push(prefix + kept.join(" "));
    }
  }

  const text = outLines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  const coverage = totalSentences > 0 ? citedSentences / totalSentences : 0;
  const citations: StrictCitation[] = Array.from(usedIds)
    .sort((a, b) => a - b)
    .map((id) => {
      const e = byIndex.get(id)!;
      return {
        id,
        noteId: e.noteId,
        sourceType: "note" as const,
        sourceId: e.sourceId ?? e.noteId,
        wikiSourceId: e.wikiSourceId ?? null,
        noteTitle: e.noteTitle,
        chunkIndex: e.chunkIndex,
        span: e.span,
        quote: e.quote,
        offsetStart: e.offsetStart,
        offsetEnd: e.offsetEnd,
      };
    });

  const ok = citations.length > 0 && citedSentences > 0 && coverage >= minCoverage;
  return {
    ok,
    text: ok ? text : "",
    citations: ok ? citations : [],
    citedIds: ok ? Array.from(usedIds).sort((a, b) => a - b) : [],
    strippedIds,
    dropped,
    totalSentences,
    citedSentences,
    coverage: Number(coverage.toFixed(4)),
    minCoverage,
    reason: ok ? null : "insufficient-sources",
  };
}

/** True when the quote is a normalized substring of the evidence span. */
export function quoteMatchesEvidence(quote: string, span: string): boolean {
  const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
  const q = norm(quote);
  return q.length > 0 && norm(span).includes(q);
}
