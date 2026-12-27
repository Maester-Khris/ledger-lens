import { sha256HexSync } from '../../lib/hash';

/**
 * Registry extras: owner, hash prefix and retirement date for each model, prompt and calculator version.
 * State and "used by" are NOT stored here. The Registry page derives them from the workflow versions in
 * workflows.ts, so the two pages always agree on version labels.
 */
export type RegistryKind = 'Model' | 'Prompt' | 'Calculator';

export interface RegistryEntry {
  kind: RegistryKind;
  /** Exactly the string used in workflows.ts (modelId, promptVersion or calculatorVersion). */
  name: string;
  owner: string;
  /** First 12 hex characters of the sha256 of "kind:name" (illustrative fingerprint). */
  hashPrefix: string;
  /** ISO date. Past date: already retired. Future date: planned. Null: none planned. */
  retiresOn: string | null;
}

function entry(kind: RegistryKind, name: string, owner: string, retiresOn: string | null): RegistryEntry {
  return { kind, name, owner, hashPrefix: sha256HexSync(`${kind}:${name}`).slice(0, 12), retiresOn };
}

export const REGISTRY_ENTRIES: RegistryEntry[] = [
  entry('Model', 'extractor-sim-1', 'Platform owner', '2027-01-31'),
  entry('Model', 'extractor-sim-1.1', 'Platform owner', null),
  entry('Model', 'extractor-sim-2', 'Platform owner', null),
  entry('Prompt', 'p-2026-08', 'Platform owner', '2026-10-05'),
  entry('Prompt', 'p-2026-09', 'Platform owner', null),
  entry('Prompt', 'p-2026-10', 'Platform owner', '2027-01-31'),
  entry('Prompt', 'p-2026-11', 'Platform owner', null),
  entry('Calculator', 'calc-1.0.0', 'Billing Operations', '2026-10-05'),
  entry('Calculator', 'calc-1.0.2', 'Compliance Operations', '2027-01-31'),
  entry('Calculator', 'calc-1.1.0', 'Billing Operations', null),
  entry('Calculator', 'calc-1.2.0', 'Billing Operations', null),
];

export const PROMOTION_RULE =
  'A candidate is shadow-run over the historical decisions before it can be promoted.';
