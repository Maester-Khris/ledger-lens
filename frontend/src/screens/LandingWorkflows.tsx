import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { WorkflowTag, type WorkflowTagId } from '../components/WorkflowTag';

interface WorkflowTile {
  id: WorkflowTagId;
  title: string;
  body: string;
}

const WORKFLOW_TILES: WorkflowTile[] = [
  {
    id: 'wf1',
    title: 'Fee-schedule correction',
    body: 'The AI extracts fee tiers and exclusions with the cited clause, code recomputes the quarterly fee in whole cents, and a reviewer signs off before a compensating entry posts.',
  },
  {
    id: 'wf2',
    title: 'Prepaid-fee refund on termination',
    body: 'When an agreement ends mid-quarter, code computes the pro-rata refund on actual calendar days instead of 30/360. The cited termination clause and the arithmetic wait for sign-off.',
  },
  {
    id: 'wf3',
    title: 'Household tier-breakpoint rebate',
    body: 'When household accounts are billed separately, code aggregates billable assets across brackets and allocates the rebate pro rata. Sign-off posts once and appends a receipt.',
  },
];

/** The three workflows that prove the governance layer: equal tiles, one tag each. */
export function WorkflowsBand() {
  return (
    <section id="how-it-works" className="pub-section" aria-label="Workflows supported">
      <div className="pub-container">
        <div className="pub-section-head">
          <div>
            <div className="eyebrow lp-eyebrow">Workflows supported</div>
            <h2 className="display-h2">Three workflows run on the layer</h2>
          </div>
          <p className="pub-section-head-copy">Each one is proven on advisory-fee billing. The governance steps are the same for all three.</p>
        </div>

        <div className="workflow-grid">
          {WORKFLOW_TILES.map((w) => (
            <article key={w.id} className="workflow-step lp-wf-tile">
              <div className="workflow-step-top">
                <WorkflowTag id={w.id} />
              </div>
              <h3 className="workflow-step-title">{w.title}</h3>
              <p className="workflow-step-body">{w.body}</p>
            </article>
          ))}
        </div>
        <p className="lp-wf-more">More workflows can run on the same layer.</p>
      </div>
    </section>
  );
}

interface FlowCardData {
  role: string;
  tag: string;
  name: string;
  detail: string;
}

const IN_CARDS: FlowCardData[] = [
  { role: 'CRM', tag: 'Webhook', name: 'HubSpot Sandbox', detail: 'Events · household snapshot' },
  { role: 'Valuation', tag: 'Read-only', name: 'Plaid Sandbox', detail: 'Holdings · transactions' },
  { role: 'Accounting', tag: 'Sync', name: 'QuickBooks Sandbox', detail: 'Billing schedule · status' },
];

const OUT_CARDS: FlowCardData[] = [
  { role: 'Accounting', tag: 'Idempotent', name: 'QuickBooks Sandbox', detail: 'CreditMemo · RefundReceipt' },
  { role: 'CRM', tag: 'Record only', name: 'HubSpot Sandbox', detail: 'Task + receipt note' },
  { role: 'Audit record', tag: 'Offline', name: 'Chained receipt', detail: 'SHA-256 · ledgerlens verify' },
];

type Rect = { x: number; y: number; w: number; h: number };
type Point = [number, number];

type Layout = {
  vb: [number, number];
  compact: boolean;
  inLabel: Point;
  outLabel: Point;
  inCards: Rect[];
  outCards: Rect[];
  inPaths: string[];
  outPaths: string[];
  inSockets: Point[];
  outSockets: Point[];
  frame: Rect;
  frameHeaderH: number;
  step1: Rect;
  step2: Rect;
  step3: Rect;
  step1to2: string;
  step2to3: string;
  barrier: [number, number, number, number]; // x1, y1, x2, y2
  footerRuleY: number;
  caption: Point;
  footnote: { x: number; y: number; anchor: 'start' | 'middle' | 'end' };
};

/** Desktop: left-to-right architectural flow with transparent governance layer and explicit human sign-off gate. */
const WIDE: Layout = {
  vb: [1040, 372],
  compact: false,
  inLabel: [20, 26],
  outLabel: [780, 26],
  inCards: [
    { x: 20, y: 46, w: 240, h: 68 },
    { x: 20, y: 132, w: 240, h: 68 },
    { x: 20, y: 218, w: 240, h: 68 },
  ],
  outCards: [
    { x: 780, y: 46, w: 240, h: 68 },
    { x: 780, y: 132, w: 240, h: 68 },
    { x: 780, y: 218, w: 240, h: 68 },
  ],
  inPaths: [
    'M260 80 C294 80 290 116 322 116',
    'M260 166 C291 166 291 166 322 166',
    'M260 252 C294 252 290 216 322 216',
  ],
  outPaths: [
    'M718 116 C750 116 746 80 780 80',
    'M718 166 C749 166 749 166 780 166',
    'M718 216 C750 216 746 252 780 252',
  ],
  inSockets: [[322, 116], [322, 166], [322, 216]],
  outSockets: [[718, 116], [718, 166], [718, 216]],
  frame: { x: 322, y: 38, w: 396, h: 256 },
  frameHeaderH: 38,
  step1: { x: 340, y: 94, w: 166, h: 76 },
  step2: { x: 340, y: 200, w: 166, h: 76 },
  step3: { x: 546, y: 94, w: 154, h: 182 },
  step1to2: 'M423 170 L423 196',
  step2to3: 'M506 238 C528 238 524 185 546 185',
  barrier: [526, 90, 526, 280],
  footerRuleY: 318,
  caption: [32, 348],
  footnote: { x: 1020, y: 348, anchor: 'end' },
};

/** Phone: top-to-bottom flow keeping every label at legible 1:1 scale on 390 px screens. */
const NARROW: Layout = {
  vb: [360, 744],
  compact: true,
  inLabel: [12, 22],
  outLabel: [12, 506],
  inCards: [
    { x: 12, y: 32, w: 336, h: 48 },
    { x: 12, y: 88, w: 336, h: 48 },
    { x: 12, y: 144, w: 336, h: 48 },
  ],
  outCards: [
    { x: 12, y: 518, w: 336, h: 48 },
    { x: 12, y: 574, w: 336, h: 48 },
    { x: 12, y: 630, w: 336, h: 48 },
  ],
  inPaths: [
    'M96 192 C96 212 132 210 132 230',
    'M180 192 L180 230',
    'M264 192 C264 212 228 210 228 230',
  ],
  outPaths: [
    'M132 454 C132 472 108 470 108 486',
    'M180 454 L180 486',
    'M228 454 C228 472 252 470 252 486',
  ],
  inSockets: [[132, 230], [180, 230], [228, 230]],
  outSockets: [[132, 454], [180, 454], [228, 454]],
  frame: { x: 12, y: 230, w: 336, h: 224 },
  frameHeaderH: 34,
  step1: { x: 24, y: 276, w: 148, h: 68 },
  step2: { x: 188, y: 276, w: 148, h: 68 },
  step3: { x: 24, y: 370, w: 312, h: 72 },
  step1to2: 'M172 310 L185 310',
  step2to3: 'M262 344 C262 358 180 354 180 368',
  barrier: [24, 357, 336, 357],
  footerRuleY: 694,
  caption: [180, 715],
  footnote: { x: 180, y: 733, anchor: 'middle' },
};

/** SMIL timeline, one 9 s loop: sources fire -> 01 propose -> 02 compute -> pause at 03 named sign-off -> write-back & receipt release. */
const DUR = '9s';
const IN_START = [0.05, 0.09, 0.13];
const IN_LEN = 0.16;
const OUT_START = [0.68, 0.70, 0.72];
const OUT_LEN = 0.15;
const f = (n: number) => n.toFixed(3);
const timing = (a: number, b: number) => ({
  values: '0;0;1;1;0;0',
  keyTimes: `0;${f(a)};${f(a + 0.02)};${f(b)};${f(b + 0.04)};1`,
});

interface GlowProps {
  a: number;
  b: number;
  children: ReactNode;
}

function Glow({ a, b, children }: GlowProps) {
  const w = timing(a, b);
  return (
    <g opacity="0">
      {children}
      <animate attributeName="opacity" dur={DUR} repeatCount="indefinite" values={w.values} keyTimes={w.keyTimes} />
    </g>
  );
}

interface DotProps {
  path: string;
  start: number;
  len: number;
  r?: number;
}

function Dot({ path, start, len, r = 4.2 }: DotProps) {
  const end = start + len;
  const w = timing(start, end);
  return (
    <circle r={r} className="lp-flow-dot" opacity="0">
      <animateMotion dur={DUR} repeatCount="indefinite" path={path} calcMode="linear" keyPoints="0;0;1;1" keyTimes={`0;${f(start)};${f(end)};1`} />
      <animate attributeName="opacity" dur={DUR} repeatCount="indefinite" values={w.values} keyTimes={w.keyTimes} />
    </circle>
  );
}

interface FlowCardProps {
  rect: Rect;
  data: FlowCardData;
  compact: boolean;
  glow?: [number, number];
}

function FlowCard({ rect, data, compact, glow }: FlowCardProps) {
  const r = compact ? 8 : 10;
  return (
    <g>
      <rect x={rect.x} y={rect.y} width={rect.w} height={rect.h} rx={r} className="lp-flow-card" />
      {glow && (
        <Glow a={glow[0]} b={glow[1]}>
          <rect x={rect.x} y={rect.y} width={rect.w} height={rect.h} rx={r} className="lp-flow-card-glow" />
        </Glow>
      )}
      {compact ? (
        <>
          <text x={rect.x + 12} y={rect.y + 18} className="lp-flow-role lp-flow-role--sm">{data.role}</text>
          <text x={rect.x + 12} y={rect.y + 36} className="lp-flow-name lp-flow-name--sm">{data.name}</text>
          <text x={rect.x + rect.w - 12} y={rect.y + 18} textAnchor="end" className="lp-flow-tag lp-flow-tag--sm">{data.tag}</text>
          <text x={rect.x + rect.w - 12} y={rect.y + 36} textAnchor="end" className="lp-flow-detail lp-flow-detail--sm">{data.detail}</text>
        </>
      ) : (
        <>
          <text x={rect.x + 16} y={rect.y + 21} className="lp-flow-role">{data.role}</text>
          <text x={rect.x + rect.w - 16} y={rect.y + 21} textAnchor="end" className="lp-flow-tag">{data.tag}</text>
          <text x={rect.x + 16} y={rect.y + 42} className="lp-flow-name">{data.name}</text>
          <text x={rect.x + 16} y={rect.y + 58} className="lp-flow-detail">{data.detail}</text>
        </>
      )}
    </g>
  );
}

interface FlowSvgProps {
  l: Layout;
  animate: boolean;
  id: string;
}

function FlowSvg({ l, animate, id }: FlowSvgProps) {
  const { frame, step1, step2, step3 } = l;
  const cx3 = step3.x + step3.w / 2;

  return (
    <svg viewBox={`0 0 ${l.vb[0]} ${l.vb[1]}`} className="lp-flow-svg" role="group" aria-label="Integrations and governance boundary">
      <defs>
        <pattern id={`grid-${id}`} width="20" height="20" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r="0.85" fill="rgba(255,255,255,0.045)" />
        </pattern>
        <linearGradient id={`core-bg-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#13221c" />
          <stop offset="100%" stopColor="#0f1714" />
        </linearGradient>
        <radialGradient id={`halo-${id}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="rgba(52, 211, 153, 0.14)" />
          <stop offset="100%" stopColor="rgba(52, 211, 153, 0)" />
        </radialGradient>
        <marker id={`arr-${id}`} viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M1.5 1.5 L8.5 5 L1.5 8.5" fill="none" stroke="#34d399" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </marker>
      </defs>

      {/* Subtle architectural dot grid & emerald ambient halo behind the governance boundary */}
      <rect x="0" y="0" width={l.vb[0]} height={l.footerRuleY} fill={`url(#grid-${id})`} />
      <ellipse
        cx={frame.x + frame.w / 2}
        cy={frame.y + frame.h / 2}
        rx={frame.w * 0.65}
        ry={frame.h * 0.65}
        fill={`url(#halo-${id})`}
      />

      {/* Column eyebrows */}
      <text x={l.inLabel[0]} y={l.inLabel[1]} className="lp-flow-eyebrow">In · Sandbox sources</text>
      <text x={l.outLabel[0]} y={l.outLabel[1]} className="lp-flow-eyebrow">Out · After sign-off</text>

      {/* Inbound source cards */}
      {l.inCards.map((rect, i) => (
        <FlowCard
          key={IN_CARDS[i].name}
          rect={rect}
          data={IN_CARDS[i]}
          compact={l.compact}
          glow={animate ? [IN_START[i] - 0.03, IN_START[i] + 0.10] : undefined}
        />
      ))}

      {/* Inbound & outbound connector paths */}
      {l.inPaths.map((d) => (
        <path key={d} d={d} className="lp-flow-line" />
      ))}
      {l.outPaths.map((d) => (
        <path key={d} d={d} className="lp-flow-line" markerEnd={`url(#arr-${id})`} />
      ))}

      {/* Transparent LedgerLens governance boundary frame */}
      <rect
        x={frame.x}
        y={frame.y}
        width={frame.w}
        height={frame.h}
        rx={l.compact ? 10 : 12}
        fill={`url(#core-bg-${id})`}
        className="lp-flow-frame"
      />
      <line
        x1={frame.x}
        y1={frame.y + l.frameHeaderH}
        x2={frame.x + frame.w}
        y2={frame.y + l.frameHeaderH}
        className="lp-flow-frame-divider"
      />

      {/* Frame header: brand mark, title, governance layer subtitle, HMAC badge */}
      <rect x={frame.x + 14} y={frame.y + (l.frameHeaderH - 12) / 2} width="12" height="12" rx="3" className="lp-flow-brand-sq" />
      <path
        d={`M${frame.x + 17.2} ${frame.y + l.frameHeaderH / 2 + 0.2} l2 2 3.8-4`}
        fill="none"
        stroke="#041f17"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <text x={frame.x + 33} y={frame.y + l.frameHeaderH / 2 + 5} className="lp-flow-title" style={{ fontSize: l.compact ? 13 : 14.5 }}>
        LedgerLens
      </text>
      <text x={frame.x + (l.compact ? 115 : 128)} y={frame.y + l.frameHeaderH / 2 + 4.5} className="lp-flow-sub" style={{ fontSize: l.compact ? 10 : 11 }}>
        governance layer
      </text>
      <text
        x={frame.x + frame.w - 14}
        y={frame.y + l.frameHeaderH / 2 + 3.5}
        textAnchor="end"
        className="lp-flow-tag"
      >
        HMAC-SHA256
      </text>

      {/* Boundary sockets */}
      {l.inSockets.map(([cx, cy]) => (
        <circle key={`in-${cx}-${cy}`} cx={cx} cy={cy} r="3.2" className="lp-flow-socket" />
      ))}
      {l.outSockets.map(([cx, cy]) => (
        <circle key={`out-${cx}-${cy}`} cx={cx} cy={cy} r="3.2" className="lp-flow-socket" />
      ))}

      {/* Internal control barrier between automated prep and human sign-off */}
      <line
        x1={l.barrier[0]}
        y1={l.barrier[1]}
        x2={l.barrier[2]}
        y2={l.barrier[3]}
        className="lp-flow-barrier"
      />

      {/* Internal connectors */}
      <path d={l.step1to2} className="lp-flow-line lp-flow-line--inner" markerEnd={`url(#arr-${id})`} />
      <path d={l.step2to3} className="lp-flow-line lp-flow-line--inner" markerEnd={`url(#arr-${id})`} />

      {/* Stage 01: Propose */}
      <rect x={step1.x} y={step1.y} width={step1.w} height={step1.h} rx="8" className="lp-flow-stage" />
      {animate && (
        <Glow a={0.25} b={0.37}>
          <rect x={step1.x} y={step1.y} width={step1.w} height={step1.h} rx="8" className="lp-flow-stage-glow" />
        </Glow>
      )}
      <text x={step1.x + 12} y={step1.y + 19} className="lp-flow-stage-num">01 · PROPOSE</text>
      <text x={step1.x + 12} y={step1.y + (l.compact ? 38 : 40)} className="lp-flow-stage-name" style={{ fontSize: l.compact ? 12.5 : 13.5 }}>
        Verify &amp; extract
      </text>
      <text x={step1.x + 12} y={step1.y + (l.compact ? 54 : 58)} className="lp-flow-detail" style={{ fontSize: l.compact ? 10 : 11 }}>
        AI cites clause only
      </text>

      {/* Stage 02: Compute */}
      <rect x={step2.x} y={step2.y} width={step2.w} height={step2.h} rx="8" className="lp-flow-stage" />
      {animate && (
        <Glow a={0.38} b={0.49}>
          <rect x={step2.x} y={step2.y} width={step2.w} height={step2.h} rx="8" className="lp-flow-stage-glow" />
        </Glow>
      )}
      <text x={step2.x + 12} y={step2.y + 19} className="lp-flow-stage-num">02 · COMPUTE</text>
      <text x={step2.x + 12} y={step2.y + (l.compact ? 38 : 40)} className="lp-flow-stage-name" style={{ fontSize: l.compact ? 12.5 : 13.5 }}>
        Whole-cent code
      </text>
      <text x={step2.x + 12} y={step2.y + (l.compact ? 54 : 58)} className="lp-flow-detail" style={{ fontSize: l.compact ? 10 : 11 }}>
        Policy &amp; floor gate
      </text>

      {/* Stage 03: Human Sign-off Gate */}
      <rect x={step3.x} y={step3.y} width={step3.w} height={step3.h} rx="8" className="lp-flow-gate" />
      {animate && (
        <Glow a={0.52} b={0.69}>
          <rect x={step3.x} y={step3.y} width={step3.w} height={step3.h} rx="8" className="lp-flow-gate-glow" />
        </Glow>
      )}

      {l.compact ? (
        <>
          <circle cx={step3.x + 24} cy={step3.y + step3.h / 2} r="13" className="lp-flow-seal" />
          <path
            d={`M${step3.x + 19} ${step3.y + step3.h / 2 + 0.5} l3.2 3.2 6.8-7`}
            fill="none"
            stroke="#34d399"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <text x={step3.x + 48} y={step3.y + 22} className="lp-flow-stage-num">03 · HUMAN GATE</text>
          <text x={step3.x + 48} y={step3.y + 41} className="lp-flow-gate-name">Named sign-off</text>
          <text x={step3.x + 48} y={step3.y + 57} className="lp-flow-gate-meta">Evidence on screen · Initiator ≠ approver</text>
          <rect x={step3.x + step3.w - 98} y={step3.y + 11} width="88" height="18" rx="9" className="lp-flow-pill-badge" />
          <text x={step3.x + step3.w - 54} y={step3.y + 23} textAnchor="middle" className="lp-flow-pill-badge-text">SIGN TO POST</text>
        </>
      ) : (
        <>
          <circle cx={cx3} cy={step3.y + 30} r="14" className="lp-flow-seal" />
          {animate && (
            <circle cx={cx3} cy={step3.y + 30} r="14" className="lp-flow-seal-ring" opacity="0">
              <animate attributeName="r" dur={DUR} repeatCount="indefinite" values="14;14;23;23;14" keyTimes="0;0.54;0.66;0.70;1" />
              <animate attributeName="opacity" dur={DUR} repeatCount="indefinite" values="0;0;0.75;0;0" keyTimes="0;0.54;0.57;0.68;1" />
            </circle>
          )}
          <path
            d={`M${cx3 - 5} ${step3.y + 30.5} l3.2 3.2 6.8-7`}
            fill="none"
            stroke="#34d399"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <text x={cx3} y={step3.y + 62} textAnchor="middle" className="lp-flow-stage-num">03 · HUMAN GATE</text>
          <text x={cx3} y={step3.y + 84} textAnchor="middle" className="lp-flow-gate-name">Named sign-off</text>
          <line x1={step3.x + 18} y1={step3.y + 98} x2={step3.x + step3.w - 18} y2={step3.y + 98} className="lp-flow-frame-divider" />
          <text x={cx3} y={step3.y + 118} textAnchor="middle" className="lp-flow-gate-meta">Evidence on screen</text>
          <text x={cx3} y={step3.y + 136} textAnchor="middle" className="lp-flow-gate-meta">Initiator ≠ approver</text>
          <rect x={cx3 - 48} y={step3.y + 150} width="96" height="20" rx="10" className="lp-flow-pill-badge" />
          <text x={cx3} y={step3.y + 163} textAnchor="middle" className="lp-flow-pill-badge-text">SIGN TO POST</text>
        </>
      )}

      {/* Outbound write-back & audit cards */}
      {l.outCards.map((rect, i) => (
        <FlowCard
          key={OUT_CARDS[i].name}
          rect={rect}
          data={OUT_CARDS[i]}
          compact={l.compact}
          glow={animate ? [OUT_START[i] + OUT_LEN - 0.02, Math.min(0.95, OUT_START[i] + OUT_LEN + 0.10)] : undefined}
        />
      ))}

      {/* Footer rule & rule statement */}
      <line x1={l.compact ? 12 : 20} y1={l.footerRuleY} x2={l.vb[0] - (l.compact ? 12 : 20)} y2={l.footerRuleY} className="lp-flow-footer-rule" />
      {!l.compact && <circle cx="23" cy={l.caption[1] - 4} r="3" className="lp-flow-status-dot" />}
      <text
        x={l.caption[0]}
        y={l.caption[1]}
        textAnchor={l.compact ? 'middle' : 'start'}
        className="lp-flow-caption"
        style={{ fontSize: l.compact ? 12.5 : 13.5 }}
      >
        The CRM never approves. A named person signs.
      </text>
      <text
        x={l.footnote.x}
        y={l.footnote.y}
        textAnchor={l.footnote.anchor}
        className="lp-flow-footnote"
        style={{ fontSize: l.compact ? 10 : 11 }}
      >
        {l.compact ? 'Plaid is read-only · Write-backs carry an idempotency key' : 'Plaid Sandbox is read-only · Write-backs carry an idempotency key'}
      </text>

      {/* Looping SMIL flow pulses: arrive -> propose -> compute -> pause at human sign-off -> fan out */}
      {animate && (
        <>
          {l.inPaths.map((d, i) => <Dot key={`in-dot-${d}`} path={d} start={IN_START[i]} len={IN_LEN} />)}
          <Dot path={l.step1to2} start={0.33} len={0.07} r={3.6} />
          <Dot path={l.step2to3} start={0.46} len={0.08} r={3.6} />
          {l.outPaths.map((d, i) => <Dot key={`out-dot-${d}`} path={d} start={OUT_START[i]} len={OUT_LEN} />)}
        </>
      )}
    </svg>
  );
}

/** Events in from the three sandboxes, write-back out. The CRM never approves. Animated like the hero (phases, plays on a loop); static under reduced motion. */
export function IntegrationsStrip() {
  const [reduced] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  return (
    <section className="pub-section pub-section--tight" aria-label="Integrations">
      <div className="pub-container">
        <div className="lp-flow">
          <div className="lp-flow-wide"><FlowSvg l={WIDE} animate={!reduced} id="w" /></div>
          <div className="lp-flow-narrow"><FlowSvg l={NARROW} animate={!reduced} id="n" /></div>
        </div>
        <p className="lp-wf-more">
          Sandbox connections with seeded events. <Link to="/integrations" className="text-link">See the events</Link>.
        </p>
      </div>
    </section>
  );
}
