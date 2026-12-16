"""chat: turn-binding columns, fingerprint, principal-attributed feedback/timing

Revision ID: 0020_chat_turn_binding
Revises: 0019_document_placements

Notes:
- No new grants: the new columns are covered by the existing table-level grants.
- Downgrade fails only if user-attributed feedback or timing rows exist (guest_id goes back to NOT NULL).
"""
from typing import Sequence, Union

from alembic import op

revision: str = "0020_chat_turn_binding"
down_revision: Union[str, Sequence[str], None] = "0019_document_placements"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _run(*statements: str) -> None:
    for statement in statements:
        op.execute(statement)


def upgrade() -> None:
    _run(
        "ALTER TABLE chat_turns ADD COLUMN user_id uuid NULL REFERENCES users(id)",
        "ALTER TABLE chat_turns ADD COLUMN scope_mode text NULL",
        "ALTER TABLE chat_turns ADD COLUMN household_id uuid NULL REFERENCES households(id)",
        "ALTER TABLE chat_turns ADD COLUMN allowed_fingerprint text NULL",
        "ALTER TABLE chat_turns ADD CONSTRAINT ck_chat_turns_scope_mode "
        "CHECK (scope_mode IS NULL OR scope_mode IN ('wide', 'household'))",
        "CREATE INDEX ix_chat_turns_session_binding ON chat_turns (tenant_id, session_id, created_at DESC)",
        "ALTER TABLE chat_feedback ALTER COLUMN guest_id DROP NOT NULL",
        "ALTER TABLE chat_feedback ADD COLUMN user_id uuid NULL REFERENCES users(id)",
        "ALTER TABLE chat_feedback ADD CONSTRAINT ck_chat_feedback_principal "
        "CHECK (num_nonnulls(user_id, guest_id) = 1)",
        "ALTER TABLE chat_turn_timing ALTER COLUMN guest_id DROP NOT NULL",
        "ALTER TABLE chat_turn_timing ADD COLUMN user_id uuid NULL REFERENCES users(id)",
        "ALTER TABLE chat_turn_timing ADD CONSTRAINT ck_chat_turn_timing_principal "
        "CHECK (num_nonnulls(user_id, guest_id) = 1)",
    )


def downgrade() -> None:
    # Fails only once user-attributed feedback or timing rows exist (SET NOT NULL on guest_id): accepted.
    _run(
        "ALTER TABLE chat_feedback DROP CONSTRAINT ck_chat_feedback_principal",
        "ALTER TABLE chat_turn_timing DROP CONSTRAINT ck_chat_turn_timing_principal",
        "ALTER TABLE chat_feedback DROP COLUMN user_id",
        "ALTER TABLE chat_feedback ALTER COLUMN guest_id SET NOT NULL",
        "ALTER TABLE chat_turn_timing DROP COLUMN user_id",
        "ALTER TABLE chat_turn_timing ALTER COLUMN guest_id SET NOT NULL",
        "DROP INDEX ix_chat_turns_session_binding",
        "ALTER TABLE chat_turns DROP CONSTRAINT ck_chat_turns_scope_mode",
        "ALTER TABLE chat_turns DROP COLUMN allowed_fingerprint",
        "ALTER TABLE chat_turns DROP COLUMN household_id",
        "ALTER TABLE chat_turns DROP COLUMN scope_mode",
        "ALTER TABLE chat_turns DROP COLUMN user_id",
    )
