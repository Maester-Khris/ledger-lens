/**
 * Scoped chat behaviours (seeded, nothing live): five answers that depend on whose data the user is working on.
 * Entitlement is applied first: a household outside the role's entitlement is refused before anything is retrieved,
 * and wide questions only ever consider the households the role can see. Typed questions match on close wording.
 * Figures come from the shared scope model (`householdTotals`, `householdsWithVarianceAbove`), never retyped here.
 */
import type { Citation } from '../../api';
import { CONTRACTS_ALL, docIdForContract } from '../contracts/history';
import { HOUSEHOLDS, ROLES, UNASSIGNED_DOCUMENTS, householdById, householdForDocument, householdTotals, householdsWithVarianceAbove, type Household, type RoleId } from '../scope';
import { usd } from '../recompute';
import type { State } from '../types';
import { answerLocally, CHAT_QUESTION_GROUPS, type LocalAnswer } from './chat-questions';

export interface ScopedContext { role: RoleId; householdId: string | null; visibleIds: string[]; state: State }
export interface QuickReply { label: string; householdId: string }
export interface ScopedAnswer {
  outcome: 'answer' | 'refused' | 'clarify';
  text: string;
  citations: Citation[];
  quickReplies?: QuickReply[];
  links?: { to: string; label: string }[];
}

const norm = (s: string): string => s.toLowerCase().replace(/\s+/g, ' ').trim();

/** The firm-wide question (Billing and Compliance only) shown as a suggestion. */
export const FIRM_QUESTIONS: string[] = ['Which households have a fee variance above $500 this quarter?'];

/** Close wordings of the nine workflow questions, mapped to the canonical text the scripted answers key on. */
const NINE: { id: string; pattern: RegExp }[] = [
  { id: 'wf2-exact', pattern: /unearned refund|exact (refund|amount)/ },
  { id: 'wf2-daycount', pattern: /day-?count|30\/360/ },
  { id: 'wf2-allowed', pattern: /pro-?rata|refund of prepaid|prepaid.*terminat/ },
  { id: 'wf1-blended', pattern: /blended (rate|fee)/ },
  { id: 'wf1-clause', pattern: /aggregation rule|household aggregation/ },
  { id: 'wf1-charged', pattern: /\b100 bps\b|charged .*bps/ },
  { id: 'wf3-tier', pattern: /which tier|tier applied/ },
  { id: 'wf3-spouse', pattern: /spouse/ },
  { id: 'wf3-zero', pattern: /rebate.*\bzero\b|\bzero\b.*rebate|why is the q1/ },
];
const CANONICAL = new Map(CHAT_QUESTION_GROUPS.flatMap((g) => g.questions).map((q) => [q.id, q.text]));

const UNASSIGNED_KEYWORDS: Record<string, RegExp> = {
  'un-001': /fee addendum|scanned addendum|scanned fee/,
  'un-002': /custodian statement|statement export/,
  'un-003': /amendment to (the )?advisory|unreadable/,
};

const roleLabel = (role: RoleId): string => ROLES.find((r) => r.id === role)!.label;

function mentioned(question: string): Household[] {
  const q = norm(question);
  return HOUSEHOLDS.filter((h) => q.includes(h.name.toLowerCase()) || new RegExp(`\\b${h.shortName.toLowerCase()}\\b`).test(q));
}

function governingLaw(h: Household): ScopedAnswer | null {
  const c = CONTRACTS_ALL.find((x) => x.id === h.contractId);
  if (!c) return null;
  for (const page of c.pages) {
    const para = page.paragraphs.find((p) => /governing law/i.test(p.heading ?? ''));
    if (para) {
      return {
        outcome: 'answer',
        text: `The ${h.name} agreement says: ${para.text}`,
        citations: [{ id: `cit-s-${c.id}-${para.id}`, kind: 'element', document_id: docIdForContract(c.id), document_title: c.title, version: 1, page: page.number, section: para.heading, quote: para.text }],
      };
    }
  }
  return null;
}

function wideVariance(ctx: ScopedContext): ScopedAnswer {
  const firmWide = ROLES.find((r) => r.id === ctx.role)!.firmWide;
  if (!firmWide) {
    return {
      outcome: 'refused',
      text: `Firm-wide fee variance lists are for the Billing and Compliance roles. Your ${roleLabel(ctx.role)} role covers ${ctx.visibleIds.length} households. Ask about one of them.`,
      citations: [],
    };
  }
  if (ctx.householdId) {
    return {
      outcome: 'refused',
      text: `This question covers every household, but the scope is set to ${householdById(ctx.householdId)!.name}. Change the scope to all households to ask it.`,
      citations: [],
    };
  }
  const rows = householdsWithVarianceAbove(ctx.state, 50_000).filter((h) => ctx.visibleIds.includes(h.id));
  const lines = rows.map((h) => `- ${h.name}: ${usd(householdTotals(ctx.state, h.id).openVarianceCents)} open fee variance`);
  return {
    outcome: 'answer',
    text: [
      rows.length ? `${rows.length} of ${ctx.visibleIds.length} households have an open fee variance above $500 this quarter.` : `No household has an open fee variance above $500 this quarter.`,
      '', ...lines,
      '', `Drawn from all ${ctx.visibleIds.length} households you can access. Code computed each amount from the open proposals; the assistant did not.`,
    ].join('\n'),
    citations: [],
    links: rows.length ? [{ to: '/review', label: 'Open the sign-off queue' }] : undefined,
  };
}

/** Does a scripted workflow answer belong to the selected household? A mismatch says so instead of answering for someone else. */
function guardWorkflow(local: LocalAnswer, selected: Household | undefined): ScopedAnswer {
  if (local.outcome === 'answer' && selected) {
    const owners = new Set(local.citations.map((c) => (c.document_id ? householdForDocument(c.document_id)?.id : undefined)).filter(Boolean));
    if (owners.size > 0 && !owners.has(selected.id)) {
      const other = householdById([...owners][0] as string)!;
      return {
        outcome: 'refused',
        text: `The worked example for this question is seeded for ${other.name}, not ${selected.name}. Switch the scope to ${other.name} to see it.`,
        citations: [],
        quickReplies: [{ label: other.name, householdId: other.id }],
      };
    }
  }
  return { outcome: local.outcome, text: local.text, citations: local.citations };
}

/**
 * Returns a scoped answer, or null so the screen falls through to the existing scripted answers and the store's chat.
 * Order: entitlement, unassigned documents, ambiguous names, wide questions, then household questions.
 */
export function answerScoped(question: string, ctx: ScopedContext): ScopedAnswer | null {
  const q = norm(question);
  const selected = householdById(ctx.householdId);
  const named = mentioned(question);

  // 1. Entitlement first: nothing about a household outside the role's view is retrieved or answered.
  const denied = named.find((h) => !ctx.visibleIds.includes(h.id));
  if (denied) {
    return { outcome: 'refused', text: `You don't have access to the ${denied.name} household. Ask your Billing or Compliance contact.`, citations: [] };
  }

  // 2. A document with no household cannot be used until someone assigns it.
  const un = UNASSIGNED_DOCUMENTS.find((d) => UNASSIGNED_KEYWORDS[d.id]?.test(q));
  if (un) {
    const suggestions = un.suggestions.filter((s) => ctx.visibleIds.includes(s.householdId)).map((s) => `- ${householdById(s.householdId)!.name}: ${s.reason}`);
    return {
      outcome: 'refused',
      text: [
        `"${un.title}" is unassigned. No household is recorded for it, so I cannot use it to answer until someone assigns it to a household.`,
        ...(suggestions.length ? ['', 'Suggested households:', ...suggestions] : []),
      ].join('\n'),
      citations: [],
      links: [{ to: '/documents', label: 'Assign it on Documents' }],
    };
  }

  // 3. Wide questions: only the households the role can see are considered.
  if (/fee variance/.test(q) && /(above|over|more than|exceed)/.test(q) && /\$\s?\d/.test(q)) return wideVariance(ctx);

  // 4. A name that matches more than one household asks before answering.
  if (!selected && named.length === 0 && /family trust/.test(q)) {
    const matches = HOUSEHOLDS.filter((h) => ctx.visibleIds.includes(h.id) && /family trust/i.test(h.name));
    if (matches.length > 1) {
      return {
        outcome: 'clarify',
        text: `Two households match 'family trust': ${matches.map((h) => h.name).join(', ')}. Which one?`,
        citations: [],
        quickReplies: matches.map((h) => ({ label: h.name, householdId: h.id })),
      };
    }
    if (matches.length === 1) {
      return /governing law|governs|law/.test(q) ? governingLaw(matches[0]) : null;
    }
  }

  // 5. A named household that is not the selected one: say so and offer the switch.
  const subject = named[0] ?? selected;
  if (selected && named.length > 0 && !named.some((h) => h.id === selected.id)) {
    return {
      outcome: 'clarify',
      text: `This question is about ${named[0].name}, but the scope is ${selected.name}. Switch the scope to ${named[0].name}?`,
      citations: [],
      quickReplies: [{ label: named[0].name, householdId: named[0].id }],
    };
  }

  // 6. Household questions, typed in close wording.
  if (subject && /governing law|what law|which law|governed by/.test(q)) {
    const law = governingLaw(subject);
    if (law) return law;
  }
  const hit = NINE.find((n) => n.pattern.test(q));
  if (hit) {
    const local = answerLocally(CANONICAL.get(hit.id) as string);
    if (local) return guardWorkflow(local, subject);
  }
  return null;
}

/** What the demo can answer, shown when nothing matched. */
export function demoCanAnswer(role: RoleId, householdSelected: boolean): string[] {
  const firmWide = ROLES.find((r) => r.id === role)!.firmWide;
  return [...(householdSelected || !firmWide ? [...CANONICAL.values()] : []), ...(firmWide ? FIRM_QUESTIONS : [])];
}
