/** Lane-owned API functions for the original five screens. */
import { getState } from '../data/store';
import type { Contract } from '../data/types';

/** The contract text behind an indexed document. `document_key` of a document is the id of its contract. */
export function contractForDocument(documentId: string): Contract | undefined {
  const s = getState();
  const key = s.documents.find((d) => d.id === documentId)?.document_key;
  return s.contracts.find((c) => c.id === key);
}
