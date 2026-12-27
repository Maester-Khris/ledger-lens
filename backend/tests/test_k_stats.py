"""K: /stats for each persona. Firm roles and the public demo keep the cached tenant-wide figures; an advisor's document
counts and work queues are their own book; the admin sees no client documents."""
import pytest

from app import config
from tests.test_k_reviews import _placed_run
from tests.test_k_scoping import _as, make_k_world
from tests.test_household_scoping_routes import _give_world_versions
from app.documents.types import DocumentScope


@pytest.fixture(autouse=True)
def _demo_off(monkeypatch):
    monkeypatch.setattr(config, "DEMO_MODE", False)


@pytest.fixture()
def k(db_session, tenant_id):
    k = make_k_world(db_session, tenant_id)
    _give_world_versions(db_session, k.w)
    _placed_run(db_session, tenant_id, "stats-a", DocumentScope.client, k.w.hh_a)
    _placed_run(db_session, tenant_id, "stats-b", DocumentScope.client, k.w.hh_b)
    return k


def _stats(client, headers):
    r = client.get("/stats", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def test_stats_follow_the_callers_book(client, db_session, k):
    w = k.w
    wide = _stats(client, _as(db_session, w.billing))
    assert _stats(client, _as(db_session, w.compliance))["documents"]["total"] == wide["documents"]["total"]
    a, b, c = (_stats(client, _as(db_session, u)) for u in (w.advisor_a, w.advisor_b, w.advisor_c))
    assert wide["documents"]["total"] > a["documents"]["total"] > c["documents"]["total"]
    assert a["documents"]["total"] == b["documents"]["total"]            # one client document each, plus the shared firm ones
    assert (wide["reviews_pending"], a["reviews_pending"], c["reviews_pending"]) == (wide["reviews_pending"], 1, 0)
    assert wide["approvals_pending"] == 3 and (a["approvals_pending"], b["approvals_pending"], c["approvals_pending"]) == (1, 1, 0)


def test_admin_sees_no_client_work(client, db_session, k):
    admin = _stats(client, _as(db_session, k.w.admin))
    assert admin["reviews_pending"] == 0 and admin["approvals_pending"] == 0


def test_stats_need_a_caller_and_the_demo_still_sees_everything(client, monkeypatch, k):
    assert client.get("/stats").status_code == 401
    monkeypatch.setattr(config, "DEMO_MODE", True)
    body = client.get("/stats").json()
    assert body["approvals_pending"] == 3
