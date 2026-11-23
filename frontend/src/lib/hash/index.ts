/**
 * Canonical serialization + SHA-256 hash chain for posting receipts.
 * The rules here are mirrored by the exported offline verifier (verify.mjs), so keep them simple:
 *   hash = sha256( canonicalize({ chain, id, seq, body, prevHash }) )
 * canonicalize sorts object keys, emits no whitespace, and refuses anything that is not a safe integer,
 * string, boolean, null, array or plain object. That is what keeps a stray float from silently changing a hash.
 */

export const GENESIS_HASH = '0'.repeat(64);

export type Receipt = {
  id: string;
  chain: string;
  seq: number;
  body: Record<string, unknown>;
  prevHash: string;
  hash: string;
};

export function canonicalize(value: unknown): string {
  if (value === null) return 'null';
  switch (typeof value) {
    case 'string':
    case 'boolean':
      return JSON.stringify(value);
    case 'number':
      if (!Number.isSafeInteger(value)) throw new Error(`canonicalize: ${value} is not a safe integer (use integer cents)`);
      return String(value);
    case 'object': {
      if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
      const obj = value as Record<string, unknown>;
      const keys = Object.keys(obj).sort();
      return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalize(obj[k])}`).join(',')}}`;
    }
    default:
      throw new Error(`canonicalize: unsupported value of type ${typeof value}`);
  }
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function hashInput(r: Pick<Receipt, 'chain' | 'id' | 'seq' | 'body' | 'prevHash'>): string {
  return canonicalize({ chain: r.chain, id: r.id, seq: r.seq, body: r.body, prevHash: r.prevHash });
}

/** Returns a new chain with one receipt appended; the input array is never mutated. */
export async function appendReceipt(
  chain: Receipt[],
  chainName: string,
  id: string,
  body: Record<string, unknown>,
): Promise<Receipt[]> {
  const prev = chain[chain.length - 1];
  const draft = { chain: chainName, id, seq: (prev?.seq ?? 0) + 1, body, prevHash: prev?.hash ?? GENESIS_HASH };
  return [...chain, { ...draft, hash: await sha256Hex(hashInput(draft)) }];
}

/** Recomputes every hash and link. `checked` counts receipts examined, including the broken one. */
export async function verifyChain(chain: Receipt[]): Promise<{ ok: boolean; checked: number; brokenAt?: string }> {
  let prevHash = GENESIS_HASH;
  let checked = 0;
  for (const r of chain) {
    checked++;
    const linked = r.prevHash === prevHash;
    const intact = linked && (await sha256Hex(hashInput(r))) === r.hash;
    if (!intact) return { ok: false, checked, brokenAt: r.id };
    prevHash = r.hash;
  }
  return { ok: true, checked };
}

// --- synchronous SHA-256 so seed data can build its chains at module load (WebCrypto is async-only) ---
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01,
  0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc,
  0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08,
  0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function sha256HexSync(text: string): string {
  const data = new TextEncoder().encode(text);
  const blocks = ((data.length + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(blocks);
  buf.set(data);
  buf[data.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(blocks - 8, Math.floor((data.length * 8) / 2 ** 32));
  view.setUint32(blocks - 4, (data.length * 8) >>> 0);
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < blocks; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
  return Array.from(h, (x) => x.toString(16).padStart(8, '0')).join('');
}

/** Builds a whole chain synchronously from drafts. For seed data; runtime code uses appendReceipt. */
export function buildChain(chainName: string, drafts: { id: string; body: Record<string, unknown> }[], startFrom: Receipt[] = []): Receipt[] {
  const chain = [...startFrom];
  for (const d of drafts) {
    const prev = chain[chain.length - 1];
    const draft = { chain: chainName, id: d.id, seq: (prev?.seq ?? 0) + 1, body: d.body, prevHash: prev?.hash ?? GENESIS_HASH };
    chain.push({ ...draft, hash: sha256HexSync(hashInput(draft)) });
  }
  return chain;
}
