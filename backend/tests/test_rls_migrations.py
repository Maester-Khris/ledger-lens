"""Spec section 8, test 11: both RLS migrations go up and down, and 0022 alone restricts nothing."""
from alembic import command
from sqlalchemy import create_engine, text

from app import config
from tests.support import alembic_config

TABLES = ["households", "clients", "household_fee_assignments", "fee_calculations", "documents", "document_placements", "chat_turns"]


def _state() -> tuple[int, int, int]:
    """(RLS functions present, protected tables with RLS on, policies present)"""
    engine = create_engine(config.TEST_OWNER_DATABASE_URL)
    try:
        with engine.connect() as connection:
            return (
                connection.scalar(text("SELECT count(*) FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname IN ('app_role',"
                                       " 'app_household_ids', 'app_user_id', 'app_document_visible', 'app_user_household_ids', 'app_session_binding')")),
                connection.scalar(text("SELECT count(*) FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relrowsecurity AND relname = ANY(:t)"), {"t": TABLES}),
                connection.scalar(text("SELECT count(*) FROM pg_policies WHERE schemaname = 'public'")),
            )
    finally:
        engine.dispose()


def test_rls_migrations_round_trip(migrated_test_database):
    cfg = alembic_config(config.TEST_OWNER_DATABASE_URL)
    try:
        command.downgrade(cfg, "0021_tool_first_approvals")
        assert _state() == (0, 0, 0)
        command.upgrade(cfg, "0023_rls_policies")
        functions, tables, policies = _state()
        assert (functions, tables) == (6, 7) and policies > 0
        command.downgrade(cfg, "0022_rls_functions")
        assert _state() == (6, 0, 0)
        command.upgrade(cfg, "0023_rls_policies")
        assert _state() == (6, 7, policies)
        command.downgrade(cfg, "0021_tool_first_approvals")
        assert _state() == (0, 0, 0)
    finally:
        command.upgrade(cfg, "head")  # the schema is shared by the whole test session
