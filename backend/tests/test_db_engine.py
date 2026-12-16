from app.ledger.db import make_session_factory


def test_pooled_connections_are_checked_before_reuse():
    # Postgres closes idle connections on a restart; without pre-ping the next request gets a 500 (AdminShutdown).
    factory = make_session_factory("postgresql+psycopg://unused@localhost/unused")
    assert factory.kw["bind"].pool._pre_ping is True
