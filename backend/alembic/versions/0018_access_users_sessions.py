"""access control: users, household entitlements and sessions

Revision ID: 0018_access_users_sessions
Revises: 0017_x1_verification
"""
from typing import Sequence, Union

from alembic import op

revision: str = "0018_access_users_sessions"
down_revision: Union[str, Sequence[str], None] = "0017_x1_verification"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _run(*statements: str) -> None:
    for statement in statements:
        op.execute(statement)


def upgrade() -> None:
    _run(
        "CREATE TYPE user_role AS ENUM ('advisor', 'billing_ops', 'compliance', 'admin')",
        # Static seeded users; active=false disables tokens on the next DB lookup without mutating sessions.
        "CREATE TABLE users ("
        " id uuid PRIMARY KEY DEFAULT gen_random_uuid(),"
        " tenant_id uuid NOT NULL REFERENCES tenants(id),"
        " handle text NOT NULL,"
        " display_name text NOT NULL,"
        " role user_role NOT NULL,"
        " active boolean NOT NULL DEFAULT true,"
        " created_at timestamptz NOT NULL DEFAULT now(),"
        " CONSTRAINT uq_users_tenant_handle UNIQUE (tenant_id, handle))",
        # Entitlements only for advisors; billing_ops and compliance see all tenant households by role.
        "CREATE TABLE user_households ("
        " user_id uuid NOT NULL REFERENCES users(id),"
        " household_id uuid NOT NULL REFERENCES households(id),"
        " created_at timestamptz NOT NULL DEFAULT now(),"
        " PRIMARY KEY (user_id, household_id))",
        # Insert-only session tokens (ledger_app has no UPDATE/DELETE); expiry enforces lifetime.
        "CREATE TABLE user_sessions ("
        " id uuid PRIMARY KEY DEFAULT gen_random_uuid(),"
        " user_id uuid NOT NULL REFERENCES users(id),"
        " token_hash text NOT NULL UNIQUE,"
        " created_at timestamptz NOT NULL DEFAULT now(),"
        " expires_at timestamptz NOT NULL)",
        # ledger_app gets SELECT/INSERT from 0003 default privileges; ledger_demo gets SELECT from 0013
        # default privileges and needs explicit INSERT only on user_sessions for demo sign-in.
        "GRANT INSERT ON user_sessions TO ledger_demo",
    )


def downgrade() -> None:
    _run(
        "DROP TABLE user_sessions",
        "DROP TABLE user_households",
        "DROP TABLE users",
        "DROP TYPE user_role",
    )
