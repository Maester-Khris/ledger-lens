# Household Scoping Data Model Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add seeded users with roles, advisor-to-household entitlements, insert-only document placements (firm / client / unassigned) and a token session, so tools, retrieval and row-level security (tasks H, I) can ask one function which households a caller may see.

**Architecture:** A new `app/access/` package (pure types and the permission matrix, models, one DAO) depending only on `ledger` and `billing`. Two additive migrations (0018 access tables, 0019 document placements). A `get_principal` dependency in `app/deps.py` resolves a bearer token, the guest header or nothing into a `Principal`; existing routes are NOT changed, so the demo behaves as today. Role and households are looked up in the database on every resolution, never read from the token.

**Tech Stack:** Python 3.12 env at `/home/niki/Documents/workenv/pydev`, FastAPI, SQLAlchemy 2.0 (autobegin, no explicit `session.begin()`), Alembic, PostgreSQL 18, pytest.

**Spec:** `docs/superpowers/specs/2026-11-23-household-scoping-data-model-design.md` (amended 2026-11-23: scope is a side table, not a column) and `docs/superpowers/specs/2026-11-23-permission-matrix.md`.

**Lenses applied:** domain-driven-design (own `access` package, ids across packages), clean-architecture (pure matrix and types inward; FastAPI and SQL at the edge), clean-code (small functions, named levels not strings), ddia-systems (derived permissions looked up fresh, no cached claims), supabase-postgres-best-practices (constraints and views in the schema, grants explicit), test-driven-development (every task starts with a failing test).

## Global Constraints
- Run tools as `/home/niki/Documents/workenv/pydev/bin/<tool>` from `backend/`; never create a `.venv`. Prerequisite: `./backend/scripts/db_up.sh` (creates `ledger_dev`/`ledger_test`, runs migrations).
- Type hints on every signature; dataclasses for DTOs, no raw dicts; SQLAlchemy sessions autobegin.
- Layering: routes thin; DB access only in a package's `dao.py`; `app/access` imports `ledger` and `billing` only; pure logic in framework-free files (`access/types.py`, `access/matrix.py`).
- `ledger_app` has SELECT and INSERT only: no UPDATE or DELETE on any new table. The public demo role `ledger_demo` reads everything and writes only where explicitly granted.
- `documents` is append-only (UPDATE rejected by trigger): never write to it in this plan except through existing insert paths.
- No new Python dependency (stdlib `secrets`, `hashlib`). No new npm package.
- Conventional commits, one commit per logical change, stage files explicitly, never commit to `main` or `preview`. No AI attribution lines.
- Existing routes get NO auth requirement in this plan. A request without a token behaves exactly as today.

## Review Focus
1. Expired token → 401, never a silent fall-through to guest (Task 5 test).
2. `Authorization` header present but malformed or unknown → 401, not guest (Task 5).
3. Valid token of a deactivated user → 401 (Tasks 4, 5).
4. A role or entitlement change takes effect on the very next call with the same token (Task 4, via owner session).
5. A token from one tenant used against another tenant's request → 401 (Task 5).

---

### Task 1: Roles, operations and the permission matrix (pure)

**Files:**
- Create: `backend/app/access/__init__.py` (empty), `backend/app/access/types.py`, `backend/app/access/matrix.py`
- Test: `backend/tests/test_access_matrix.py`

**Interfaces:**
- Produces in `types.py`: `Role(str, Enum)` = `advisor | billing_ops | compliance | admin`; `Operation(str, Enum)` = `chat_read_client_docs, read_firm_docs, see_unassigned, assign_document, propose_fee, approve_fee, reverse_posting, view_ledger, access_log, gl_export, assign_users`; `Level(str, Enum)` = `none | own | all | read_all`; `@dataclass(frozen=True) Principal(kind: Literal["user","guest","anonymous"], tenant_id: uuid.UUID, user_id: uuid.UUID | None = None, role: Role | None = None, guest_id: uuid.UUID | None = None)`.
- Produces in `matrix.py`: `MATRIX: dict[tuple[Role, Operation], Level]`, `level(role: Role, operation: Operation) -> Level`, `can(role: Role, operation: Operation) -> bool` (level is not `none`).

- [ ] **Step 1: Write the failing tests** in `test_access_matrix.py`: (a) `test_matrix_matches_the_approved_spec_table`: parse the table in `docs/superpowers/specs/2026-11-23-permission-matrix.md` (rows start with `|`, columns Advisor, Billing ops, Compliance, Admin), map each row label to an `Operation` through a dict in the test (e.g. "Chat and read client docs" → `chat_read_client_docs`), map cells `N→none`, `own→own`, `all→all`, `all (read)→read_all`, any cell starting with `Y→all`, and assert `level(role, op)` equals it for all 44 cells; (b) `test_every_role_and_operation_has_a_level` asserts `len(MATRIX) == 44`; (c) `test_admin_cannot_read_client_docs_or_approve_fees` asserts `can(Role.admin, Operation.chat_read_client_docs)` is False and `can(Role.billing_ops, Operation.approve_fee)` is True.
- [ ] **Step 2: Run to verify failure:** `cd backend && /home/niki/Documents/workenv/pydev/bin/pytest tests/test_access_matrix.py -v` → FAIL (ModuleNotFoundError `app.access`).
- [ ] **Step 3: Implement** `types.py` and `matrix.py` per the Interfaces block; `MATRIX` is a literal table copied from the spec, no logic.
- [ ] **Step 4: Run again** → PASS (3 tests).
- [ ] **Step 5: Commit** `git add backend/app/access backend/tests/test_access_matrix.py` · `feat(access): roles, operations and the approved permission matrix`.

---

### Task 2: Users, entitlements and sessions (migration 0018 + models)

**Files:**
- Create: `backend/alembic/versions/0018_access_users_sessions.py` (revision `0018_access_users_sessions`, down_revision `0017_x1_verification`), `backend/app/access/models.py`
- Test: `backend/tests/test_access_schema.py`; extend nothing else (the existing `tests/test_migrations.py` round-trip must pass unchanged).

**Interfaces:**
- Consumes: `Base` from `app.ledger.models`, `Role` from Task 1, tables `tenants`, `households`.
- Produces in `models.py`: `User(id, tenant_id, handle: str, display_name: str, role: Role, active: bool, created_at)` with unique `(tenant_id, handle)`; `UserHousehold(user_id, household_id, created_at)` primary key `(user_id, household_id)`; `UserSession(id, user_id, token_hash: str unique, created_at, expires_at)`. Postgres enum type name `user_role`.

- [ ] **Step 1: Write failing tests** in `test_access_schema.py` (use `db_session`, `tenant_id`, `owner_session` fixtures; build rows with a small `make_user(session, tenant_id, role, handle=None)` helper added to `tests/support.py`): `test_duplicate_handle_in_a_tenant_is_rejected` (IntegrityError sqlstate `23505`); `test_the_same_handle_is_allowed_in_two_tenants`; `test_user_household_pair_is_unique`; `test_app_role_cannot_update_users` (an UPDATE through `db_session` raises `ProgrammingError`, as in `test_billing_schema.py`); `test_demo_role_can_insert_sessions_but_not_users` (use `config.TEST_DEMO_DATABASE_URL` engine as `tests/test_demo_role.py` does: INSERT into `user_sessions` ok, INSERT into `users` raises `ProgrammingError`).
- [ ] **Step 2: Run to verify failure:** `pytest tests/test_access_schema.py -v` → FAIL (no table `users`).
- [ ] **Step 3: Implement** migration 0018 creating enum `user_role`, tables `users`, `user_households`, `user_sessions` (FKs to `tenants`, `users`, `households`); `GRANT INSERT ON user_sessions TO ledger_demo` (SELECT on the new tables comes from the default privileges in 0013; app-role SELECT/INSERT from 0003). Downgrade drops tables then the enum. Implement `models.py` per Interfaces. Follow the style of `0013_demo_role_and_guest_overlays.py` (`_run` helper, comments for why).
- [ ] **Step 4: Run** `pytest tests/test_access_schema.py tests/test_migrations.py -v` → PASS (the round trip upgrade/downgrade/upgrade is the proof the downgrade is correct).
- [ ] **Step 5: Commit** `git add backend/alembic/versions/0018_access_users_sessions.py backend/app/access/models.py backend/tests/test_access_schema.py backend/tests/support.py` · `feat(access): users, household entitlements and sessions tables`.

---

### Task 3: Document placements (migration 0019, model, documents DAO)

**Files:**
- Create: `backend/alembic/versions/0019_document_placements.py` (down_revision `0018_access_users_sessions`)
- Modify: `backend/app/documents/models.py` (add `DocumentPlacement`), `backend/app/documents/types.py` (add `DocumentScope`), `backend/app/documents/dao.py` (`_document` at line ~33 writes the first placement; add `place_document`, `current_placement`)
- Test: `backend/tests/test_document_placements.py`

**Interfaces:**
- Consumes: Task 2 migration revision; `households`, `documents`.
- Produces: `DocumentScope(str, Enum)` = `firm | client | unassigned` (Postgres enum `document_scope`); table `document_placements(id identity pk, document_id, scope, household_id nullable, placed_by text, placed_at timestamptz default now())` with check `ck_placement_client_has_household`: `(scope = 'client') = (household_id IS NOT NULL)`; view `document_current_placement(document_id, scope, household_id, placed_by, placed_at)` = latest row per document (`DISTINCT ON (document_id)` ordered by `placed_at DESC, id DESC`); in `documents/dao.py`: `place_document(session, document_id: uuid.UUID, scope: DocumentScope, household_id: uuid.UUID | None, placed_by: str) -> None` and `current_placement(session, document_id: uuid.UUID) -> Placement | None` where `Placement` is a frozen dataclass `(scope, household_id)`.

- [ ] **Step 1: Write failing tests** in `test_document_placements.py`: `test_client_placement_without_household_is_rejected` and `test_firm_placement_with_household_is_rejected` (IntegrityError `23514`); `test_latest_placement_wins` (place unassigned then client with a household → `current_placement` returns client); `test_ingest_writes_the_first_placement` (call the existing ingest/create path in `documents/dao.py` with and without `household_id`; expect `client` and `unassigned`; reuse the helper pattern from `tests/test_documents_ingest.py`); `test_app_role_cannot_update_a_placement`; `test_migration_backfills_existing_documents` (in `test_migrations.py` style on the round-trip database: upgrade to `0018`, insert one document with a household and one without via raw SQL as owner, upgrade to head, assert the view returns `client` and `unassigned`).
- [ ] **Step 2: Run** `pytest tests/test_document_placements.py -v` → FAIL.
- [ ] **Step 3: Implement** the migration (create enum, table, view, `INSERT INTO document_placements ... SELECT` backfill with `placed_by = 'migration'`, `GRANT`s follow the defaults; downgrade drops view, table, enum), the model and enum, and the DAO functions. `_document` inserts the placement in the same transaction as the document: `client` when `household_id` is given, else `unassigned`.
- [ ] **Step 4: Run** `pytest tests/test_document_placements.py tests/test_documents_schema.py tests/test_documents_ingest.py tests/test_migrations.py -v` → PASS.
- [ ] **Step 5: Commit** · `feat(documents): insert-only document placements with a current-placement view`.

---

### Task 4: The access DAO (the one function)

**Files:**
- Create: `backend/app/access/dao.py`
- Test: `backend/tests/test_access_dao.py`

**Interfaces:**
- Consumes: Tasks 1-3 models and types; `Household` from `app.billing.models`.
- Produces: `get_user_by_handle(session: Session, tenant_id: uuid.UUID, handle: str) -> User | None`; `issue_session(session: Session, user_id: uuid.UUID, now: datetime, ttl: timedelta) -> str` (returns the raw token, stores `sha256` hex only; token from `secrets.token_urlsafe(32)`); `resolve_token(session: Session, token: str, now: datetime) -> Principal | None` (None when unknown, expired, or the user is inactive; role read from `users` at call time); `allowed_households(session: Session, principal: Principal) -> list[uuid.UUID]`: advisor → rows in `user_households`; billing_ops and compliance → every household of the principal's tenant; admin → `[]`; guest and anonymous → every household of the tenant (today's behaviour, decision J).

- [ ] **Step 1: Write failing tests** (`test_access_dao.py`; fixtures `db_session`, `owner_session`, `tenant_id`; helpers from `tests/support.py`): `test_token_roundtrip_returns_the_user_principal`; `test_stored_token_is_hashed` (raw token not present in `user_sessions.token_hash`); `test_expired_token_resolves_to_none`; `test_unknown_token_resolves_to_none`; `test_inactive_user_token_resolves_to_none` (flip `active` with `owner_session`); `test_role_change_applies_on_the_next_resolve` (issue token as advisor; `owner_session` UPDATE role to `billing_ops`; resolve again → role is `billing_ops`); `test_advisor_sees_only_linked_households`; `test_two_advisors_have_disjoint_households`; `test_billing_ops_and_compliance_see_all_tenant_households_not_other_tenants`; `test_admin_sees_no_households`; `test_guest_sees_all_tenant_households`; `test_entitlement_added_by_owner_is_visible_to_next_call`.
- [ ] **Step 2: Run** → FAIL (`app.access.dao` missing).
- [ ] **Step 3: Implement** the four functions; keep `allowed_households` a short dispatch on `principal.kind` and `principal.role`.
- [ ] **Step 4: Run** `pytest tests/test_access_dao.py -v` → PASS.
- [ ] **Step 5: Commit** · `feat(access): token sessions and the allowed-households resolver`.

---

### Task 5: The principal dependency and `POST /session`

**Files:**
- Modify: `backend/app/config.py` (add `SESSION_SIGNIN_ENABLED: bool` from env `SESSION_SIGNIN_ENABLED`, default false; `SESSION_TTL_DAYS: int`, default 7), `backend/app/errors.py` (add `Unauthorized(DomainError)`: status 401, type_slug `unauthorized`, title "Sign-in required or invalid", `is_fault = False`), `backend/app/deps.py` (add `get_principal`), `backend/app/main.py` (mount the session router when `config.SESSION_SIGNIN_ENABLED`)
- Create: `backend/app/routes/session.py`
- Test: `backend/tests/test_api_session.py`

**Interfaces:**
- Consumes: Task 4 DAO; existing `get_session`, `get_tenant_id`, `get_guest_id` in `deps.py`.
- Produces: `get_principal(session, tenant_id, authorization: Header, guest_id) -> Principal`: no `Authorization` → `guest` principal when a known guest id resolved, else `anonymous`; `Authorization: Bearer <token>` present → `resolve_token`; None, or a user whose `tenant_id` differs from `get_tenant_id()`, → raise `Unauthorized`; any other `Authorization` scheme or empty value → `Unauthorized`. Route: `POST /session` body `{"handle": str}` → `201 {"token": str, "expires_at": datetime, "role": str, "display_name": str}`; unknown or inactive handle → `Unauthorized` (same answer for both, no enumeration). Add `Authorization` to the CORS `allow_headers` in `main.py` (`install_cors`) and to the test in `tests/test_cors.py` that lists them.

- [ ] **Step 1: Write failing tests** (`test_api_session.py`, using the `client` fixture; enable the router by building the app through `include_routes` as `tests/test_demo_mode.py` does, with the flag patched): `test_session_route_absent_when_flag_off` (404); `test_sign_in_returns_a_token_for_a_seeded_user`; `test_unknown_handle_is_unauthorized`; `test_bearer_token_resolves_to_the_user` (a throwaway test route using `Depends(get_principal)` returns role and user id); `test_no_token_still_works_as_anonymous_or_guest` (existing `GET /documents` returns 200 without a token); `test_expired_token_is_401`; `test_malformed_authorization_header_is_401` (e.g. `Basic abc`, `Bearer `); `test_deactivated_user_token_is_401`; `test_token_from_another_tenant_is_401` (token issued for a user of tenant A, request tenant override set to tenant B). Update the CORS header test.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** the config values, error, dependency, route (thin: parse request, call `access.dao`, return) and conditional mounting. Use `datetime.now(timezone.utc)` at the route and pass `now` down.
- [ ] **Step 4: Run** `pytest tests/test_api_session.py tests/test_cors.py tests/test_demo_mode.py -v` → PASS.
- [ ] **Step 5: Commit** · `feat(access): bearer-token principal dependency and the demo sign-in route`.

---

### Task 6: Seed users, runbook, docs, full suite

**Files:**
- Create: `backend/scripts/seed_users.py`
- Modify: `backend/script.demo.md` and `backend/script.demo.sh` (migrations 0018 and 0019 for Railway, plus the seed and the `SESSION_SIGNIN_ENABLED` setting, off by default on the demo), `CLAUDE.md` (add `app/access` to the layering package list), `CHANGELOG.md` (one Completed line under the sprint entry: "Household scoping data model: users, entitlements, document placements, token session → **Not epic-tracked**"), `docs/superpowers/specs/2026-11-23-household-scoping-data-model-design.md` (status → implemented)
- Test: `backend/tests/test_seed_users.py`

**Interfaces:**
- Consumes: Tasks 2-4; household ids from `scripts/seed_demo.py` (`ID["hh_tremblay"]`, `ID["hh_okafor"]`).
- Produces: `seed_users(session: Session, tenant_id: uuid.UUID, books: Mapping[str, Sequence[uuid.UUID]]) -> None` idempotent by `(tenant_id, handle)`; handles `advisor_a`, `advisor_b`, `advisor_c`, `billing`, `compliance`, `admin`; ids via `uuid5` like `seed_demo.py`. The shipped `BOOKS`: `advisor_a` → Tremblay, `advisor_b` → Okafor, `advisor_c` → none yet. Task G adds the remaining demo households and fills the books.

- [ ] **Step 1: Write failing test** `test_seed_users_is_idempotent_and_books_are_disjoint`: run twice with two households and assert 6 users, no duplicate rows, and that `allowed_households` for the advisors are disjoint.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** the script (`main()` opens `SessionLocal`, like `seed_demo.py`; the module function takes the session so the test needs no globals).
- [ ] **Step 4: Run the full suite:** `cd backend && /home/niki/Documents/workenv/pydev/bin/pytest` → all pass; name any failure that is not ours in the report. Run `graphify update .` from the repo root.
- [ ] **Step 5: Commit** the script and test as `feat(access): seed the demo users and their books`; commit the runbook, CLAUDE.md, CHANGELOG and spec status as `docs: record migrations 0018-0019 and the access package`.

---

## Self-review
- **Spec coverage:** users/roles/entitlements (T2, T4), matrix as data (T1), resolver (T4), placements and the amended scope (T3), sessions and fresh lookups (T4, T5), guest and anonymous unchanged (T5), seed with disjoint books (T6), Railway scripts (T6), no existing route auth (T5 test). Not built on purpose per the spec: admin assignment endpoint, revocation beyond expiry, vector metadata, tool checks, row-level security.
- **Types:** `Principal`, `Role`, `Operation`, `Level`, `DocumentScope`, `Placement` and the DAO names are the same in every task.
- **Proportion:** six tasks for a spec of about 1,400 words.
- **Open for the executor:** revocation is expiry only (a later insert-only revocation row if needed); table and index names beyond those stated.
