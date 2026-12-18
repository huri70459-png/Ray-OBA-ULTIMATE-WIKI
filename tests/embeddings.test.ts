import { test, expect, mock } from "bun:test";
import { SHELL_HASH_V1, cosine, getEmbeddingProvider } from "../src/lib/embeddings";
import { evidenceChunkScore, termOccurs } from "../src/lib/retrieval";

test("shell-hash deterministic + normalized", async () => {
  const [a] = await SHELL_HASH_V1.embedMany(["hello world"]);
  const [b] = await SHELL_HASH_V1.embedMany(["hello world"]);
  expect(a).toEqual(b);
  expect(Math.sqrt(a.reduce((s, v) => s + v * v, 0))).toBeCloseTo(1, 5);
});

test("neural provider batches and validates shape", async () => {
  process.env.EMBEDDING_MODEL = "neural-api";
  process.env.EMBEDDING_API_URL = "http://mock/v1";
  process.env.EMBEDDING_NEURAL_MODEL = "m";
  process.env.EMBEDDING_NEURAL_DIM = "3";
  const g = globalThis as any;
  const orig = g.fetch;
  g.fetch = mock(
    async () =>
      new Response(
        JSON.stringify({
          data: [
            { index: 0, embedding: [1, 0, 0] },
            { index: 1, embedding: [0, 1, 0] },
          ],
        })
      )
  );
  const p = getEmbeddingProvider()!;
  const vecs = await p.embedMany(["a", "b"]);
  expect(vecs.length).toBe(2);
  expect(vecs[0].length).toBe(3);
  expect(cosine(vecs[0], vecs[1])).toBe(0);
  g.fetch = orig;
  process.env.EMBEDDING_MODEL = "shell-hash-v1";
});

test("dim mismatch cosine is 0, never NaN", () => {
  expect(cosine([1, 0], [1, 0, 0])).toBe(0);
});

test("evidence scoring ranks higher coverage above a title-term nudge", () => {
  const guide = evidenceChunkScore(0.25, 0.202, 1);
  const exact = evidenceChunkScore(0.5, 0.136, 0);
  expect(exact).toBeGreaterThan(guide);
});

test("evidence term matching rejects matches inside longer words", () => {
  expect(termOccurs("close a research thread", "search")).toBe(false);
  expect(termOccurs("use the vault search.", "search")).toBe(true);
  expect(termOccurs("vaults and notes", "vault")).toBe(true);
  expect(termOccurs("a vault of notes", "vault")).toBe(true);
  expect(termOccurs("the protocol requires it", "require")).toBe(true);
  expect(termOccurs("stores an exact offset", "offsets")).toBe(true);
});
