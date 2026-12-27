import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { SparkleIcon } from '../components/Icons';
import { Markdown } from '../components/Markdown';
import { ApprovalCard } from '../components/ApprovalCard';
import { BusyError, ChatScopeError, type ChatEvent, type Citation, type ToolInvocationDto, type DocumentSummary, type UnvalidatedDto, type TurnScope, listDocuments, streamChat, listToolInvocations } from '../api';
import { DocumentCards } from '../components/workspace/DocumentCards';
import { ScopeChip } from '../components/workspace/ScopeChip';
import { DocumentPanel, type PanelTab } from '../components/workspace/DocumentPanel';
import { ContractProfile } from '../components/workspace/ContractProfile';
import { BillingReconciliation } from '../components/workspace/BillingReconciliation';
import { AuditLog } from '../components/workspace/AuditLog';
import { LedgerTimeline } from '../components/workspace/LedgerTimeline';
import { UnvalidatedNotice } from '../components/workspace/UnvalidatedNotice';
import { DocumentViewer } from '../components/DocumentViewer';
import { AccessBar } from '../components/workspace/AccessBar';
import { searchedFooter } from '../lib/chatScope';
import { loadSession } from '../lib/session';
import { busyMessage, isWaiting, nextBusyStep } from '../lib/busy';
import { startersFor } from '../lib/starters';
import { citationTarget, type ViewerTarget } from '../lib/viewer';
import { FeedbackControl } from '../components/FeedbackControl';
import '../components/workspace/Workspace.css';
import './Chat.css';

interface AssistantHeadProps {
  label: string;
  variant: 'neutral' | 'accent' | 'warning';
  detail?: string;
}

function AssistantHead({ label, variant, detail }: AssistantHeadProps) {
  const badgeTone = variant === 'accent' ? 'badge--ok' : variant === 'warning' ? 'badge--warn' : 'badge--neutral';
  return (
    <div className="chat-assistant-head">
      <SparkleIcon size={15} className="chat-sparkle" />
      <span className={`badge ${badgeTone} badge--pill chat-badge-upper`}>
        <span className="badge-dot" aria-hidden="true" />
        <span>{label}</span>
      </span>
      {detail && <span className="badge badge--neutral">{detail}</span>}
    </div>
  );
}

type Turn = {
  question: string;
  step: string | null;
  notice?: string | null;
  outcome: 'pending' | 'answer' | 'refused' | 'clarify' | 'error';
  text: string;
  citations: Citation[];
  unvalidated: UnvalidatedDto[];
  turnId: string | null;
  scope?: TurnScope;
};

interface CitationCardProps {
  citation: Citation;
  onOpen(target: ViewerTarget): void;
}

function CitationCard({ citation, onOpen }: CitationCardProps) {
  const target = citationTarget(citation);
  return (
    <div className="chat-citation-card">
      <div className="chat-citation-head">
        {citation.kind === 'system' ? (
          <span className="chat-why-doc">System · {citation.source}</span>
        ) : (
          <span className="chat-why-doc">{citation.document_title ?? citation.tool}</span>
        )}
        {citation.page !== undefined && (
          <span className="mono chat-citation-loc">
            v{citation.version} · p.{citation.page}
            {citation.section ? ` · ${citation.section}` : ''}
          </span>
        )}
      </div>
      {citation.quote && <blockquote className="clause-box">{citation.quote}</blockquote>}
      {citation.detail && <blockquote className="clause-box">{citation.detail}</blockquote>}
      <div className="chat-citation-foot">
        <span className="mono chat-citation-id">{citation.id}</span>
        {target && (
          <button type="button" className="chat-citation-link" onClick={() => onOpen(target)}>
            Open page →
          </button>
        )}
      </div>
    </div>
  );
}

function newSessionId(): string {
  return `ses_${crypto.randomUUID().slice(0, 8)}`;
}

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function indexedLabel(count: number | null): string {
  if (count === null) return 'Indexed contracts';
  return `${count} indexed contract${count === 1 ? '' : 's'}`;
}

export function Chat() {
  const [searchParams] = useSearchParams();
  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [scopeId, setScopeId] = useState<string | null>(searchParams.get('document'));
  const [cardsOpen, setCardsOpen] = useState(true);
  const [panelOpen, setPanelOpen] = useState(false);
  const scoped = documents.find((d) => d.id === scopeId) ?? null;
  const starters = startersFor(documents, scopeId);
  const [inputValue, setInputValue] = useState('');
  const [sessionId, setSessionId] = useState(newSessionId);
  const [auditKey, setAuditKey] = useState(0);
  const [ledgerKey, setLedgerKey] = useState(0);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [indexedCount, setIndexedCount] = useState<number | null>(null);
  const [viewer, setViewer] = useState<ViewerTarget | null>(null);
  const [householdId, setHouseholdId] = useState<string | null>(null);

  const tabs: PanelTab[] = [
    ...(scopeId ? [
      {
        id: 'profile',
        label: 'Profile',
        content: (
          <ContractProfile
            documentId={scopeId}
            onOpenPage={(id, version, page) => setViewer({ documentId: id, version, page, title: scoped?.title ?? 'Document' })}
          />
        ),
      },
      { id: 'billing', label: 'Billing reconciliation', content: <BillingReconciliation documentId={scopeId} /> },
      { id: 'ledger', label: 'Ledger', content: <LedgerTimeline documentId={scopeId} refreshKey={ledgerKey} /> },
    ] : []),
    { id: 'audit', label: 'Audit trail', content: <AuditLog sessionId={sessionId} refreshKey={auditKey} /> },
  ];

  const [approvals, setApprovals] = useState<ToolInvocationDto[]>([]);

  const startConversation = (nextScope: string | null) => {
    setScopeId(nextScope);
    setSessionId(newSessionId());
    setTurns([]);
    setApprovals([]);
    setCardsOpen(true);
  };

  const refreshApprovals = useCallback((session: string) => {
    listToolInvocations({ limit: 50 })
      .then((rows) => setApprovals(rows.filter((row) => row.session_id === session && row.approval_required)))
      .catch(() => setApprovals([]));
  }, []);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [busyUntil, setBusyUntil] = useState<number | null>(null);
  const [now, setNow] = useState<number>(() => Date.now());
  const busy = isWaiting(turns.some((t) => t.outcome === 'pending'), busyUntil, now);

  useEffect(() => {
    if (busyUntil === null) return;
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= busyUntil) setBusyUntil(null);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [busyUntil]);

  useEffect(() => {
    listDocuments()
      .then((docs) => { setDocuments(docs); setIndexedCount(docs.filter((d) => d.status === 'ready').length); })
      .catch(() => setIndexedCount(null));
  }, []);

  useEffect(() => {
    const scroller = scrollRef.current;
    scroller?.scrollTo({ top: scroller.scrollHeight, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }, [turns]);

  const updateLast = (patch: Partial<Turn>) =>
    setTurns((all) => all.map((t, i) => (i === all.length - 1 ? { ...t, ...patch } : t)));

  const ask = async (question: string) => {
    if (!question.trim() || busy) return;
    setInputValue('');
    setCardsOpen(false);
    setTurns((all) => [...all, { question, step: null, notice: null, outcome: 'pending', text: '', citations: [], unvalidated: [], turnId: null }]);
    const onEvent = (event: ChatEvent) => {
      if (event.type === 'progress') updateLast({ step: event.data.step });
      else if (event.type === 'unvalidated') setTurns((all) => all.map((t, i) => (i === all.length - 1 ? { ...t, unvalidated: [...t.unvalidated, event.data] } : t)));
      else if (event.type === 'error') updateLast({ outcome: 'error', text: event.data.text });
      else updateLast({ outcome: event.type, text: event.data.text, citations: event.data.citations, turnId: event.data.turn_id, scope: event.data.scope });
    };
    try {
      for (let attempt = 0; ; attempt += 1) {
        try {
          await streamChat(sessionId, question, onEvent, { documentId: scopeId ?? undefined, householdId: householdId ?? undefined });
          break;
        } catch (error) {
          if (error instanceof BusyError) {
            const step = nextBusyStep(error.retryAfterSeconds, attempt);
            const current = Date.now();
            const until = current + step.waitMs;
            setNow(current);
            setBusyUntil(until);
            if (step.kind === 'retry') {
              updateLast({ notice: busyMessage(until, current) });
              await new Promise((resolve) => setTimeout(resolve, step.waitMs));
              updateLast({ notice: null });
              continue;
            }
            updateLast({ notice: null, outcome: 'error', text: busyMessage(until, current) });
            break;
          }
          if (error instanceof ChatScopeError) {
            if (error.kind === 'household-gone') setHouseholdId(null);
            setSessionId(newSessionId());
            setInputValue(question);
            updateLast({ outcome: 'error', text: error.kind === 'rebind'
              ? 'This conversation belonged to a different scope. A new session is ready: send your message again.'
              : 'That household is no longer available. Scope is back to all households: send your message again.' });
            break;
          }
          updateLast({ outcome: 'error', text: error instanceof Error ? error.message : 'Chat failed' });
          break;
        }
      }
    } finally {
      inputRef.current?.focus();
      refreshApprovals(sessionId);
      setAuditKey((k) => k + 1);
    }
  };

  return (
    <>
      <div className="app-page-header">
        <div className="app-page-header-copy">
          <h1 className="page-title">Ask your contracts</h1>
          <div className="chat-header-meta">
            <Link to="/documents" className="badge badge--ok badge--pill chat-badge-upper">
              <span className="badge-dot" aria-hidden="true" />
              <span>{indexedLabel(indexedCount)}</span>
            </Link>
            <span className="session-chip">session {sessionId}</span>
          </div>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => startConversation(scopeId)}
        >
          + New session
        </button>
      </div>

      <div className="chat-workspace">
        <div className="chat-main">
          <form
            className="chat-composer-card"
            onSubmit={(event) => {
              event.preventDefault();
              void ask(inputValue);
            }}
          >
            <div className="chat-composer-row">
              <input
                ref={inputRef}
                type="text"
                className="chat-composer-input"
                data-testid="chat-input"
                placeholder="Ask about your indexed contracts…"
                aria-label="Ask about your indexed contracts"
                value={inputValue}
                onChange={(event) => setInputValue(event.target.value)}
              />
              <button
                type="submit"
                className="btn btn-primary chat-send-btn"
                data-testid="chat-send"
                aria-label="Send message"
                disabled={busy || !inputValue.trim()}
              >
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M8 12.5V3.5M4.5 7L8 3.5 11.5 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>
            <p className="chat-composer-footnote">
              Every number in an answer traces to the page it's cited from, checked before you see it - and the
              assistant says so when it can't find one.
            </p>
          </form>

          <AccessBar householdId={householdId} onHouseholdChange={(id) => { setHouseholdId(id); startConversation(null); }} />

          {!cardsOpen && (
            <ScopeChip
              title={scoped?.title ?? null}
              onOpen={() => { setCardsOpen(true); setPanelOpen(true); }}
              onClear={() => startConversation(null)}
            />
          )}

          {turns.length > 0 && (
            <section className="chat-section chat-thread" ref={scrollRef}>
              {turns.map((turn, index) => (
                <div className="chat-exchange" key={index}>
                  <div className="chat-turn chat-turn--user">
                    <div className="chat-bubble-user">{turn.question}</div>
                  </div>
                  <div
                    className="card chat-turn chat-turn--assistant"
                    aria-live="polite"
                    data-testid={turn.outcome === 'pending' ? undefined : 'chat-answer'}
                  >
                    {turn.outcome === 'pending' && (
                      <AssistantHead
                        label={turn.notice && busyUntil !== null ? busyMessage(busyUntil, now) : (turn.notice ?? turn.step ?? 'thinking')}
                        variant="accent"
                      />
                    )}
                    {turn.unvalidated.map((notice, i) => (
                      <div key={i} className="chat-unvalidated">
                        <UnvalidatedNotice notice={notice} />
                      </div>
                    ))}
                    {turn.outcome === 'answer' && (
                      <>
                        <AssistantHead label="Answer" variant="neutral" detail={`${turn.citations.length} citation(s)`} />
                        <Markdown className="chat-prose" text={turn.text} />
                        {turn.citations.length > 0 && (
                          <div className="chat-citations">
                            {turn.citations.map((c) => (
                              <CitationCard key={c.id} citation={c} onOpen={setViewer} />
                            ))}
                          </div>
                        )}
                      </>
                    )}
                    {turn.outcome === 'clarify' && (
                      <>
                        <AssistantHead label="Clarifying question" variant="neutral" />
                        <Markdown className="chat-prose" text={turn.text} />
                      </>
                    )}
                    {(turn.outcome === 'refused' || turn.outcome === 'error') && (
                      <>
                        <AssistantHead label={turn.outcome === 'refused' ? 'No answer' : 'Error'} variant="warning" />
                        <Markdown className="chat-prose" text={turn.text} />
                        {turn.citations.length > 0 && (
                          <div className="chat-citations">
                            {turn.citations.map((c) => (
                              <CitationCard key={c.id} citation={c} onOpen={setViewer} />
                            ))}
                          </div>
                        )}
                      </>
                    )}
                    {turn.turnId && <FeedbackControl key={turn.turnId} turnId={turn.turnId} />}
                    {searchedFooter(turn.scope, loadSession() !== null) && (
                      <p className="chat-composer-footnote" data-testid="chat-searched">{searchedFooter(turn.scope, loadSession() !== null)}</p>
                    )}
                  </div>
                </div>
              ))}
            </section>
          )}

          {turns.length === 0 && starters.length > 0 && (
            <section className="chat-section">
              <h2 className="section-heading">Suggested questions</h2>
              <div className="prompt-chips">
                {starters.map((question) => (
                  <button type="button" className="prompt-chip" key={question} onClick={() => void ask(question)}>
                    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                      <path d="M3.5 8h9M9 4.5L12.5 8 9 11.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <span>{question}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {approvals.length > 0 && (
            <section className="chat-section">
              <h2 className="section-heading">Correction proposed in this session</h2>
              <div className="chat-proposal-list">
                {approvals.map((invocation) => (
                  <ApprovalCard
                    key={invocation.id}
                    invocation={invocation}
                    onDecided={() => { refreshApprovals(sessionId); setLedgerKey((k) => k + 1); setAuditKey((k) => k + 1); }}
                  />
                ))}
              </div>
            </section>
          )}

          {cardsOpen && (
            <section className="chat-section">
              <DocumentCards documents={documents} selectedId={scopeId} onSelect={(id) => id !== scopeId && startConversation(id)} />
            </section>
          )}
        </div>

        {(panelOpen || window.matchMedia('(min-width: 1100px)').matches) && <DocumentPanel tabs={tabs} />}
      </div>

      {viewer && (
        <div className="viewer-sheet" role="dialog" aria-modal="false" aria-label={`${viewer.title} viewer`}>
          <Suspense fallback={<p className="viewer-sheet__loading">Loading viewer…</p>}>
            <DocumentViewer
              documentId={viewer.documentId}
              version={viewer.version}
              page={viewer.page}
              title={viewer.title}
              onClose={() => setViewer(null)}
            />
          </Suspense>
        </div>
      )}
    </>
  );
}
