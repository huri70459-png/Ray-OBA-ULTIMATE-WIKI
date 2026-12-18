import { describe, test, expect } from "bun:test";
import { validateStrictCitations, parseStrictAnswer, finalizeStrictAnswer } from "../src/lib/citations";

const ev = [
  {
    index: 1,
    noteId: "n1",
    noteTitle: "Protocol",
    chunkIndex: 0,
    span: "The zephyrcite protocol requires markers. It rotates every Friday. Use the vault search. It costs 3.14 dollars.",
  },
];

describe("strict citations v2", () => {
  test("accepts grounded sentences with valid markers", () => {
    const r = validateStrictCitations(
      "The zephyrcite protocol requires markers [1]. It rotates every Friday [1].",
      ev
    );
    expect(r.ok).toBe(true);
    expect(r.coverage).toBe(1);
  });

  test("drops fabricated sentence and downgrades coverage", () => {
    const r = validateStrictCitations(
      "The zephyrcite protocol requires markers [1]. The protocol was invented in 1999 by space aliens [1].",
      ev
    );
    expect(r.ok).toBe(false);
    expect(r.coverage).toBe(0.5);
    expect(r.text).not.toMatch(/space aliens/i);
  });

  test("colon fixture stays attached to its own sentence and fails support", () => {
    const r = validateStrictCitations(
      "The secret launch code is 4321 [1]. It rotates every Friday [1].",
      ev
    );
    expect(r.ok).toBe(false);
    expect(r.text).not.toMatch(/4321/);
  });

  test("abbreviation and decimal markers are parsed correctly", () => {
    const r = validateStrictCitations("Use e.g. the vault search [1]. It costs 3.14 dollars [1].", ev);
    expect(r.ok).toBe(true);
    expect(r.coverage).toBe(1);
  });

  test("uncited sentence is dropped", () => {
    const r = validateStrictCitations(
      "The zephyrcite protocol requires markers [1]. This sentence has no citation.",
      ev
    );
    expect(r.ok).toBe(false);
    expect(r.coverage).toBe(0.5);
  });

  test("out-of-range citation is stripped", () => {
    const r = validateStrictCitations("The zephyrcite protocol requires markers [9].", ev);
    expect(r.ok).toBe(false);
    expect(r.text).not.toContain("[9]");
  });

  test("mixed supported/uncovered sentences coverage is 0.75", () => {
    const r = validateStrictCitations(
      "The protocol requires markers [1]. It rotates every Friday [1]. Use the vault search [1]. It costs 3.14 dollars.",
      ev
    );
    expect(r.ok).toBe(false);
    expect(r.coverage).toBe(0.75);
  });

  test("finalize returns only cited ids used by kept sentences", () => {
    const parsed = parseStrictAnswer(
      "The zephyrcite protocol requires markers [1]. The protocol was invented in 1999 by space aliens [1].",
      ev
    );
    const verdicts = new Map<any, any>();
    for (const s of parsed.sentences) {
      verdicts.set(s, {
        supported: !/space aliens/i.test(s.plain),
        reason: /space aliens/i.test(s.plain) ? "unsupported" : "ok",
        score: 1,
        verifier: "lexical",
      });
    }
    const fin = finalizeStrictAnswer(parsed, verdicts, ev);
    expect(fin.citedIds).toContain(1);
    expect(fin.text).not.toMatch(/space aliens/i);
  });
});
