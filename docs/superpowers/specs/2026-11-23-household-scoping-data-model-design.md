# Household scoping data model (task A)

Date: 2026-11-23 · Sprint: `feat/ledger-reframe` (W4) · Status: implemented
Related: `2026-11-23-permission-matrix.md` (approved), research in `artifacts/research/` (2026-11-20 household scoping, 2026-11-21 tool permissions, 2026-11-23 matrix validation and seed-data sources).
Feeds: task G (household backfill), H (tool and retrieval scoping), I (row-level security), C2 (scope chip), J (deploy).

## Intent
The product is governed AI for actions that move money. This sprint's line in the sand (Sun 2026-11-29) is: the deployed demo runs the new UI, and chat stays inside the selected household. To prove that, the system needs to know who is asking (a user with a role) and which households that user may see, and every client document needs a household or an explicit reason it has none. This design adds only that: users, entitlements, a document scope, and a token session. Nothing else changes.

## Goals
- A static set of seeded users with roles; one function answers "which households may this user see".
- Every document is `client` (has a household), `firm` (shared, no household) or `unassigned` (not yet triaged, invisible to client-mode chat and fee proposals).
- A "sign in" button that starts a long-lived session for a chosen seeded user; the server resolves role and households from the database on every request and tool call.
- The permission matrix is implemented as data the code checks, so tasks H and I do not invent their own rules.
- A leak test can act as user A or user B using real tokens.

## Non-goals
- Real sign-in: passwords, OAuth, an identity provider, sign-up, password reset (later sprint).
- Per-household roles (advisor on one household, read-only on another).
- A billing-unit or billing-group table. `household_fee_assignments` stays as it is; a group can be added later without breaking it.
- Maker-checker (proposer cannot approve). That is W6 item 4.
- Per-value limits on permissions ("refund under $50"). Amount rules belong to the policy gate.
- Row-level security policies (task I) and the scope chip UI (C2); this design only makes them possible.

## Anti-goals (failure even if it works)
- Role or household list read from the token, a request body, or model output. They are always looked up fresh in the database.
- The demo guest turning into one of these roles. The guest stays a separate mode entitled to all demo households (decision J).
- A cross-household path that works because nobody remembered to add the check (the central check is the point).

## Constraints
- Postgres 18, Alembic migrations (latest is `0017_x1_verification.py`); `ledger_owner` migrates, `ledger_app` runs the API with SELECT/INSERT only; the ledger imports no other package; no DB access outside each package's `dao.py`; routes stay thin.
- New migrations must also be applied to the Railway demo database and recorded in `backend/script.demo.md` and `script.demo.sh`.
- No new Python dependency is expected (tokens use stdlib `secrets` and `hashlib`).
- `ledger_app` has SELECT/INSERT only: session expiry and revocation must work with inserts (see Sessions).

## Approaches considered
1. **Role on the user, links only for advisors books (chosen).** `users.role` plus `user_households`. Billing ops and compliance get all households from their role, so there are no rows to maintain, and one function answers the question for every caller.
2. Materialized entitlements, one row per user per household for everyone. Uniform checks and a plain list for row-level security, but each new household needs rows for every firm-wide user and a missed insert silently hides data.
3. Per-household roles. Most flexible, over-built for 4 roles and a demo.
Chosen by the owner: approach 1. Reason: least to maintain and one function to test.

## Design

### Tables (new, in the migration owned by this task)
- `users(id, tenant_id, email_or_handle, display_name, role, active, created_at)`. `role` is an enum: `advisor | billing_ops | compliance | admin`. Static rows, inserted by the seed.
- `user_households(user_id, household_id, created_at)`, primary key `(user_id, household_id)`. Only meaningful for `advisor`.
- `user_sessions(id, user_id, token_hash, created_at, expires_at)`. Token is random, shown once, stored hashed. Insert-only; "revoked" is a separate insert-only row or a later mechanism (see Sessions), because `ledger_app` cannot UPDATE.
- Document scope (AMENDED 2026-11-23 while planning): `documents` is append-only (a trigger rejects UPDATE, see migration 0015), so a `scope` column on it could be set at insert but never backfilled or reassigned, and "assign a document to a household" must be a runtime operation. Scope therefore lives in an insert-only side table, as document descriptions do: `document_placements(id, document_id, scope, household_id, placed_by, placed_at)` with `scope` an enum `firm | client | unassigned` and a check constraint that `scope='client'` holds exactly when `household_id IS NOT NULL`. The current placement of a document is its latest row, exposed by the view `document_current_placement`. Every document has at least one placement: the ingest DAO writes the first (`client` when a household is given, else `unassigned`) and the migration backfills existing documents the same way. `documents.household_id` stays as ingested and is no longer the source of truth for scope; task G places documents through `place_document`.

### The one function
`allowed_households(user) -> list[UUID]`, in a new `app/access/dao.py` package:
- `advisor`: rows in `user_households` for that user.
- `billing_ops`, `compliance`: every household in the user's tenant.
- `admin`: empty (admin manages entitlements, sees no client data).
Everything (tool checks, retrieval filter, route lookups, later row-level security) calls this and nothing else.

### The permission check
The approved matrix is stored as a small table in code (role by operation to `none | own | all | all_read`), in a framework-free file `app/access/matrix.py`. `can(user, operation)` returns the level; `allowed_households` applies it to household scope. Each tool declares one required operation (task H wires it into `ToolSpec` and `execute()`). Fresh DB lookup on every call; nothing is cached on the token.

### Sessions
- `POST /session` with a seeded user handle returns a long-lived token. Because there is no real sign-in this sprint, this endpoint exists only when demo sign-in is enabled by a setting, and is off by default outside the demo and tests.
- A request with `Authorization: Bearer <token>` resolves to a user via `user_sessions` (hash compare, expiry check) and then to role and households by fresh lookup.
- Revocation is a design call left to the builder under the insert-only constraint (an insert-only revocation row, or expiry only). Expiry is long (days), not forever.
- No token, or the demo guest header, resolves to the guest mode, entitled to all demo households, with no role.

### Seed data
- 4 or more seeded users: at least 3 advisors with disjoint households (about 8-10 demo households split between them), one billing ops, one compliance, one admin. Realistic names for the domain, no real persons.
- About 8-10 demo households take subsets of the 102 SEC advisory agreements (documents with `scope='client'`); a handful of agreements stay `unassigned`; a few firm documents (templates, policies) are `firm`. Task G chooses which agreements go where and ships the migration, the seed script and the Railway scripts.
- External datasets were surveyed (see `2026-11-23-seed-data-sources.md`): nothing covers this end to end, so the seed is written by hand. Names can use a generator; the agreements are the real corpus.

### Error behaviour
An ID outside the caller's scope behaves as "does not exist" (404 on routes, "not found" to the model); 403 only where the caller legitimately knows the object and the role lacks the action.

## Scope calls made after the builder check
Owner decisions are marked (owner); the rest are my calls and can be reversed.
- **Guest (owner, decision J):** the guest may do exactly what it does today on the public demo, and stays outside the role matrix. `can()` is only for users; code that serves a guest keeps today's behaviour.
- **Tenant:** a session carries its user's `tenant_id`; there is one demo tenant. All existing queries are already tenant-scoped, so cross-tenant access is not introduced.
- **Enforcement scope (my call):** this task delivers the `app/access/` package, the migration, the seed, `POST /session` and a `current_principal` FastAPI dependency (resolves token, guest header or neither to a principal). It does NOT put auth on existing routes: a request with no token keeps working as the guest, so the demo behaves as today. Task H adopts the dependency on the routes and tools it scopes.
- **Backfill default (my call, amended):** the migration inserts one placement per existing document: `client` where `household_id` is set, `unassigned` where it is null. Task G places the real mapping afterwards by inserting newer placements.
- **Vector metadata (my call):** copying `household_id` and `scope` into Pinecone metadata and the full-text filter belongs to task H, not this task.
- **Assigning users to households (my call):** the permission exists in the matrix as data, but no endpoint is built this sprint; the seed is the only way to link users. A revoke path (tombstone column or a DELETE grant) is decided when an admin screen exists.

## What is left to the builder
Revocation mechanism, token length and lifetime, table and index naming, whether `app/access/` also holds the session DAO, the exact enum migration steps, and the layout of the leak-test fixtures.

## Skills and research that informed this
- domain-driven-design: users, entitlements and sessions live in a new `access` package that depends only on `ledger` and `billing` ids; households stay in `billing`.
- ddia-systems: derived data and consistency: the single resolver function removes the stale-entitlement class of bugs; no permission claims are cached.
- supabase-postgres-best-practices: access rules in constraints (the scope check) and the future row-level-security setting is transaction-local, driven by `allowed_households`.
- Research: OWASP LLM06 and AISVS 5.2 (tools act with the user's authority), 2026-11-21 tool permission research, 2026-11-20 household scoping research.
