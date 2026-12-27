"""documents: insert-only document placements with a current-placement view

Revision ID: 0019_document_placements
Revises: 0018_access_users_sessions
"""
from typing import Sequence, Union

from alembic import op

revision: str = "0019_document_placements"
down_revision: Union[str, Sequence[str], None] = "0018_access_users_sessions"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _run(*statements: str) -> None:
    for statement in statements:
        op.execute(statement)


def upgrade() -> None:
    _run(
        "CREATE TYPE document_scope AS ENUM ('firm', 'client', 'unassigned')",
        # documents is append-only (UPDATE rejected by trigger), so scope lives beside it as an insert-only log.
        "CREATE TABLE document_placements ("
        " id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,"
        " document_id uuid NOT NULL REFERENCES documents(id),"
        " scope document_scope NOT NULL,"
        " household_id uuid NULL REFERENCES households(id),"
        " placed_by text NOT NULL,"
        " placed_at timestamptz NOT NULL DEFAULT now(),"
        " CONSTRAINT ck_placement_client_has_household CHECK ((scope = 'client') = (household_id IS NOT NULL)))",
        "CREATE INDEX ix_document_placements_document ON document_placements (document_id, placed_at DESC, id DESC)",
        """
        CREATE VIEW document_current_placement AS
        SELECT DISTINCT ON (document_id)
               document_id, scope, household_id, placed_by, placed_at
        FROM document_placements
        ORDER BY document_id, placed_at DESC, id DESC
        """,
        # ledger_app gets SELECT/INSERT on document_placements from 0003 default privileges; ledger_demo gets SELECT
        # from 0013 default privileges. Grant SELECT on the view explicitly to both roles.
        "GRANT SELECT ON document_current_placement TO ledger_app, ledger_demo",
        # Backfill every existing document once: client when household_id is set, else unassigned.
        "INSERT INTO document_placements (document_id, scope, household_id, placed_by)"
        " SELECT id,"
        "        CASE WHEN household_id IS NOT NULL THEN 'client'::document_scope ELSE 'unassigned'::document_scope END,"
        "        household_id,"
        "        'migration'"
        " FROM documents",
    )


def downgrade() -> None:
    _run(
        "DROP VIEW document_current_placement",
        "DROP TABLE document_placements",
        "DROP TYPE document_scope",
    )
