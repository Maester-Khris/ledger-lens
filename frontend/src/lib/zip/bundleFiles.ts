/**
 * Files that go into an examiner export: manifest, one receipt file per chain in scope, proposals with their
 * dispositions, a recompute worksheet per proposal, and verify.mjs (a zero-dependency offline verifier).
 */
import { recompute } from '../../data/recompute';
import type { ExportScope, State } from '../../data/types';

// Mirrors canonicalize/hashInput in src/lib/hash/index.ts exactly: sorted keys, no whitespace, safe integers only.
const VERIFY_MJS = [
  "import { createHash } from 'node:crypto';",
  "import { existsSync, readdirSync, readFileSync } from 'node:fs';",
  "import { dirname, join } from 'node:path';",
  "import { fileURLToPath } from 'node:url';",
  '',
  "const GENESIS = '0'.repeat(64);",
  'const here = dirname(fileURLToPath(import.meta.url));',
  '',
  'function canonicalize(value) {',
  "  if (value === null) return 'null';",
  '  switch (typeof value) {',
  "    case 'string':",
  "    case 'boolean':",
  '      return JSON.stringify(value);',
  "    case 'number':",
  "      if (!Number.isSafeInteger(value)) throw new Error('not a safe integer: ' + value);",
  '      return String(value);',
  "    case 'object': {",
  "      if (Array.isArray(value)) return '[' + value.map(canonicalize).join(',') + ']';",
  '      const keys = Object.keys(value).sort();',
  "      return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalize(value[k])).join(',') + '}';",
  '    }',
  '    default:',
  "      throw new Error('unsupported value of type ' + typeof value);",
  '  }',
  '}',
  '',
  'function hashOf(r) {',
  '  const text = canonicalize({ chain: r.chain, id: r.id, seq: r.seq, body: r.body, prevHash: r.prevHash });',
  "  return createHash('sha256').update(text, 'utf8').digest('hex');",
  '}',
  '',
  "const dir = join(here, 'receipts');",
  "const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')).sort() : [];",
  'let total = 0;',
  'for (const file of files) {',
  "  const chain = JSON.parse(readFileSync(join(dir, file), 'utf8'));",
  '  let prev = GENESIS;',
  '  for (const r of chain) {',
  '    total++;',
  '    let intact = false;',
  '    try {',
  '      intact = r.prevHash === prev && hashOf(r) === r.hash;',
  '    } catch {',
  '      intact = false;',
  '    }',
  '    if (!intact) {',
  "      console.log('Broken at ' + r.id);",
  '      process.exit(1);',
  '    }',
  '    prev = r.hash;',
  '  }',
  '}',
  "console.log('Chain verified: ' + total + ' receipts in ' + files.length + ' chains');",
  'process.exit(0);',
  '',
].join('\n');

const json = (v: unknown) => JSON.stringify(v, null, 2) + '\n';

export function bundleFiles(state: State, scope: ExportScope): { path: string; content: string }[] {
  const chains = Object.keys(state.receipts).filter((c) => (scope.workflows as string[]).includes(c)).sort();
  const day = (iso: string) => iso.slice(0, 10);
  const proposals = state.proposals.filter(
    (p) => scope.workflows.includes(p.workflowId) && day(p.createdAt) >= scope.from && day(p.createdAt) <= scope.to,
  );

  const files: { path: string; content: string }[] = [];
  for (const c of chains) files.push({ path: `receipts/${c}.json`, content: json(state.receipts[c]) });
  files.push({
    path: 'proposals.json',
    content: json(
      proposals.map((p) => ({
        id: p.id, workflowId: p.workflowId, contractId: p.contractId, clientName: p.clientName, title: p.title,
        disposition: p.status, decidedBy: p.decidedBy ?? null, decidedAt: p.decidedAt ?? null, reason: p.reason ?? null,
        receiptId: p.receiptId ?? null, postingId: p.postingId ?? null, isCanary: p.isCanary,
      })),
    ),
  });
  for (const p of proposals) {
    const r = recompute(p.inputs);
    files.push({
      path: `worksheets/${p.id}.json`,
      content: json({
        proposalId: p.id, inputs: p.inputs, expectedCents: r.expectedCents, billedCents: r.billedCents,
        varianceCents: r.varianceCents, trace: r.trace, allocation: r.allocation ?? null,
      }),
    });
  }
  files.push({ path: 'verify.mjs', content: VERIFY_MJS });
  const manifest = {
    product: 'LedgerLens',
    scope,
    chains: chains.map((c) => ({ chain: c, receipts: state.receipts[c].length, head: state.receipts[c].at(-1)?.hash ?? '' })),
    files: [...files.map((f) => f.path), 'manifest.json'].sort(),
    verify: 'node verify.mjs',
  };
  return [{ path: 'manifest.json', content: json(manifest) }, ...files];
}
