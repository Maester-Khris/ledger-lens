# LedgerLens: governed AI for actions that move money — Changelog

All notable changes to this project are documented in this file.
Format loosely follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

Pre-2026-08-31 history belongs to this repo's original ML/hackathon project
(topic classification, model deployment pipeline) — a different product, not
carried forward. This changelog starts at the restart into the current product,
**LedgerLens: governed AI for actions that move money** (AI proposes, code
computes, a policy gate checks, a person signs off, every decision writes a
hash-chained receipt; policy gate, hash-chained receipts, and accounting
write-back are the target direction, not yet shipped).

---

## [Sprint — feat/ledger-reframe] · One product: new UI on the real backend, scoped by household — In Progress

**Started — 2026-11-21 · branch: `feat/ledger-reframe`.** Plan: W4 of
`rx-next/interview-prep/product-thinker-sprint-plan-2026-11-01-ai-platform.md` (LedgerLens revision 2026-11-21,
version C: governed AI for actions that move money). The plan called this branch `feat/ui-integration`.
Hours are unvalidated estimates; the committed part is items 1-6.
**Goal:** the deployed demo runs the redesigned UI, and chat stays inside the selected household.

### Scope

- [x] `documents` — **Household backfill, first task.** Decide the mapping at the start (each fund its own household,
      or demo households over a subset), then run it on `documents.household_id` → **Not epic-tracked**
- [x] `chores` — Sprint housekeeping: close `feat/canadian-corpus-staging` as "Parked 2026-11-23" (Canadian track
      parked, not dropped) and `feat/measured-evidence` (its 0.43 threshold and X0 steps ride with this deploy; R1
      goes to the backlog) → **Not epic-tracked**
- [x] `frontend` — Parity port of the redesign (`~/Documents/saas/ledger-reframe`) into `frontend/`: the current
      screens (chat, documents, review, ledger, dashboard, landing) keep the same code and behaviour in the new shell.
      Every route with no current screen (the three workflow playgrounds and the rest) stays seeded, labelled and
      tagged PLANNED. No new endpoints → **Not epic-tracked**
- [x] `documents` / `assistant` — **Household and tool scoping:** document scope `firm / client / unassigned`,
      `household_id` required for client documents; `ToolContext` carries role and allowed households; every tool
      checks the IDs it receives before it runs; retrieval uses the same list; scope chip and "Searched: ..." footer on
      every answer; a leak test on every tool and answer path, including model-supplied IDs. Includes the document
      routes (detail, PDF, terms, timeline). A chat session is bound to one household; a request with no token is the
      guest in demo mode only; retrieval resolves allowed document IDs from Postgres on each query
      → **N20** (sprint plan, "Household scoping completion")
- [x] `ports` — Port interfaces for CRM (vendor-neutral), valuation and accounting; recorded sandbox payloads and
      contract tests for QuickBooks and HubSpot only → **Not epic-tracked**
- [ ] `ops` — Deploy the sprint with the new UI at the end: frontend and backend, migrations on the Railway demo
      database, plus the `feat/measured-evidence` leftovers (X0 last steps, `MIN_DENSE_SIMILARITY=0.43`). Sized at the
      start of the sprint. On hold (owner, 2026-12-18); see Deferred → **Epic 1.5**
- [x] `docs` — Rename README and CHANGELOG to "LedgerLens: governed AI for actions that move money"; fix the test
      count to 788 (default pytest run; 3 marked tests deselected); free read of the 27 of 33 refusals that had
      passages retrieved (findings note kept local) → **Not epic-tracked**
- [x] `db` — **Below the line:** row-level security, a policy per household-bearing table driven by a per-transaction
      setting, API role without `BYPASSRLS`, tests that a query outside the user's households returns nothing, check
      against the append-only and balance triggers. Re-planned 2026-12-15: only the local spike may run this sprint,
      the implementation moved to January after route scoping, then was pulled forward and done for the household-scoped tables
      (2026-12-17); the ledger tables stay app-scoped (see Deferred) → **N23** (sprint plan, "Household scoping completion")

**Measures:** share of nav screens that are LIVE (backed by the real API). Counter: the leak test passes on every path.
**Line in the sand (Sun 2026-11-29):** the deployed demo runs the new UI and chat stays inside the selected household.
**On a miss:** the old frontend stays deployed and the port stays on its branch.
**Exit:** leak test in the pytest suite; the CI gate design (eval gate and deterministic tests) is for this or the next
sprint. Paid runs: none planned.

### Completed

- `access` / `documents` — Household scoping data model: users, entitlements, document placements, token session → **Not epic-tracked**
- `documents` — Household backfill script (`seed_households.py`); not yet run on the Railway demo database → **Not epic-tracked**
- `assistant` / `documents` — Household and tool scoping: scope chip and "Searched: ..." footer, tool permission checks, retrieval
  filter, document routes, leak test on every path; chat sessions bound to one household → **N20**
- `ports` — Port interfaces with QuickBooks and HubSpot adapters and recorded fixtures → **Not epic-tracked**
- `api` — Route scoping: postings, fee runs, GL exports, reviews, tool invocations and `/stats` scoped to the caller's book,
  role checks on approve and reverse, BOLA tests; tool-invocation reads scoped by book (N26) → **N21**, **N26**
- `governance` — Maker-checker on AI proposals: no self-approval, a second approver above 5,000.00, `POST /fee-runs` limited to
  billing_ops; migration 0021 → **N22**
- `db` — Row-level security on the household-scoped tables: households, clients, fee assignments, fee calculations, documents,
  placements, chat turns; request, worker and script sessions bind a context; migrations 0022 and 0023. Other child tables stay
  app-checked → **N23** (Ia)
- `documents` / `api` — Document upload needs a signed-in billing_ops user (N24); a malformed chat request frees its turn slot
  (N25); the frontend sends the token on every request that needs it (N27) → **N24**, **N25**, **N27**
- `governance` / `api` / `frontend` — Maker-checker on manual postings and reversals: over 5,000.00 the route returns 202 and
  holds the request; a different billing_ops user approves or rejects it from a panel on the Ledger screen; migration 0024;
  not live in the public demo → **N29**
- `frontend` — New colour palette (Midnight Brass) replaces the one shared with the sister product → **Not epic-tracked**

### Deferred

- `db` — Ib decision (2026-12-18): the ledger tables (`accounts`, `postings`, `entries`, `account_valuations`) stay on
  application-level scoping; no denormalised `household_id` on the append-only core, no `BYPASSRLS` login. The spike
  measured scans 25-60x slower with join-based policies at 60k postings, which is invisible at demo size. Revisit before
  the first real client's ledger data → **N23** (Ib)
- `ops` — Deploy to Railway and Vercel: on hold (owner, 2026-12-18). Order when it goes: migrate to 0022, deploy the code, then
  0023; 0021 and 0020 first; household backfill and demo users on the demo database; 0024 before any non-demo deploy → **Epic 1.5**
- `documents` — 101 of 102 contracts are unassigned: every contract meant for an advisor needs a client placement before demo
  mode is turned off anywhere → **N28**
- `frontend` — The guest overlay playground should also show the maker-checker flow (guest as proposer, a scripted second user);
  W8 item 6 → **Not epic-tracked**

### Reference
- Plan: `rx-next/interview-prep/product-thinker-sprint-plan-2026-11-01-ai-platform.md` ("Revision 2026-11-21", W4)
- Research: `artifacts/research/2026-11-20-client-household-scoping-wealth-ai.md`

---

## [Sprint — feat/canadian-corpus-staging] · Canadian corpus staging — Parked 2026-11-23

**Parked 2026-11-23** · branch: `feat/canadian-corpus-staging`. Unmerged scope commit `966262a` stays and the local
branch is kept on purpose (Canadian track parked, not dropped) → **Not epic-tracked**.

---

## [Sprint — feat/measured-evidence] · Measured evidence: corpus, cost, scale, abuse — Closed

**Closed — 2026-11-23.** Merged into `preview` via PR #10, then `preview` into `main` via PR #11. Remaining post-merge
items moved to Deferred.

**Started — 2026-10-15 · branch: `feat/measured-evidence`.** Goal: publish the current state of performance, cost and
quality, every number with its method, where it ran, its sample and its limit. Headline results are in the README
section "Measured numbers"; full results in `backend/reports/`.

### Scope — Now

- [x] `documents` — **N0** corpus volume: about 100 SEC EDGAR fund-level advisory agreements through the ingestion
      pipeline → **Not epic-tracked**
      **Done 2026-10-15 (local):** 102 documents, 0 failed, 53% of fields accepted; `backend/scripts/corpus_build.sh`,
      report `backend/reports/corpus-2026-10-15.json`.
- [x] `assistant` — **N0.1** golden gate on the expanded corpus → **Not epic-tracked**
      **Done 2026-10-15:** 3 of 3 runs passed (28/28 answerable, 21/21 junk) at threshold 0.43;
      `backend/reports/eval-8e192f7302ee-20261015-r*.json`.
- [x] `ops` — **N1** cost per answer from Langfuse traces → **Epic 2.3**
      **Done 2026-10-17:** the larger corpus had raised cost per answer 5.3x; after N7, $0.0093 per turn median, 3
      model calls; `backend/reports/cost-gate5.json`.
- [x] `ops` — **N2** a provider mock reproducing real turn times, for load tests → **Not epic-tracked**
      **Done 2026-10-15:** `backend/scripts/load/mock_openai.py`, within 5% of 147 real turns at median and p95.
- [x] `ops` — **N3** load baseline on one 1 vCPU / 1 GB instance → **Not epic-tracked**
      **Done 2026-10-15:** bends at 2.98 turns/s; thread pool then DB pool saturate first;
      `backend/reports/load/2026-10-15-baseline-1cpu-1g.steps.md`.
- [x] `api` — **N4** fix the bottlenecks N3 found → **Not epic-tracked**
      **Done 2026-10-15:** async model calls and short DB sessions: 2.98 to 7.75 turns/s at flat latency, 0 failed;
      `backend/reports/load/2026-10-15-n4-*.steps.md`.
- [x] `security` — **N8** security review, application and AI → **Not epic-tracked**
      **Done 2026-10-17:** 0 High or Medium open; report `docs/security/2026-10-18-security-review.md`.
- [x] `docs` — **N6** design for bot and agent defense → **Not epic-tracked**
      **Done 2026-10-17:** `docs/superpowers/specs/2026-10-17-bot-and-agent-defense-design.md` (design only).
- [x] `docs` — write-up: README "Measured numbers" → **Not epic-tracked**
      **Done 2026-10-21:** CPU, tokens and cost, overload and replica loss, extraction verification.
      **Updated 2026-10-23:** answer quality, refusals and retrieval with margins from X4; the section is now two parts,
      system performance and RAG pipeline evaluation, with the evaluation protocol in brief.

### Scope — Next

- [x] `api` — **N5** chat rate limiter shared in Redis → **Not epic-tracked**
      **Done 2026-10-15:** counts exact across 2 replicas (10 admitted of 30, against 20 in memory).
- [x] `api` — **N7** CPU and tokens per chat turn → **Not epic-tracked**
      **Done 2026-10-17:** CPU per turn 61 to 41 ms, peak 10.07 to 15.22 turns/s, prompt tokens per turn about 24k to
      4.4k, golden gate unchanged; a guest-purge slowdown found and fixed (`9203dfa`). Steps in
      `backend/reports/load/` and `backend/reports/tokens/`.
- [ ] `ops` — **X0** the expanded corpus on the public demo → **Epic 1.5**
      **Partial 2026-10-21:** 102 documents built with the demo keys into a new database `railway_x0` and index
      `contract-demo-v2`, beside the untouched live demo; $1.37. Remaining steps under "After the merge".
- [x] `documents` — **X1** an independent vision verifier for extracted fields → **Not epic-tracked**
      **Done 2026-10-18:** class A 0 errors in 59 (passes ≤ 5%), class B fails, class C sample too small; gpt-4.1 kept
      for extraction; `backend/reports/x1-model-comparison-2026-10-18.md`.
- [x] `api` — **X3** admission control and a replica-loss run → **Not epic-tracked**
      **Done 2026-10-21 (local):** past 64 turns in flight a fast 503; at 4x the knee p95 7.0 s instead of 32.8 s; one of
      4 replicas killed: 0 hung turns, back in 11.9 s. A thread-pool race in the slot fixed at review (`fd9516b`);
      `backend/reports/load/2026-10-21-x3-*.steps.md`.
- [x] `assistant` — **X4** corpus-wide chat eval: answer key, threshold sweep and one judged run → **Not epic-tracked**
      **Done 2026-10-23 (local):** a 277-case key over all 102 documents (190 answerable, 87 junk and explained),
      checked by Claude Opus 5.5 at medium effort (30 verdicts by Gemini High before its quota ended); `gpt-4.1`, one
      run, judged by Claude Sonnet 5.5 (28 of 29 agree with the API judge). 79.4% correct (72.8–84.8%, n=175), citation
      recall 94.8% and precision 93.3%, junk refused 80.3% (false premise 55.0%, n=20), over-refusal 17.4%, context
      recall 83.4%; 26 of 36 wrong answers were retrieval failures. Measured at `MIN_DENSE_SIMILARITY` 0.50 (sweep
      0.38–0.50); the golden gate then failed at 0.50 (4 of 27 over-refused) and at 0.44 (2 of 27) and passed at 0.43
      (config hash `820a555c46c3`, the same as N7's gate 5), so 0.43 is the deployed value. 27 of the 33 over-refusals had
      passages retrieved, so the threshold explains few of them. OpenAI about $2.70 for the run plus about $1.4 for three
      golden gates (list prices), Anthropic about $0.41. Limits: LLM-written and LLM-checked key, checker and judge
      the same family, 36% of anchors differ from the human label under strict matching (upper bound 44.2%, mostly
      form). Report `backend/reports/eval-final/2026-10-23-chat-eval/report.md`, key summary and sweep in
      `backend/reports/eval-key/2026-10-22/`; method in the README.
- [x] `frontend` — X4 follow-up: the pages show the new evidence → **Not epic-tracked**
      **Done 2026-10-23:** landing proof table now lists the golden gate at 0.43 and the corpus-wide run with intervals;
      the dashboard's golden-set card reads the passing gate (`backend/reports/eval-820a555c46c3.json`, the plain name the
      dashboard looks up); the Documents pipeline shows a gap of 10 minutes or more as time waited (`+2.9 d`) instead of
      a stage duration; the dashboard review text names the verifier reason. The review queue of 828 is the 758 fields
      routed to review plus fields extraction accepted but an independent re-reading flagged.

### Deferred

- `ops` — **X0, last steps** *(riding with the W4 deploy, task J)*: copy the originals into the Railway volume
  (`script.demo.sh copy-originals`, blocked on 2026-10-21 by Railway's outage), then point the API at `railway_x0` and
  `contract-demo-v2` (runbook `backend/script.demo.md`, local) → **Epic 1.5**
- `ops` — set `MIN_DENSE_SIMILARITY=0.43` on the demo *(riding with the W4 deploy, task J)* (the golden gate passes at
  0.43; the code default and the demo are 0.46, the local `.env` is 0.43) → **Not epic-tracked**
- `ops` — **R1** the load numbers re-measured remotely, MediCoord's method: a separate Railway staging service on the
  merged code with the provider mock beside it, k6 from the laptop; ladder, admission at 64 and a one-hour soak
  (moved to backlog) → **Not epic-tracked**
- `documents` — **X2** synthetic Canadian household agreements (the corpus is US only) → **Not epic-tracked**
- `retrieval` — raise `SEARCH_CANDIDATES` from 20 to 50 and re-run the eval (12 of the 32 gold passages missing from
  the dense top 20 rank 21–50; 100 would reach 18), try document-scoped dense search, and index `heading` elements
  (3 key cases have a heading as their gold passage) → **Not epic-tracked**
- `assistant` — false-premise refusals are 55.0% (34.2–74.2%, n=20): the chat goes along with a wrong premise in 9 of
  20 cases → **Not epic-tracked**
- `assistant` — over-refusal: 27 of the 33 refused answerable cases had passages retrieved (8 of them the gold
  passage), so the answer step or the citation check refuses, not the relevance gate; find out why; the golden gate's
  0% over-refusal rule fails on a single refusal of a high-scoring scoped question → **Not epic-tracked**
- `assistant` — refusal-read follow-up (findings note kept local): tighten `CALCULATION_PATTERN`, exempt
  filing/exhibit numbers in `citations.py`, and fix sibling-doc and boilerplate-clause retrieval
  → **Not epic-tracked**
- `assistant` — an escalation path on retrieval and generation, and a runtime context-sufficiency check, designed
  from X4's numbers (the logprob confidence did not separate right from wrong answers) → **Not epic-tracked**
- `scripts` — key quality: hand-adjudicate the 40 anchor mismatches and about 30 checker verdicts (including the 4
  contested cases); fix the 3 heading-gold cases; refill underspecified, off_topic and nonsense (12, 11 and 8 of 20)
  with a corrected junk writer prompt; record in the spec that the checker is now Claude Opus, the judge's family →
  **Not epic-tracked**
- `scripts` — eval tooling: a paired comparison of two runs by case id; an error row after two failures is not retried
  on resume; a finished checkpoint cannot be resumed with a larger sample; the CLI judge (`run_cli_batch`) still drops
  failed batches without saying why → **Not epic-tracked**
- `assistant` — "What is the management fee?" with no contract named was borderline until L2; prefer contracts with
  a validated rate → **Not epic-tracked**
- `contracts` — fee schedules fail validation on most new filings (flat fees with empty band text, "up to $X"
  tiers) → **Not epic-tracked**
- `contracts` — X1 redaction blacks out whole OCR lines and some false-positive name tokens, hiding values from the
  verifier → **Not epic-tracked**
- `contracts` — `fund_or_account` should be a list for multi-fund agreements → **Not epic-tracked**
- `contracts` — X1 vision prompt v3 for single-rate fees; a `fee_basis` containment rule → **Not epic-tracked**
- `api` — `POST /guests` is outside admission control → **Not epic-tracked**
- `api` — pin `fastapi` in `requirements.txt` (0.115 locally, 0.158 on Railway) → **Not epic-tracked**
- `ops` — set `CHAT_MAX_IN_FLIGHT` on Railway once R1 confirms 64 → **Not epic-tracked**
- `tests` — `test_a_blank_message_is_rejected` needs live keys; override the runtime dependency → **Not epic-tracked**
- `scripts` — `corpus_report.py` predates X1's stage order and misreports finished documents → **Not epic-tracked**
- `ops` — a data-only restore list must keep `SEQUENCE SET` entries, not only `TABLE DATA` → **Not epic-tracked**

### Reference

- Load-test method, provider mock, Compose stack: MediCoord Sprint 21–22.
- Decision records: X1 → `artifacts/2026-10-15-ingestion-quality-verification-decisions.md`; N8 and N6 →
  `artifacts/2026-10-16-security-review-decisions.md`.
- Specs and plans: `docs/superpowers/specs/2026-10-1*`, `docs/superpowers/plans/2026-10-1*` and `2026-10-21-x3-*`.

---

## [Sprint — feat/pre-launch-demo] · Pre-launch demo: safe to publish, and evidence of real use — Closed

**Closed — 2026-10-15.** Merged into `preview` via `/end-sprint`, then promoted to `main`. P6 (Sentry), the
P3 spend caps, the design sprint and the Vercel Production switch moved to Deferred.

**Started — 2026-09-29 · branch: `feat/pre-launch-demo`.** Hosting decided: Vercel (frontend) and Railway
(API and Postgres 18 in one project); this replaces Aurora for the demo. Order below is the agreed
build order.

> **✅ DECIDED 2026-09-29: guest decisions go to a per-guest overlay (P9), built in this sprint right after P2.**
> Approvals are permanent and global today, so one guest's decision changes every other guest's answers.
> Revert-at-session-end was rejected (committed data is visible until the revert lands; a reversal pair
> stays in the append-only ledger). Guest decisions go to disposable overlay tables merged at read time;
> tool approvals run the posting check in a rolled-back transaction. Rationale in the backlog.
> **Until P9 lands: the deployed build accepts no public decisions and the demo is not announced publicly.**

### Scope

- [x] `ops` — P1 deploy skeleton first: Railway API and Postgres 18, Vercel frontend, `ledger_owner` migrates and `ledger_app` runs the API, direct CORS calls, Infisical secrets, SEC documents loaded → **Epic 1.5** (replaced by Railway for the demo; Aurora stays open for a non-demo deploy) **Done 2026-09-30:** API, Postgres 18 and the demo data on Railway; frontend on Vercel at `https://ledgerlens.nknext.dev`, which is assigned to the `feat/pre-launch-demo` branch (Production still points at the old `main` until the release is promoted); `VITE_API_BASE` set with the Vercel CLI for Preview on that branch; CORS live (`0eba28d`, `c3527b4`); smoke-tested in the browser: documents list, streamed cited chat answer, audit trail and dashboard. Secrets are set as Railway variables; Infisical was not checked here.
- [x] `api` — P2 demo mode cannot ingest or write the ledger: upload and the ledger-write routes (`/postings`, reversal, `/fee-runs`, `/gl-exports`) unmounted, and the `ledger_demo` DB role has no insert on document, extraction, ledger or real-decision tables; one spec with P9 (`docs/superpowers/specs/2026-09-30-demo-mode-and-guest-overlay-design.md`) → **Not epic-tracked** (pre-launch triage, backlog P2) **Done 2026-10-01:** `DEMO_MODE=1` and the API running as `ledger_demo` on Railway (migration 0013). Deployed checks: `POST /documents` and `/postings` answer 405, reversal, `/fee-runs` and `/gl-exports` 404; connected as `ledger_demo`, inserts into `postings`, `documents` and `field_reviews` fail with `permission denied`.
- [x] `contracts` — P9 phase 1: per-guest field-review overlay merged into every reader of `field_reviews`, gated by `DEMO_MODE` (same spec as P2) → **Not epic-tracked** (guest-decision overlay, backlog P9) **Done 2026-10-01:** deployed check with two guests on one field: A confirmed, B rejected, the shared view still `needs_review`; a second decision by A answers 409; a decision without a guest answers 400.
- [x] `governance` — P9 phase 2: per-guest tool-approval overlay, read-only `check_posting` (not a rolled-back posting), guest-scoped proposals, the guest's simulated entries in Ledger and timeline (same spec as P2) → **Not epic-tracked** (guest-decision overlay, backlog P9) **Done 2026-10-01:** `frontend/e2e/demo-approval.e2e.ts` (Playwright, `npm run test:e2e`) passes on `https://ledgerlens.nknext.dev`: upload hidden, the agent proposes a correction, "Approve (demo, not recorded)" ends in "Demo posting, not recorded", the Ledger lists it under "Your demo postings" with no reversal, a second visitor sees none of it; the database then held 1 guest approval, 0 real decisions, 0 AI postings.
- [ ] `api` — P3 per-guest rate limit and provider spend caps (OpenAI, Pinecone, Railway), plus CORS locked to `FRONTEND_URL` (CORS itself is done, see P1; rate limit and spend caps still open) → **Not epic-tracked** (pre-launch triage, backlog P3) **Rate limit done 2026-10-01:** in demo mode `POST /chat` is capped per guest (10) and per client IP (30) per 10-minute sliding window (`CHAT_LIMIT_*`), 429 with `Retry-After`; the IP is the rightmost `X-Forwarded-For` entry, the one Railway's edge appends (forged entries to its left are ignored); in-process windows, correct for the single Railway instance. **Still open:** OpenAI and Pinecone spend caps and the Railway usage limit (dashboard settings). **OPEN:** the OpenAI tokens-per-minute limit (30,000 on gpt-4.1) caused client backoff of up to ~59 s during back-to-back turns; before launch, raise the usage tier or show a "busy, try again" message.
- [x] `assistant` — P4 retrieval edge cases: send disabled on empty, explicit "no supporting passage found"  (spec `docs/superpowers/specs/2026-10-01-retrieval-edge-cases-design.md`) → **Not epic-tracked** (pre-launch triage, backlog P4) **Done 2026-10-01:** threshold 0.46 (`backend/reports/relevance-bd36247ba3f7.json`); the gate passed twice on 2026-10-01 against the demo configuration (runs `d71c6dca` and `980c4687`, `backend/reports/eval-3aabf5983b0b*.json`): over-refusal 0 of 8, answerable 100%, junk 20 of 21 (out_of_corpus 4 of 5; the one miss, `not-in-corpus`, gets a clarifying question). **Deployed 2026-10-01:** migration 0014 applied on Railway; the API rejects a blank message (422); both end-to-end tests pass on `https://ledgerlens.nknext.dev` (the approval flow, and junk never getting an answer).
- [x] `api` — P5 thumbs up/down and comment feedback, stored per guest and chat turn → **Not epic-tracked** (pre-launch triage, backlog P5) **Done 2026-10-03** (spec `docs/superpowers/specs/2026-10-02-feedback-and-document-context-design.md`, plan `docs/superpowers/plans/2026-10-02-feedback-and-document-context.md`): thumbs up/down on every recorded reply, saved on click, optional comment, latest row wins; table `chat_feedback` (migration 0015, insert-only, `GRANT INSERT` to `ledger_demo`); `POST /chat/turns/{turn_id}/feedback`; the final chat event carries `turn_id`. **Deployed 2026-10-03:** migration 0015 applied on Railway (`./script.demo.sh check`: demo role insert `t`, update `f`); live API answers 400 without a guest, 404 for an unknown turn, 422 for a bad rating; CORS preflight allows the frontend origin. The Playwright run's thumb and comment were read back from Railway with `./script.demo.sh feedback` (latest row per guest and reply: `up`, the comment, outcome `answered`, prompt `a4782adc4015`).
- [ ] `ops` — P6 Sentry on backend and frontend → **Epic 2.3** (backlog P6)
- [x] `ops` — P7 minimal usage event log: client-measured latency, outcome, feedback → **Epic 2.3** (backlog P7) **Done 2026-10-15:** client-measured TTFB per chat turn in the insert-only `chat_turn_timing` table and the `chat_usage_daily` view (migration 0016). Railway is on `0016_chat_turn_timing`, `./script.demo.sh check` passes (demo role insert `t`, update `f`), and `./script.demo.sh usage` shows TTFB rows from live chats (2026-10-07, 2026-10-12).
- [x] `frontend` — P8 document list with one-line descriptions and starter questions plus chat answer citations open the in-app viewer: "Open page →" in `Chat.tsx`'s `CitationCard` opens the PDF in a new browser tab today (only the contract profile panel uses the viewer, `91d7bbd`), so reuse the screen's `viewer` state and `DocumentViewer` (found in the deployed smoke test 2026-09-30) → **Not epic-tracked** (pre-launch triage, backlog P8) **Done 2026-10-03:** a one-line description per document (table `document_descriptions`, four rows on Railway) on the chat cards and the Documents screen; starter questions follow the selected document (`frontend/src/lib/starters.json`, each one a scoped golden case, checked by `backend/tests/test_starters_are_golden.py`); "Open page →" opens the in-app viewer. **Deployed 2026-10-03:** `frontend/e2e/demo-feedback.e2e.ts` passes on `https://ledgerlens.nknext.dev` (starter → cited answer → citation opens in the app, no new tab → thumbs-up and a comment), and so do both earlier end-to-end tests. Final gate under `5bfdd62942f4`: run `2269d5c1` 48 of 49, the one miss the known `calamos-first-tier` refusal (backlog X5), junk 21 of 21.
- [ ] `design` — compressed 4-day design sprint on P4, P5, P8, then 5-person test of the journey map → **Not epic-tracked** (pre-launch triage)
- [x] `chores` — fix the stale frontend test "reverses with a key derived from the posting id": `reversePosting` now awaits `guestHeaders()`, which first POSTs `/guests`, so `calls[0]` is the guest call, not the reversal. The test already failed before this sprint's frontend work; find the reversal call or seed a guest id → **Not epic-tracked** (found in the P1 review 2026-09-30) **Done 2026-10-02** (`1777c8a`): the test finds the reversal call by its URL.
- [ ] `ops` — at `/promote-release`: add `VITE_API_BASE` for the Vercel **Production** environment (no branch), move `ledgerlens.nknext.dev` back to Production, set the Vercel Production Branch and confirm Railway's `FRONTEND_URL` still matches; Deployment Protection was turned off for the branch build → **Not epic-tracked** (deploy note)

### Infrastructure blockers (inside P1; found 2026-09-29, each would break the public demo silently)

- [x] `ops` — **Original PDFs on ephemeral disk.** **Done 2026-09-30:** a Railway volume is mounted at `/data`, `DOCUMENT_STORE_DIR=/data/documents`, the four originals are copied in, and the API serves all four PDFs (200, `application/pdf`). `DOCUMENT_STORE_DIR` defaults to `var/documents` (`originals/<sha>`); a Railway container loses it on redeploy, breaking the viewer and every citation click. Fix: attach a Railway volume and copy the originals into it during P1. Object storage isn't needed at this scale → **Epic 1.5**
- [x] `ops` — **Separate demo Pinecone index.** **Done 2026-09-30:** `contract-demo` (1536 dims, cosine, aws us-east-1) holds the 124 vectors of the frozen corpus; the Railway service uses it. The namespace is the tenant id, the same fixed demo tenant locally and on Railway, and re-indexing deletes old vector ids, so a local re-ingest would change the live demo. Fix: give the demo its own `PINECONE_INDEX`, fill it from the frozen corpus, and never point local ingestion at it. The existing scripts (`backend/scripts/create_pinecone_index.py`, `backend/scripts/ingestion_worker.py`, `scripts/delete_pinecone_namespace.py`) read the index from `PINECONE_INDEX`, so setting it targets the demo index → **Epic 1.5**
- [x] `db` — **Roles on Railway Postgres.** **Done 2026-09-30:** `ledger_owner` and `ledger_app` created, migrations 0001 to 0012 run as `ledger_owner`, and the API reads through `ledger_app` (`/health/db` ok). With the Railway superuser, create `ledger_owner` and `ledger_app`, then run migrations as `ledger_owner`. Routine, but a step; P2 and P9 add grants on top → **Epic 1.5**
- [x] `ops` — **Build the demo locally, then ship the database.** **Done 2026-09-30:** ingested locally into `ledger_demo` with the demo keys (Tremblay 18/18 accepted, EDGAR 43 accepted and 15 needs_review), dumped without `alembic_version`, `currencies` and `tenants`, restored onto Railway as superuser; counts match (4 documents, 141 elements, 124 search rows, 18 tokens). Launch the full infra on local (a demo database + the demo Pinecone index), ingest the frozen corpus into both, then dump the demo database and restore it onto Railway. Vectors and citations reference element UUIDs, and PII tokens are HMAC'd, so Railway must run with the same `PII_HMAC_KEY` / `PII_VAULT_KEY` (Infisical) and must never be re-ingested separately. **Run these only after the local demo ingest is done** (schema already comes from `alembic upgrade head` as `ledger_owner`, so the dump is data only and skips `alembic_version` plus `currencies` and `tenants`, which migration 0004 already fills; the superuser restore with `--disable-triggers` keeps the append-only and deferred balance triggers from tripping on load order):
  ```bash
  pg_dump --data-only --exclude-table=alembic_version --exclude-table=currencies --exclude-table=tenants --disable-triggers -Fc <local-demo-db> -f demo.dump
  pg_restore --data-only --disable-triggers -d '<railway superuser public URL>' demo.dump
  ```
  Then copy the matching originals into the Railway volume, and compare row counts → **Epic 1.5**
- [x] `chores` — **Split requirements into worker and API.** **Done 2026-09-30:** `requirements.txt` is now the API set (Railway auto-installs it, image about 180 MB) and `requirements-worker.txt` adds Docling, Presidio, pytest and httpx; local work installs the worker file. `backend/requirements.txt` carries Docling and Presidio for ingestion; split into API and worker files and deploy only the API set on Railway (the worker is never hosted). `$PYDEV` locally keeps both → **Epic 1.5**
- [x] `ops` — **Separate Langfuse project for the demo.** **Done 2026-09-30:** the `demo-ledglens` project exists and the Railway service uses its keys, with `LANGFUSE_TRACING_ENVIRONMENT=demo`; the local demo ingest ran with tracing off. Keep the current Langfuse project for local work; create a new project `demo-ledglens`, and the Railway deploy uses its keys → **Epic 2.3**

### Demo-mode decisions (P2 + P9 spec, decided 2026-09-30)

What the public demo (`DEMO_MODE=1`) disables or changes, and why. Source for the guest-facing note on the demo.

- **Uploading documents is off.** The upload route is not mounted and the demo database role cannot insert into
  document tables. Why: the corpus is shared by every guest, and ingestion spends OpenAI and Pinecone money.
- **Writing to the ledger is off**: no manual postings, reversals, fee runs or GL exports; the Ledger screen hides the
  reversal button and says reversals are off in the public demo. Why: the ledger is append-only, so any public write
  would stay forever and be seen by every guest.
- **Field reviews and AI-posting approvals still work, but only for you.** Your decisions go to per-guest overlay
  tables, merged over the real data only for your session; other guests never see them. Why: a decision in the shared tables would change every other guest's answers and ledger.
- **You only see the AI proposals from your own chats.** Pending counts, approvals on the Ledger screen and the
  document timeline show the proposals your conversations produced, not other guests'. Everything else (documents,
  extracted terms, real postings) is the same shared data for everyone. Why: other guests' proposals would clutter
  your view and reveal what they asked.
- **Your decisions are final.** There is no undo, re-decide or reset for a field review or an approval, the same as
  the real system: a decision is recorded once, and in the real ledger a posting is only ever corrected by a
  compensating reversal, never by editing or deleting it (reversals are off in the demo, see above). Why: an undo
  button would teach the opposite of how the ledger works.
- **Your decisions last 24 hours of inactivity.** If you don't use the demo for 24 hours, your field reviews and
  approvals are deleted and you start from the shared data again; the cleanup runs when a new guest arrives, with no
  background job. Why: the overlays are disposable demo state, and deleting them only frees space, since nobody else
  could see them anyway.
- **An approved AI posting is checked, not recorded.** The ledger's own validation (balanced per currency, accounts
  exist and belong to the tenant, amounts positive) runs on it, and it is shown to you as "demo posting, not
  recorded". Why: the demo database role has no write access to the ledger at all. This amends the backlog's
  "rolled-back `create_posting`", which would have needed that write access.
- **Your feedback is saved, and only the operator reads it** (P5, decided 2026-10-02). Every reply has a thumbs up
  and thumbs down; a click is saved at once, and you can add a comment or change your mind (the latest counts). Known
  personal values in a comment are replaced by tokens before it is stored, the same as in a question. No other guest
  sees your feedback and no screen shows it. Why: feedback is evidence for improving the answers, not content.
- **Each document has a one-line description, and the starter questions follow the document you pick** (P8, decided
  2026-10-02). A citation's "Open page" opens the page inside the app instead of a new browser tab.

### P2 + P9 engineering decisions (settled 2026-09-30, one spec)

- **Scope:** P2 and P9 designed once for the final state; no intermediate grant on `field_reviews` that P9 would undo.
- **Milestones:** M1 code-only (unmount public writes, frontend hides them, decision routes return 403 until their
  overlay lands, the only throwaway code); M2 one migration (both overlays + `ledger_demo` grants); M3 field-review
  overlay; M4 approval overlay; M5 purge + switch Railway to `ledger_demo` + deployed smoke test.
- **Merge approach:** in Python inside each package's `dao.py`; readers take `overlay_guest: UUID | None` (None =
  today's path). Two FastAPI dependencies hold the demo-mode policy: `get_overlay_guest` for reads (no guest = shared data) and
  `require_overlay_guest` for decision writes (400 without a guest in demo mode).
  Rejected: an SQL merge function (logic split across SQL and Python, migrations for every change) and separate demo
  repositories (every reader and the approval path twice).
- **Data:** `guest_field_reviews` (PK guest, run, field) and `guest_tool_decisions` (PK guest, invocation), FKs to
  the real rows, no triggers; `ledger_demo` gets SELECT everywhere, INSERT on `guests`/`chat_turns`/`tool_invocations`,
  UPDATE (`last_seen_at`) on `guests`, INSERT + DELETE on the overlays, nothing else. Role created by hand on Railway
  and by `db_up.sh` locally; later tables the demo writes must grant INSERT explicitly.
- **Approvals:** `ledger.dao.check_posting` runs the account load and `_validate` read-only; decisions carry
  `recorded: bool`; a guest sees and decides only proposals from their own chat turns.
- **Frontend:** learns `demo_mode` from `/config`; dashboard aggregates stay cached and real, only the two pending
  counts are per guest; the Ledger reversal button is hidden.
- **Purge:** `POST /guests` deletes overlay rows of guests not seen for 24 hours; `guests` rows are kept.
- **Rollback:** `DEMO_MODE` off or `DATABASE_URL` back to `ledger_app`; the migration only adds.

### P4 engineering decisions (settled 2026-10-01, from `artifacts/research/2026-10-01-rag-edge-cases.md`)

- **Threshold:** keep one absolute cosine threshold (`MIN_DENSE_SIMILARITY`); a keyword (full-text) hit can no longer open
  the gate on its own, and below-threshold dense hits are dropped before fusion. Recalibrated with a retrieval-only script
  over answerable and junk cases: the highest value that keeps every answerable case, recorded in a report.
- **No LLM sufficiency check now.** The existing deterministic output check (answer must cite; every number must appear in
  what it cites) covers the riskiest failure; an extra model call per turn costs latency and spend. Trigger to add one: the
  eval gate failing on `out_of_corpus` or `false_premise` after the prompt rule lands.
- **Prompt rule:** state only what a cited passage or tool result explicitly says, otherwise refuse.
- **Question without a contract named (chat not scoped):** answer per contract when the corpus has the answer (at most
  four, each cited); ask one clarifying question only when the question is too vague to search (option A). Clarifying
  questions are a new `clarify` event and a `clarified` chat outcome, and may not contain numbers.
- **Refusals are explicit and system-credited:** fixed text plus a `system` citation, never the model's own wording.
- **Evaluation:** golden set gains `category` and `expect` (answer / refuse / clarify) and 20 junk cases (4 each:
  out-of-corpus, false premise, underspecified, nonsense, off-topic). Go/no-go gate (option A): zero over-refusal of
  answerables, junk acceptable rate at least 90% overall and at least 75% per category. `eval_config_hash` gains the
  threshold. Calibration and eval run against the live demo configuration.
- **Not adopted:** a pre-retrieval classifier and a reranker (no evidence they are needed at four contracts).
- **Decided after the first gate run (2026-10-01, spec D9–D16):**
  - **Fixed clarifying text:** the model only decides to ask; the service writes the question from the indexed contract
    titles (this replaces "may not contain numbers" above: the model's text is discarded).
  - **Absence claims are rejected by the output check:** "does not charge X", "there is no X" fail unless a cited source
    says the same words (a pattern list; the LLM sufficiency check stays the upgrade path).
  - **History is context, never a source:** every fact comes from a tool call in the current turn, so a repeated question
    is answered again, not refused.
  - **Nonsense accepts a clarification** as well as a refusal; the keyword-only nonsense case is real nonsense.
  - **Eval runs are isolated and paced:** fresh session ids per run (earlier runs' turns were being fed back as history),
    a pause between cases, one retry after a provider error.

### P5 + P8 engineering decisions (settled 2026-10-02, one spec)

Input: `artifacts/pre-launch-demo-design-sprint.md` (local) is a plan with no test results yet; it supplies the journey
steps to pass (2, 3, 5, 8) and the "feedback in under 30 seconds" target.

- **Feedback rows are append-only, latest wins.** Table `chat_feedback`: each thumb click or comment inserts a row that
  carries the rating; readers take the latest per guest and turn. `ledger_demo` gets an explicit INSERT and nothing else.
- **Prompt version is not copied:** the feedback row references the chat turn, which is immutable and already holds
  prompt, model and graph version.
- **Feedback on every recorded reply:** answers, refusals and clarifying questions. Client errors and rate-limit
  messages have no turn, so no control.
- **The final chat event carries `turn_id`** so the browser can address the turn.
- **Abuse bound without a second limiter:** the turn must belong to the guest (404 otherwise), and at most 5 feedback
  rows per guest and turn (429).
- **Comments are tokenised** with the known-value tokeniser before storage, capped at 1000 characters.
- **Read by the operator with SQL only:** no read endpoint and no dashboard count; P7 joins the table by chat turn.
- **Descriptions live in a separate insert-only table** `document_descriptions`, filled by the migration by
  `document_key`. A column on `documents` was rejected: its append-only trigger blocks the UPDATE needed to fill it.
- **Starter questions follow the selected document:** a frontend constant keyed by `document_key`; four across the
  documents when none is selected. Every starter is an answerable `"retrieval": true` case in `tests/eval/golden.json`.
- **Citations carry `document_id`** so "Open page" opens the in-app viewer the chat screen already has.
- **Not adopted:** the end-of-chat feedback prompt (optional in the backlog).
- **Operator runbook:** the migration's Railway steps go in both `backend/script.demo.md` (raw queries) and
  `backend/script.demo.sh` (subcommands); both stay local.

### Answer-reliability findings from the starter pre-check (2026-10-02, fixed before P5 + P8 was built)

Asking the new starter questions locally against the demo configuration showed that answerable questions were being
refused some of the time. The P4 gate missed it: it asked each question once and never scoped to a document. Three
causes were traced with the tool calls and the verification results logged, and fixed:

- **Derived numbers in the tool output** (`d912986`). The contract-fields tool gave the model `rate_bps`; the model
  sometimes wrote "0.55% (55 basis points)"; no cited source contains "55", so the output check rejected the answer and
  the retry refused. The tool now sends only `rate_text` and `band_text`. Fee-schedule questions scoped to a document
  were refused in 1 to 3 of 4 attempts before.
- **Terse search queries under the relevance floor** (`cd6641b`). The agent rewrites a question into keywords ("fees",
  "fee calculation"), which score 0.31 to 0.39 against a document whose passages score 0.68 for the full question; the
  0.46 floor was calibrated on full questions, so the search returned nothing. Search now keeps a passage that is
  relevant to the model's query or to the guest's own question. Junk questions still score under the floor.
- **List numbering read as figures** (`f4bfa4f`, `d992d22`). Once every contract returned passages, "What is the
  management fee?" was answered as a numbered list and the check rejected the markers 2, 3 and 4. Decision: a
  multi-contract answer is a list of per-contract sections (a schema field), each checked against its own citations
  only; the service adds each contract's title as the heading. If a section still fails after the retry, the verified
  sections are answered and the failing one is dropped. Before this, the P4 runs passed that case on an answer covering
  one contract of four.
- **Eval harness** (`5b84509`): cases marked `"scoped": true` are asked a second time limited to their document; the
  12 starter questions are golden cases (37 cases, 49 questions per run).
- **Result under configuration `5bfdd62942f4`** (the answer prompt changed, so the hash did): run `5683f35b` 48 of 49
  (one refusal), run `267ae961` 49 of 49 with junk 21 of 21. Reports: `backend/reports/eval-5bfdd62942f4*.json`.
- **Known and accepted (decided 2026-10-02):** an answerable question is still refused occasionally. In run `5683f35b`
  it was `calamos-first-tier`, asked with no document selected; the same question was answered 10 of 10 when traced, so
  the cause is not known. No more tuning before real guests use the demo; P5 feedback and P7's usage log will show how
  often it happens. The gate's zero-refusal rule therefore fails on some runs.
- **Also seen:** the OpenAI account ran out of credits during a gate run (every turn then ends in `error`). The spend
  cap and balance alert in P3 are still open.


### Deferred

- [ ] `ops` — P6 Sentry on backend and frontend: the code is merged and reports only when `SENTRY_DSN` / `VITE_SENTRY_DSN` are set; not yet verified on the deployed demo → **Epic 2.3** (backlog P6)
- [ ] `api` — P3 remainder: OpenAI and Pinecone spend caps, the Railway usage limit, and the OpenAI tokens-per-minute backoff (raise the tier or show "busy, try again") → **Not epic-tracked** (backlog P3)
- [ ] `design` — compressed 4-day design sprint on P4, P5, P8, then 5-person test of the journey map → **Not epic-tracked** (pre-launch triage)
- [ ] `ops` — Vercel Production switch at `/promote-release` (see the scope item above) → **Not epic-tracked** (deploy note)

### Reference

- `artifacts/product-backlog.md` — "Pre-launch sprint"
- `artifacts/pre-launch-demo-design-sprint.md` — design sprint plan and journey self-check (local file, not tracked)
- `artifacts/pre-demo-launch-candidates.md` — the raw candidate list (local file, not tracked)

## [Sprint — feat/demo-ready] · Release readiness before `/promote-release` — Closed

**Started — 2026-09-26 · branch: `feat/demo-ready`.**
**Closed — 2026-09-29.** Merged into `preview` as PR #8 (`9c50726`, 92 commits). The three unchecked scope
items below moved to Deferred; the next sprint is `feat/pre-launch-demo`.

### Scope

- [x] `assistant` — **key decision first:** the answer for a contract with no billing household (golden case `fund-not-comparable`) → **Not epic-tracked** (live-run finding). Decided option A, built with N11: a fixed message with a `system` citation; the golden case gets `expect_system_notice`
- [x] `frontend` — human review loop: dashboard "to review" link → the fields awaiting review → decision logged append-only → **Not epic-tracked** (live-run finding)
- [x] `ops` — tracing with Langfuse (`artifacts/research/2026-09-24-tracing-stack.md`) → **Epic 2.3** (Week 2). Built 2026-09-27 (one trace per chat turn and per extraction run, `chat_turns.trace_id`, tracing off without keys and in tests, PII boundary tested). Live-verified 2026-09-29 against the re-ingested corpus — see below
- [x] `frontend` — UI fixes: chat message spacing, markdown rendering in answers, general pass → **Not epic-tracked** (live-run findings)
- [x] `frontend` — landing page copy: replace the tax-slip / Form 941 demo with the fee-contract product → **Not epic-tracked** (live-run finding)
- [x] `frontend` — ledger and dashboard read real data; approvals from chat and the review screen; keyboard selection, focus styles, live API status → **Not epic-tracked** (UI audit 2026-09-26)
- [x] `api` — `/reviews` queue and decisions over `field_reviews`; account names on posting and proposed entries → **Not epic-tracked** (UI audit 2026-09-26)
- [x] `frontend` — ledger logo in the app chrome; dashboard tiles and corpus telemetry on real stats; in-app pdf.js viewer on Documents and a two-pane, paginated Review → **Not epic-tracked** (UI review round 2, 2026-09-26)
- [x] `api` — cached `/stats` (TTL + invalidation + ETag) and `/config`; immutable caching for original PDFs → **Not epic-tracked** (UI review round 2, 2026-09-26)
- [ ] `audit` — real-time audit log → **Not epic-tracked** (fintech reframing, backlog D6)
- [x] `assistant` — behaviour under uncertainty: what the model does when an answer depends on an extracted field still awaiting review → **Not epic-tracked** (fintech reframing, backlog N11)
- [x] `api` — guests: `X-Guest-Id` attribution on chats, reviews and approvals → **Not epic-tracked** (fintech reframing, backlog N19)
- [x] `frontend` — chat optionally scoped to one document → **Not epic-tracked** (fintech reframing, backlog N12)
- [x] `frontend` — contract profile panel (structured client profile) → **Not epic-tracked** (fintech reframing, backlog N17)
- [x] `frontend` — audit panel in the chat session (rest refreshed) → **Not epic-tracked** (fintech reframing, backlog N13)
- [x] `frontend` — per-document ledger timeline (ingestion to posting) → **Not epic-tracked** (fintech reframing, backlog N14)
- [x] `docs` — source URLs added for every competitor claim used in demo copy; two unsourced claims corrected (Ethoca's acquisition price, the "zero-hallucination" guarantee's attribution) → **Not epic-tracked** (fintech reframing, backlog N5)
- [x] `frontend` — reframed copy for the fintech audience: billing reconciliation, extraction anomaly queue, AI decision audit trail, the citation promise, and a 3-layer (ops/governance/audit) narrative on the landing page → **Not epic-tracked** (fintech reframing, backlog N6-N10)
- [x] `frontend` — landing hero: animated ops/governance/audit product visual (CSS-only, respects `prefers-reduced-motion`) → **Not epic-tracked** (fintech reframing, backlog N18)
- [x] `docs` — "Fee Agreement Audit" demo script (the WealthBar/CI Direct BCSC enforcement pattern, reversed): contract → gap → proposal → approve → post, walked end to end live against the re-ingested corpus; no new seed data needed — `seed_demo.py`'s existing Tremblay fee-schedule/contract mismatch (0.85% contract vs 0.80% billing, $400/year) is the gap the script demonstrates → **Not epic-tracked** (fintech reframing, backlog N15)
- [ ] `ops` — key metrics from the tracing integration: tokens per query and result, response latency → **Epic 2.3** (with the Langfuse tracing item above)
- [ ] `test` — automated Playwright test: citation click shows the cited section with the quote highlighted (D18) → **Not epic-tracked**
- [x] `documents` — security review of the redaction boundary; close the street-address gap before anything reaches OpenAI, Pinecone or traces → **Not epic-tracked** (live-run finding). Done 2026-09-27: street addresses and postal codes tokenised in documents; unknown emails, phones, SINs, cards, IBANs, addresses and postal codes tokenised in chat questions (Luhn-checked, amounts and fee terms left readable). Report: `artifacts/research/2026-09-27-redaction-boundary-review.md`

### Required once the demo-ready state is reached — done 2026-09-29

- [x] **Clear the database and re-ingest every document.** `documents` (and everything cascading from it — versions, elements, extraction runs, chat turns, tool invocations, guests) is append-only at the trigger level (`forbid_mutation()`), so this meant dropping and recreating `ledger_dev` itself (`DROP DATABASE ... WITH (FORCE)`; `ledger_test` untouched), re-running all 12 migrations, reseeding billing via `seed_demo.py`, clearing the stale Pinecone namespace (137 orphaned vectors — `scripts/delete_pinecone_namespace.py`, new script, parameterized by namespace) and the on-disk originals cache, then re-uploading the 4-document demo corpus (`nomura-tax-free-colorado-ima`, `aim-global-trends-advisory`, `calamos-emerging-market-equity`, `tremblay-ima`) and re-running the ingestion pipeline. All 4 reached `ready`. Confirmed `STREET_ADDRESS`/`POSTAL_CODE` tokens present in `pii_tokens` and absent from `document_elements.text_redacted`, with one residual NER recall miss noted (a Quebec-format residential address in the synthetic Tremblay agreement wasn't caught, while a US-format business address in the same run was — Presidio recall gap, not a regression). The pre-fix `e2e-okafor-agreement` test upload (not backed by any script/fixture) was not recreated. Then **re-ran the golden set**: first pass surfaced a real (pre-existing, unrelated to re-ingestion) test-harness bug — `tests/eval/test_golden.py` read `PII_HMAC_KEY`/`PII_VAULT_KEY` via `config.require(...)`, which the session-scoped `document_settings` autouse fixture overwrites with random per-run keys for hermetic unit tests; whenever an eval case's cited quote happened to contain a real vault token, decrypting it with the wrong key crashed the turn (`cryptography.fernet.InvalidToken`). The bug was latent before — the pre-reset corpus's citation boundaries never happened to include a tokenised substring — and was only exposed because re-extraction changed the `calamos-top-tier` case's returned quote to include one. Fixed (`tests/eval/test_golden.py`: read the real keys from `os.environ` directly, bypassing the fixture). After the fix: `refusal_ok 1.0, citation_hit 1.0, numbers_ok 1.0` on two consecutive runs — an improvement over the 2026-09-24 baseline (0.875/0.875), correctly reflecting the N11 fix for `fund-not-comparable`. Extraction field accuracy 9/12, unchanged.
- Accepted gap: a person's name typed in chat that appears in no ingested document is sent to the model untokenised.
- Deferred gaps: account numbers (other than IBAN / US bank numbers) and dates of birth are not tokenised.
- [x] **Live tracing run** (against the re-ingested corpus): confirmed a `chat`-tagged trace (`session_id` matches, 26 observations covering graph steps and model calls) whose Langfuse trace id matches `chat_turns.trace_id` in Postgres exactly, and `extraction`-tagged traces whose `run_id` metadata matches `extraction_runs.id`.

### Deferred

- [ ] `audit` — real-time audit log → **Not epic-tracked** (fintech reframing, backlog D6)
- [ ] `ops` — key metrics from the tracing integration: tokens per query and result, response latency → **Epic 2.3**
- [ ] `test` — automated Playwright test: citation click shows the cited section with the quote highlighted (D18) → **Not epic-tracked**

### Reference

- `artifacts/product-backlog.md` — "Next sprint — release readiness before `/promote-release`"

## [Sprint — feat/doc-intelligence] · Document Intelligence MVP on contracts

**Verified live 2026-09-24** against the real OpenAI and Pinecone, plus an end-to-end UI test in
Chrome. Golden set: numbers 1.0, refusals 0.875, citations 0.875 (`backend/reports/eval-fdfec82a79e3.json`).
268 automated tests.

### Completed

- `design` — re-scope from tax slips to investment advisory contracts (research D1–D19), design spec and three implementation plans → **Not epic-tracked** (PureFacts alignment; re-scopes Iteration 3)
- `documents` — PDF intake checks (magic bytes, text layer; scans rejected with 422), content-addressed storage, append-only documents, versions and events → **Epic 2.1** (Iteration 3)
- `documents` — Docling parse into elements with page grades; Presidio PII tokens (deterministic HMAC, encrypted vault, spaCy `en_core_web_md`) before any text leaves the machine → **Epic 2.1** (Iteration 3)
- `ingestion` — staged worker pipeline (parse_redact → index → extract) with advisory locks, retries and an event log → **Epic 2.1** (Iteration 3)
- `contracts` — cited structured extraction; each field routed `accepted` or `needs_review` by grounding, validators and page grade; only accepted fields are served → **Epic 2.1**, **Epic 2.2** (Iteration 3)
- `retrieval` — current versions indexed into Postgres full-text and Pinecone; hybrid search with rank fusion, a stale-vector filter and a relevance gate (`MIN_DENSE_SIMILARITY` 0.43, calibrated on the live golden set) → **Epic 2.2**, **Epic 2.3** (Iteration 3)
- `assistant` — LangGraph agent streamed over SSE; every number in an answer verified against its citations; chat audit trail → **Epic 2.3** (Iteration 3)
- `assistant` — contract-fields and contract-vs-billing tools (IDs only, `fee_math` does the arithmetic), forced `list_documents` → compare sequence, and the leakage correction proposed for human approval; every call in `tool_invocations` → **Epic 2.5** (Iteration 3)
- `frontend` — documents and chat screens wired to ingestion and SSE chat; citation chips open the PDF on the cited page → **Epic 2.4** (Iteration 3)
- `eval` — golden set (8 Q&A plus extraction truths) and harness; privacy test proving no raw PII reaches embeddings or the chat model; end-to-end UI test → **Epic 2.6** (Iteration 3)
- `config` — every deployment, model and tuning setting read from `backend/.env` (`.env.example` lists them all) → **Not epic-tracked**
- `docs` — README live-run results and current status; backlog ticked → **Epic 2.6** (Iteration 3)

### Deferred

- `assistant` — **key decision:** show the tool's reason for a contract with no billing household, or keep the generic refusal and change the golden case → **Not epic-tracked** (live-run finding)
- `frontend` — chat message spacing, broken review path (dashboard link to an all-green page), markdown rendering in answers and quotes, landing page copy → **Not epic-tracked** (live-run findings)
- `documents` — parser heading nesting, sample title mismatch, highlighting the quoted text on the PDF (D18) → **Not epic-tracked**
- `ops` — tracing and observability → **Epic 2.3** (Week 2)
- `eval` — CI eval gate, LLM-judge escalation cascade, review UI for `needs_review` fields → **Not epic-tracked** (specified in the spec, not built)
- `assistant` — agent serving upgrade (worker + Postgres checkpointer + resumable stream) → **Not epic-tracked**
- `infra` — Aurora deployment → **Epic 1.5**

## [Sprint — feat/ledger] · Ledger hardening + revenue book of record

### Completed

- `design` — industry research (`artifacts/research/2026-09-22-ledger-engineering.md`) and sprint spec → **Not epic-tracked** (PureFacts alignment)
- `db` — Postgres 18, owner/app roles, tests run as the least-privilege role → **Epic 1.1**
- `db` — append-only history, per-currency balance, ≥1 debit/credit, tenant and mirror checks in Postgres → **Epic 1.2**
- `api` — idempotent `POST /postings` with fingerprints, replay/422/409/400 contract, read endpoints → **Epic 1.3**
- `test` — concurrency proof against a live multi-worker server → **Epic 1.4**
- `api` — compensating reversal endpoint → **Epic 1.7**
- `billing` — households, versioned fee schedules (temporal keys), reproducible fee runs → **Not epic-tracked** (PureFacts alignment)
- `governance` — AI tool-invocation audit and human approval before posting → **Epic 2.5** (governance tables; chat wiring deferred)
- `reporting` — reproducible GL-ready export → **Not epic-tracked** (PureFacts alignment)

### Deferred

- `infra` — Aurora deployment (verify Postgres 18 support) → **Epic 1.5**
- `ops` — correlation-ID logging + CI gate → **Epic 1.8**
- `billing` — fee corrections (reverse and re-bill), advisor compensation → **Not epic-tracked**
- `recon` — statement-vs-ledger reconciliation matcher → **Epic 2.2**

## [Sprint 2 — Closed] · Ledger DB Core

**Closed — 2026-09-06.** Epics 1.1 and 1.2 fully shipped, database side only.
No feature branch — predates `/start-sprint`/`/end-sprint` tooling, committed
directly to `preview` (2026-09-06).

### Completed

- `design` — ledger DB core design spec + validating schema research (three-table
  shape, direction-enum vs. signed-amount decision) → informs **Epic 1.1, Epic 1.2**
- `chores` — implementation plan for the ledger DB core → **Epic 1.1, Epic 1.2**
- `db` — `accounts`/`postings`/`entries` schema → **Epic 1.1**
- `db` — Alembic environment wired to app config → **Epic 1.1** (migration tool decided and wired)
- `db` — DB dependencies and `DATABASE_URL` config → **Epic 1.1**
- `db` — idempotent local Postgres setup script (`db_up.sh`) → **Epic 1.1** (local dev setup)
- `db` — deferred constraint trigger enforcing posting balance — a real
  `CREATE CONSTRAINT TRIGGER ... INITIALLY DEFERRED`, not a plain `AFTER
  INSERT` trigger → **Epic 1.2**
- `db` — DB session factory (SQLAlchemy 2.0 autobegin semantics) → **Epic 1.2** (atomic write pattern)
- `db` — ledger DAO (`create_account`, `create_posting`) + balance-invariant
  tests → **Epic 1.2** (unit tests: balanced succeeds, unbalanced rejected, zero partial rows)
- `db` — migrations wired into `db_up.sh`, local setup documented in README → **Epic 1.1**

### Deferred

- `api` — `POST /postings` idempotent endpoint → **Epic 1.3**
- `db` — concurrency + idempotency stress test → **Epic 1.4**
- `infra` — Aurora deployment → **Epic 1.5**
- `docs` — README with captured stress-test numbers → **Epic 1.6**

### Reference

- `docs/superpowers/specs/2026-09-06-ledger-db-schema-design.md`
- `docs/superpowers/plans/2026-09-06-ledger-db-core.md`
- `artifacts/ledger-schema-research.md`
- `artifacts/product-backlog.md` — Epics 1.1–1.6 (Week 1 — Ledger Core)

---

## [Sprint 1 — Closed] · UI Design Pipeline & Static Frontend

**Closed — 2026-09-05.** Design-to-mockup-to-static-UI pipeline completed and
shipped. **Not epic-tracked** — this work predates `artifacts/product-backlog.md`'s
epic numbering (which only covers the ledger core and document-intelligence
phases); no backlog epic exists to link these items to.
No feature branch — predates `/start-sprint`/`/end-sprint` tooling, committed
directly to `preview` (2026-09-03 to 2026-09-05).

### Completed

- `design` — UI design pipeline spec (competitor research → template → Stitch → static React)
- `design` — UI research artifacts: competitor UX analysis, template sourcing,
  Stitch prompts + generation log
- `frontend` — static React UI for landing, dashboard, chat, documents, and
  ledger screens
- `frontend` — motion and visual polish on the landing page
- `frontend` — OpenGraph integration, continued landing page redesign

### Reference

- `docs/superpowers/specs/2026-09-03-ui-design-pipeline-design.md`
- `artifacts/ui-research/` — competitor-ux.md, template-selection.md, stitch-prompts.md
- `artifacts/ui-research/stitch/` — shipped mockups (chat, dashboard, landing, ledger-postings)

---

## [Restart] — 2026-08-31

Repo restarted as Fintech Ledger + Document Intelligence — a double-entry
ledger core paired with a document-intelligence chat feature, replacing the
prior ML/hackathon project in this repository.
