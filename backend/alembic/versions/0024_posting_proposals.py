"""governance: manual postings and reversals over the threshold wait for a second billing_ops user (N29)

Revision ID: 0024_posting_proposals
Revises: 0023_rls_policies

A proposal is immutable. The decision is a second append-only row, and an approved one carries the posting it wrote.
ledger_app gets SELECT/INSERT from 0003's default privileges, ledger_demo SELECT from 0013's.
"""
from alembic import op

revision = "0024_posting_proposals"
down_revision = "0023_rls_policies"
branch_labels = None
depends_on = None


def _append_only(table: str) -> None:
    op.execute(f"CREATE TRIGGER trg_{table}_append_only BEFORE UPDATE OR DELETE ON {table} "
               "FOR EACH ROW EXECUTE FUNCTION forbid_mutation()")
    op.execute(f"CREATE TRIGGER trg_{table}_no_truncate BEFORE TRUNCATE ON {table} "
               "FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation()")


def upgrade() -> None:
    op.execute(
        "CREATE TABLE posting_proposals ("
        " id uuid PRIMARY KEY DEFAULT gen_random_uuid(),"
        " tenant_id uuid NOT NULL REFERENCES tenants(id),"
        " kind text NOT NULL CHECK (kind IN ('posting', 'reversal')),"
        " idempotency_key text NOT NULL,"
        " payload jsonb NOT NULL,"
        " amount_minor bigint NOT NULL CHECK (amount_minor > 0),"
        " proposed_by uuid NOT NULL REFERENCES users(id),"
        " created_at timestamptz NOT NULL DEFAULT now(),"
        " UNIQUE (tenant_id, idempotency_key))"
    )
    op.execute(
        "CREATE TABLE posting_proposal_decisions ("
        " proposal_id uuid PRIMARY KEY REFERENCES posting_proposals(id),"
        " decision text NOT NULL CHECK (decision IN ('approved', 'rejected')),"
        " decided_by uuid NOT NULL REFERENCES users(id),"
        " reason text,"
        " decided_at timestamptz NOT NULL DEFAULT now(),"
        " posting_id uuid REFERENCES postings(id),"
        " CHECK ((decision = 'approved') = (posting_id IS NOT NULL)))"
    )
    _append_only("posting_proposals")
    _append_only("posting_proposal_decisions")


def downgrade() -> None:
    op.execute("DROP TABLE posting_proposal_decisions")
    op.execute("DROP TABLE posting_proposals")
