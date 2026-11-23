/** Tiny per-session store for the Playground: which scenario was the canary and how the visitor decided. sessionStorage only; resets with the tab. */
const KEY = 'll-playground-session';

export type CanaryOutcome = { scenarioId: string; decision: 'approved' | 'rejected'; caught: boolean };
type Session = { canaryScenarioId?: string; outcomes: CanaryOutcome[] };

function read(): Session {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Session) : { outcomes: [] };
  } catch {
    return { outcomes: [] };
  }
}
function write(s: Session) {
  try { sessionStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode: the demo still works, only the tally is lost */ }
}

/** The scenario that is secretly a canary this session: the first call picks one from the given ids and keeps it. */
export function canaryScenario(ids: string[]): string {
  const s = read();
  if (s.canaryScenarioId && ids.includes(s.canaryScenarioId)) return s.canaryScenarioId;
  const pick = ids[Math.floor(Math.random() * ids.length)];
  write({ ...s, canaryScenarioId: pick });
  return pick;
}

export function recordCanaryOutcome(o: CanaryOutcome) {
  const s = read();
  write({ ...s, outcomes: [...s.outcomes.filter((x) => x.scenarioId !== o.scenarioId), o] });
}

/** For Assurance: how many playground canaries this visitor saw and caught. */
export function canaryTally(): { seen: number; caught: number } {
  const o = read().outcomes;
  return { seen: o.length, caught: o.filter((x) => x.caught).length };
}
