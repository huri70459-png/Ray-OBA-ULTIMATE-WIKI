// Obsidian Shell — Phase 2 embedding baseline (blueprint v1.2 §9.4, fixes F4).
//
// shell-hash-v1: a deterministic hashed-vector embedding, 256 dimensions,
// L2-normalized, derived from character 4-grams plus term frequency, computed
// in pure JS with zero dependencies. It is deliberately wrapped in a
// provider-flagged interface so a neural embedding model can drop in later
// behind the same contract (same rows in NoteVector, same cosine calls) —
// and so the hybrid retriever can detect "provider unavailable" and degrade
// to keyword-only with an explicit UI badge (never silently).
//
// This module is intentionally free of server-only imports and '@/...' path
// aliases: the committed verify suites probe it standalone under bun.

export const EMBEDDING_MODEL_TAG = "shell-hash-v1";
export const EMBEDDING_DIM = 256;

/** An embedding provider: tag identifies the model in NoteVector rows. */
export interface EmbeddingProvider {
  tag: string;
  dim: number;
  embedMany(texts: string[]): Promise<number[][]>;
  embed?(text: string): number[];
}

/** FNV-1a 32-bit hash — fast, deterministic, well-spread for short strings. */
function fnv1a(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    // h *= 0x01000193 without losing precision (32-bit multiply via Math.imul)
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function tokenize(text: string): string[] {
  return text.toLowerCase().match(/[a-z0-9\u4e00-\u9fff]+/g) ?? [];
}

/** Normalize for hashing: collapse whitespace, lowercase. */
function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * Hash one token into a (bin, sign) pair. The sign comes from a second
 * independent hash so that colliding tokens don't systematically reinforce
 * each other in the same direction.
 */
function hashToken(token: string, salt: string): { bin: number; sign: number } {
  const h = fnv1a(salt + "|" + token);
  const bin = h % EMBEDDING_DIM;
  const sign = (h >>> 16) & 1 ? 1 : -1;
  return { bin, sign };
}

/**
 * The shell-hash-v1 embedding.
 *
 * Signals (all deterministic):
 *  - term frequency: each word token contributes weight w_tf = 1 + ln(tf)
 *  - character 4-grams: each gram of the normalized text contributes a
 *    smaller weight (0.35), which gives fuzzy robustness to inflection,
 *    typos and word-order ("semantic-ish" overlap without a neural model)
 *  - a light position boost: tokens appearing in the first ~200 chars
 *    (titles / lead paragraphs) count 1.5x, mirroring how titles dominate
 *    relevance in a note vault
 * Everything lands in a 256-bin vector that is L2-normalized at the end.
 */
function embedShellHashV1(text: string): number[] {
  const vec = new Float64Array(EMBEDDING_DIM);
  const norm = normalize(text);
  if (!norm) return Array.from(vec);

  // ---- term frequency with sublinear scaling + lead-position boost
  const tokens = tokenize(norm);
  const tf = new Map<string, number>();
  let idx = 0;
  for (const tok of tokens) {
    tf.set(tok, (tf.get(tok) ?? 0) + 1);
    idx++;
  }
  const leadEnd = Math.min(tokens.length, 36); // ~first 200 chars of prose
  for (const [tok, count] of tf) {
    const firstPos = norm.indexOf(tok);
    const lead = firstPos >= 0 && firstPos < 200;
    const w = (1 + Math.log(count)) * (lead ? 1.5 : 1);
    const { bin, sign } = hashToken(tok, "w");
    vec[bin] += sign * w;
  }
  void leadEnd;

  // ---- character 4-grams of the whole normalized text
  for (let i = 0; i + 4 <= norm.length; i++) {
    const gram = norm.slice(i, i + 4);
    const { bin, sign } = hashToken(gram, "g");
    vec[bin] += sign * 0.35;
  }

  // ---- L2 normalize
  let sum = 0;
  for (let i = 0; i < EMBEDDING_DIM; i++) sum += vec[i] * vec[i];
  const norm2 = Math.sqrt(sum);
  if (norm2 === 0) return Array.from(vec);
  const out = new Array<number>(EMBEDDING_DIM);
  for (let i = 0; i < EMBEDDING_DIM; i++) out[i] = vec[i] / norm2;
  return out;
}

/** The shell-hash-v1 provider instance. */
export const SHELL_HASH_V1: EmbeddingProvider = {
  tag: EMBEDDING_MODEL_TAG,
  dim: EMBEDDING_DIM,
  async embedMany(texts) {
    return texts.map(embedShellHashV1);
  },
  embed: embedShellHashV1,
};

export function neuralProvider(): EmbeddingProvider | null {
  const base = process.env.EMBEDDING_API_URL;
  const model = process.env.EMBEDDING_NEURAL_MODEL;
  const dim = Number(process.env.EMBEDDING_NEURAL_DIM ?? 0);
  if (!base || !model || !dim) return null;
  const l2 = (v: number[]) => {
    let s = 0;
    for (const x of v) s += x * x;
    const n = Math.sqrt(s);
    return n ? v.map((x) => x / n) : v;
  };
  return {
    tag: `neural:${model}`,
    dim,
    async embedMany(texts) {
      const out: number[][] = [];
      for (let i = 0; i < texts.length; i += 64) {
        const batch = texts.slice(i, i + 64).map((t) => t.slice(0, 8000));
        const res = await fetch(base.replace(/\/$/, "") + "/embeddings", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...(process.env.EMBEDDING_API_KEY
              ? { authorization: `Bearer ${process.env.EMBEDDING_API_KEY}` }
              : {}),
          },
          body: JSON.stringify({ model, input: batch }),
          signal: AbortSignal.timeout(30_000),
        });
        if (!res.ok) throw new Error(`embedding-api-${res.status}`);
        const json: any = await res.json();
        const rows = (json.data ?? [])
          .sort((a: any, b: any) => a.index - b.index)
          .map((d: any) => d.embedding as number[]);
        if (rows.length !== batch.length || rows.some((r: number[]) => r.length !== dim)) {
          throw new Error("embedding-shape-mismatch");
        }
        out.push(...rows.map((r: number[]) => l2(r)));
      }
      return out;
    },
  };
}

/**
 * Resolve the active embedding provider.
 * Returns null when embeddings are disabled (env EMBEDDINGS_ENABLED=false) —
 * callers must treat that as "provider unavailable": hybrid mode degrades to
 * keyword-only and surfaces a degraded badge, never a silent mode switch.
 * EMBEDDING_MODEL is the forward slot for a neural provider: when it names
 * something other than shell-hash-v1, the provider registry below decides.
 */
export function getEmbeddingProvider(): EmbeddingProvider | null {
  if ((process.env.EMBEDDINGS_ENABLED ?? "true").toLowerCase() === "false") {
    return null;
  }
  const wanted = (process.env.EMBEDDING_MODEL ?? EMBEDDING_MODEL_TAG).toLowerCase();
  // registry: today only the deterministic baseline; neural providers land here
  const registry: Record<string, EmbeddingProvider | null> = {
    [EMBEDDING_MODEL_TAG]: SHELL_HASH_V1,
    "neural-api": neuralProvider(),
  };
  return registry[wanted] ?? null;
}

/** Cosine similarity of two equal-length vectors. */
export function cosine(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;
  const n = a.length;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}
