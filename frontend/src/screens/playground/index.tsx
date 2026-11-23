import { useMemo, useState } from 'react';
import { canaryScenario } from '../../lib/playgroundSession';
import { WorkflowTag } from '../../components/WorkflowTag';
import { AmendmentPanel, CanaryDecision, SeededPanel } from './Bonuses';
import { ChatPanel } from './ChatPanel';
import { ReceiptPanel } from './ReceiptPanel';
import { StepStrip } from './StepStrip';
import { DataView, DocumentView, EventView, GateView, RecomputeView, SignoffView, WritebackView } from './StepViews';
import { scenarios } from './scenarios';
import type { Scenario, ScenarioStep } from './types';
import './Playground.css';

export function Playground() {
  const [id, setId] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [decisions, setDecisions] = useState<Record<string, 'approved' | 'rejected'>>({});
  const canaryId = useMemo(() => canaryScenario(scenarios.filter((s) => s.canary).map((s) => s.id)), []);

  const scenario: Scenario | undefined = scenarios.find((s) => s.id === id);
  const isCanary = !!scenario && scenario.id === canaryId && !!scenario.canary;
  const step: ScenarioStep | undefined = scenario?.steps[index];

  function pickScenario(s: Scenario) { setId(s.id); setIndex(0); }

  function renderStep(sc: Scenario, st: ScenarioStep) {
    const canary = isCanary ? sc.canary : undefined;
    switch (st.kind) {
      case 'event': return <EventView s={st} />;
      case 'data': return <DataView s={st} />;
      case 'document': return <DocumentView s={st} />;
      case 'recompute': return <RecomputeView s={st} wrong={canary ? { trace: canary.wrongTrace, varianceCents: canary.wrongVarianceCents } : undefined} />;
      case 'gate': return <GateView s={st} />;
      case 'signoff':
        return (
          <SignoffView s={st}>
            <CanaryDecision scenario={sc} canary={canary} decision={decisions[sc.id]} onDecide={(d) => setDecisions((m) => ({ ...m, [sc.id]: d }))} />
          </SignoffView>
        );
      case 'writeback': return <WritebackView s={st} />;
      case 'receipt': {
        const override = canary && 'variance_cents' in st.body ? { variance_cents: canary.wrongVarianceCents } : undefined;
        return <ReceiptPanel step={st} bodyOverride={override} />;
      }
    }
  }

  return (
    <div className="pg">
      <div className="app-page-header">
        <div className="app-page-header-copy">
          <h1 className="page-title">Run a governed decision</h1>
          <p className="page-subtitle">
            Pick a scenario and walk it one step at a time. The AI proposes, code computes, a person signs, and a receipt seals the result. No login. Seeded demo data. Nothing here is processed live.
          </p>
        </div>
      </div>

      <section className="pg-picker" aria-label="Choose a scenario">
        {scenarios.map((s) => (
          <button
            key={s.id}
            type="button"
            className={`pg-scn${s.id === id ? ' pg-scn--on' : ''}`}
            data-testid={`scenario-${s.id}`}
            aria-pressed={s.id === id}
            onClick={() => pickScenario(s)}
          >
            <span className="pg-scn__tag">
              {s.workflowId ? <WorkflowTag id={s.workflowId} full /> : <span className="badge badge--danger">Blocked</span>}
            </span>
            <strong>{s.label}</strong>
            <span className="pg-muted">{s.trigger}</span>
          </button>
        ))}
      </section>

      {!scenario || !step ? (
        <div className="pg-empty card"><div className="card-body">Choose a scenario above to start. Four are ready, and one of them never reaches the books.</div></div>
      ) : (
        <>
          <p className="pg-summary">{scenario.summary}</p>
          <StepStrip steps={scenario.steps} index={index} blocked={scenario.id === 'blocked'} onIndex={setIndex} />
          <section className="card pg-card pg-panel" data-testid="step-panel" aria-live="polite" key={`${scenario.id}-${step.id}`}>
            <div className="card-body">
              <div className="pg-panel__head">
                <span className="eyebrow">Step {index + 1}</span>
                <h2 className="pg-panel__title">{step.title}</h2>
              </div>
              <p className="pg-explain">{step.explain}</p>
              {renderStep(scenario, step)}
            </div>
          </section>
          <ChatPanel key={scenario.id} turns={scenario.chat} />
          {scenario.amendment ? <AmendmentPanel a={scenario.amendment} /> : null}
        </>
      )}
      <SeededPanel />
    </div>
  );
}
