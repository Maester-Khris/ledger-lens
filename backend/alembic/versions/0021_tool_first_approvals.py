"""governance: first approval of a proposal that needs two approvers (maker-checker)

Revision ID: 0021_tool_first_approvals
Revises: 0020_chat_turn_binding

A decision row is keyed by invocation and an approved one must carry its posting, so the first of two approvals lives
here. The second approval is the ordinary decision row. ledger_app gets SELECT/INSERT from 0003's default privileges.
"""
from alembic import op

revision = "0021_tool_first_approvals"
down_revision = "0020_chat_turn_binding"
branch_labels = None
depends_on = None

TABLE = "tool_invocation_first_approvals"


def upgrade() -> None:
    op.execute(
        f"CREATE TABLE {TABLE} ("
        " invocation_id uuid PRIMARY KEY,"
        " approval_required boolean NOT NULL DEFAULT true CHECK (approval_required),"
        " user_id uuid NOT NULL REFERENCES users(id),"
        " approved_by text NOT NULL,"
        " approved_at timestamptz NOT NULL DEFAULT now(),"
        " FOREIGN KEY (invocation_id, approval_required) REFERENCES tool_invocations (id, approval_required))"
    )
    op.execute(f"CREATE TRIGGER trg_{TABLE}_append_only BEFORE UPDATE OR DELETE ON {TABLE} "
               "FOR EACH ROW EXECUTE FUNCTION forbid_mutation()")
    op.execute(f"CREATE TRIGGER trg_{TABLE}_no_truncate BEFORE TRUNCATE ON {TABLE} "
               "FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation()")


def downgrade() -> None:
    op.execute(f"DROP TABLE {TABLE}")
