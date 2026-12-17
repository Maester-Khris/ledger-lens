"""K job 3: the review queue, submit and crop routes against the personas (see test_k_scoping.py for the rules)."""
import uuid
from decimal import Decimal

import pytest

from app import config
from app.contracts import dao
from app.contracts.fields import FieldResult
from app.contracts.types import FieldRouting
from app.documents import dao as documents_dao
from app.documents.types import DocumentScope
from tests.support import verify_all
from tests.test_household_scoping_leaks import _headers, make_leak_world
from tests.test_household_scoping_routes import _give_world_versions
from tests.test_retrieval_index import parsed_version

CONFIG = dao.RunConfig("contract-terms-v1", "scripted", "p", Decimal(0), "c" * 64, "d" * 64)


@pytest.fixture(autouse=True)
def _demo_off(monkeypatch):
    monkeypatch.setattr(config, "DEMO_MODE", False)


def _placed_run(db_session, tenant_id, key, scope, household_id):
    version = parsed_version(db_session, tenant_id, key=key)
    documents_dao.place_document(db_session, version.document_id, scope, household_id, placed_by="test")
    run = dao.save_run(db_session, version.id, CONFIG, {"raw": True}, [
        FieldResult("fee_method", "cliff", [], "on the entire", False, [], "FAIR", FieldRouting.needs_review),
    ])
    verify_all(db_session, run.id)
    db_session.commit()
    return run.id


@pytest.fixture()
def world(db_session, tenant_id):
    w = make_leak_world(db_session, tenant_id)
    _give_world_versions(db_session, w)  # the leak world's own documents need a version for the queue to walk them
    runs = {
        "a": _placed_run(db_session, tenant_id, "rev-a", DocumentScope.client, w.hh_a),
        "b": _placed_run(db_session, tenant_id, "rev-b", DocumentScope.client, w.hh_b),
        "firm": _placed_run(db_session, tenant_id, "rev-firm", DocumentScope.firm, None),
        "unassigned": _placed_run(db_session, tenant_id, "rev-un", DocumentScope.unassigned, None),
    }
    return w, runs


def _queue(client, headers) -> set[str]:
    r = client.get("/reviews", headers=headers)
    assert r.status_code == 200, r.text
    return {item["run_id"] for item in r.json()}


def test_queue_is_scoped_by_what_the_caller_may_read(client, db_session, world):
    w, runs = world
    expected = {
        w.advisor_a: {"a", "firm"}, w.advisor_b: {"b", "firm"}, w.advisor_c: {"firm"},
        w.billing: {"a", "b", "firm", "unassigned"}, w.compliance: {"a", "b", "firm", "unassigned"},
    }
    for user, names in expected.items():
        assert _queue(client, _headers(db_session, user)) == {str(runs[n]) for n in names}


def test_queue_refuses_admin_and_unauthenticated(client, db_session, world):
    w, _ = world
    assert client.get("/reviews", headers=_headers(db_session, w.admin)).status_code == 403
    assert client.get("/reviews").status_code == 401


def _decide(client, headers, run_id):
    return client.post("/reviews", headers=headers, json={"run_id": str(run_id), "field_path": "fee_method", "decision": "confirmed"})


def test_submit_foreign_run_is_404_like_a_missing_run(client, db_session, world):
    w, runs = world
    foreign = _decide(client, _headers(db_session, w.advisor_b), runs["a"])
    missing = _decide(client, _headers(db_session, w.advisor_b), uuid.uuid4())
    assert foreign.status_code == missing.status_code == 404
    assert foreign.json()["type"] == missing.json()["type"]
    assert _decide(client, _headers(db_session, w.advisor_a), runs["a"]).status_code == 201


def test_compliance_reads_the_queue_but_cannot_decide(client, db_session, world):
    w, runs = world
    assert _decide(client, _headers(db_session, w.compliance), runs["a"]).status_code == 403
    assert _decide(client, _headers(db_session, w.admin), runs["a"]).status_code == 403
    assert _decide(client, {}, runs["a"]).status_code == 401


def test_crop_foreign_run_is_404_like_a_missing_run_and_admin_is_403(client, db_session, world):
    w, runs = world
    path = "fee_method"
    foreign = client.get(f"/reviews/{runs['a']}/crops/{path}", headers=_headers(db_session, w.advisor_b))
    missing = client.get(f"/reviews/{uuid.uuid4()}/crops/{path}", headers=_headers(db_session, w.advisor_b))
    assert foreign.status_code == missing.status_code == 404
    assert foreign.json()["type"] == missing.json()["type"]
    assert client.get(f"/reviews/{runs['a']}/crops/{path}", headers=_headers(db_session, w.admin)).status_code == 403
    assert client.get(f"/reviews/{runs['a']}/crops/{path}").status_code == 401
