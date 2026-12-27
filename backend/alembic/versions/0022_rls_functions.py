"""row-level security, step 1 of 2: the helper functions (no policies yet)

Revision ID: 0022_rls_functions
Revises: 0021_tool_first_approvals

Additive: nothing calls these until the new code deploys, and nothing is restricted until 0023. Deploy order is
0022, then the code, then 0023.

Every function pins search_path with pg_temp LAST. If pg_temp is left out Postgres searches it first, and ledger_app
could shadow a table with a temp table of its own and have a SECURITY DEFINER function read that instead.
They are owned by ledger_owner, which owns the tables and is not under FORCE ROW LEVEL SECURITY, so the definer ones
read past the policies.
"""
from alembic import op

revision = "0022_rls_functions"
down_revision = "0021_tool_first_approvals"
branch_labels = None
depends_on = None

PATH = "SET search_path = pg_catalog, public, pg_temp"

FUNCTIONS: dict[str, str] = {
    "app_role()": f"""
        RETURNS text LANGUAGE sql STABLE {PATH} AS $$
            SELECT nullif(current_setting('app.role', true), '')
        $$""",
    "app_household_ids()": f"""
        RETURNS uuid[] LANGUAGE sql STABLE {PATH} AS $$
            SELECT coalesce(string_to_array(nullif(current_setting('app.household_ids', true), ''), ',')::uuid[], '{{}}')
        $$""",
    "app_user_id()": f"""
        RETURNS uuid LANGUAGE sql STABLE {PATH} AS $$
            SELECT nullif(current_setting('app.user_id', true), '')::uuid
        $$""",
    # The latest placement decides; documents.household_id is frozen at creation and is deliberately not read.
    # Firm roles are admitted by the policies themselves, so unassigned is simply false here.
    "app_document_visible(p_document_id uuid)": f"""
        RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER {PATH} AS $$
            SELECT coalesce((
                SELECT (p.scope = 'firm' AND public.app_role() IN ('firm', 'advisor', 'none'))
                    OR (p.scope = 'client' AND public.app_role() = 'advisor' AND p.household_id = ANY(public.app_household_ids()))
                FROM public.document_placements p
                WHERE p.document_id = p_document_id
                ORDER BY p.placed_at DESC, p.id DESC
                LIMIT 1
            ), false)
        $$""",
    "app_user_household_ids(p_user_id uuid, p_tenant_id uuid)": f"""
        RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER {PATH} AS $$
            SELECT coalesce(array_agg(uh.household_id ORDER BY uh.household_id), '{{}}')
            FROM public.user_households uh
            JOIN public.households h ON h.id = uh.household_id
            WHERE uh.user_id = p_user_id AND h.tenant_id = p_tenant_id
        $$""",
    "app_session_binding(p_tenant_id uuid, p_session_id text)": f"""
        RETURNS TABLE (user_id uuid, guest_id uuid, scope_mode text, household_id uuid)
        LANGUAGE sql STABLE SECURITY DEFINER {PATH} AS $$
            SELECT t.user_id, t.guest_id, t.scope_mode, t.household_id
            FROM public.chat_turns t
            WHERE t.tenant_id = p_tenant_id AND t.session_id = p_session_id AND t.scope_mode IS NOT NULL
            ORDER BY t.created_at DESC
            LIMIT 1
        $$""",
}


def upgrade() -> None:
    for signature, body in FUNCTIONS.items():
        op.execute(f"CREATE FUNCTION public.{signature} {body}")
        op.execute(f"REVOKE ALL ON FUNCTION public.{signature} FROM PUBLIC")
        op.execute(f"GRANT EXECUTE ON FUNCTION public.{signature} TO ledger_app, ledger_demo")


def downgrade() -> None:
    for signature in reversed(FUNCTIONS):
        op.execute(f"DROP FUNCTION public.{signature}")
