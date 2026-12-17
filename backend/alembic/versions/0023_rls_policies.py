"""row-level security, step 2 of 2: policies on the seven household-scoped tables

Revision ID: 0023_rls_policies
Revises: 0022_rls_functions

Apply only after the code that binds a context is deployed: from here on a ledger_app session with no context reads
and writes none of these rows. Rollback is a downgrade to 0022, which leaves that code working.

Both roles hold only SELECT and INSERT on these tables, so there are no UPDATE or DELETE policies. Not FORCEd: the owner
migrates and owns the SECURITY DEFINER helpers. The two views become security_invoker, otherwise they would read with
the owner's rights, straight past the policies.
"""
from alembic import op

revision = "0023_rls_policies"
down_revision = "0022_rls_functions"
branch_labels = None
depends_on = None

FIRM = "app_role() = 'firm'"
IN_BOOK = "household_id = ANY(app_household_ids())"

# table -> (what ledger_app may read, what ledger_app may insert)
POLICIES: dict[str, tuple[str, str]] = {
    "households": (f"{FIRM} OR id = ANY(app_household_ids())", FIRM),
    "clients": (f"{FIRM} OR {IN_BOOK}", FIRM),
    "household_fee_assignments": (f"{FIRM} OR {IN_BOOK}", FIRM),
    "fee_calculations": (f"{FIRM} OR {IN_BOOK}", FIRM),
    # by current placement; documents.household_id is frozen at creation and must not appear here
    "documents": (f"{FIRM} OR app_document_visible(id)", FIRM),
    "document_placements": (f"{FIRM} OR app_document_visible(document_id)", FIRM),
    "chat_turns": (
        f"{FIRM} OR {IN_BOOK} OR (app_role() = 'advisor' AND user_id = app_user_id())",
        f"{FIRM} OR (app_role() = 'advisor' AND user_id = app_user_id() AND (household_id IS NULL OR {IN_BOOK}))",
    ),
}
VIEWS = ("document_current_placement", "chat_usage_daily")


def upgrade() -> None:
    for table, (read, insert) in POLICIES.items():
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"CREATE POLICY rls_{table}_app_select ON {table} FOR SELECT TO ledger_app USING ({read})")
        op.execute(f"CREATE POLICY rls_{table}_app_insert ON {table} FOR INSERT TO ledger_app WITH CHECK ({insert})")
        # the public demo's API: everything in its database is demo data
        op.execute(f"CREATE POLICY rls_{table}_demo_select ON {table} FOR SELECT TO ledger_demo USING (true)")
    op.execute("CREATE POLICY rls_chat_turns_demo_insert ON chat_turns FOR INSERT TO ledger_demo WITH CHECK (true)")
    for view in VIEWS:
        op.execute(f"ALTER VIEW {view} SET (security_invoker = true)")


def downgrade() -> None:
    for view in VIEWS:
        op.execute(f"ALTER VIEW {view} RESET (security_invoker)")
    op.execute("DROP POLICY rls_chat_turns_demo_insert ON chat_turns")
    for table in POLICIES:
        for policy in ("app_select", "app_insert", "demo_select"):
            op.execute(f"DROP POLICY rls_{table}_{policy} ON {table}")
        op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")
