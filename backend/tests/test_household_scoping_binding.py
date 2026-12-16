"""Tests for household scoping turn binding columns (Task 2).

Tests cover:
- ChatTurn binding columns: user_id, scope_mode, household_id, allowed_fingerprint
- ChatFeedback/Timing principal attribution: user_id (nullable), guest_id (nullable)
"""

import uuid
from sqlalchemy.exc import IntegrityError
import pytest

from app.assistant.models import ChatTurn, ChatFeedback, ChatTurnTiming, ChatOutcome, FeedbackRating
from app.billing import dao as billing_dao
from tests.support import make_tenant, make_user


def test_turn_binding_columns_roundtrip(db_session):
    """ChatTurn round-trips with all four binding columns populated."""
    tenant_id = make_tenant(db_session)
    user = make_user(db_session, tenant_id, role="admin")
    household = billing_dao.create_household(db_session, tenant_id=tenant_id, name="Test Household")
    household_id = household.id

    allowed_doc_ids = [uuid.uuid4(), uuid.uuid4()]
    fingerprint = uuid.uuid4().hex[:64]  # SHA-256 hex

    turn = ChatTurn(
        tenant_id=tenant_id,
        user_id=user.id,
        scope_mode="household",
        household_id=household_id,
        allowed_fingerprint=fingerprint,
        session_id="test-session-1",
        question_redacted="What is the total AUM?",
        answer_redacted="The total AUM is $180M.",
        citations=[],
        retrieved=[],
        outcome=ChatOutcome.answered,
        model_id="gpt-4o",
        prompt_version="v1",
        graph_version="v1",
        input_tokens=150,
        output_tokens=80,
        latency_ms=230,
    )
    db_session.add(turn)
    db_session.commit()

    # Re-fetch and assert all binding columns
    db_session.expire_all()
    fetched = db_session.get(ChatTurn, turn.id)
    assert fetched is not None
    assert fetched.user_id == user.id
    assert fetched.scope_mode == "household"
    assert fetched.household_id == household_id
    assert fetched.allowed_fingerprint == fingerprint
    assert fetched.question_redacted == "What is the total AUM?"
    assert fetched.answer_redacted == "The total AUM is $180M."


def test_feedback_row_accepts_user_without_guest(db_session):
    """ChatFeedback row accepts user_id set and guest_id NULL."""
    tenant_id = make_tenant(db_session)
    user = make_user(db_session, tenant_id, role="advisor")

    turn = ChatTurn(
        tenant_id=tenant_id,
        user_id=user.id,
        scope_mode="wide",
        session_id="test-session-2",
        question_redacted="Test question",
        answer_redacted="Test answer",
        citations=[],
        retrieved=[],
        outcome=ChatOutcome.answered,
        model_id="gpt-4o",
        prompt_version="v1",
        graph_version="v1",
        input_tokens=10,
        output_tokens=10,
        latency_ms=20,
    )
    db_session.add(turn)
    db_session.commit()

    feedback = ChatFeedback(
        tenant_id=tenant_id,
        turn_id=turn.id,
        user_id=user.id,
        guest_id=None,  # explicit NULL
        rating=FeedbackRating.up,
        comment_redacted="Great answer!",
    )
    db_session.add(feedback)
    db_session.commit()

    db_session.expire_all()
    fetched = db_session.get(ChatFeedback, feedback.id)
    assert fetched is not None
    assert fetched.user_id == user.id
    assert fetched.guest_id is None
    assert fetched.rating == FeedbackRating.up
    assert fetched.comment_redacted == "Great answer!"


def test_feedback_row_accepts_guest_without_user(db_session):
    """ChatFeedback row accepts guest_id set and user_id NULL."""
    from app.assistant.models import Guest

    tenant_id = make_tenant(db_session)
    user = make_user(db_session, tenant_id, role="advisor")

    turn = ChatTurn(
        tenant_id=tenant_id,
        user_id=user.id,
        scope_mode="wide",
        session_id="test-session-3",
        question_redacted="Test question",
        answer_redacted="Test answer",
        citations=[],
        retrieved=[],
        outcome=ChatOutcome.answered,
        model_id="gpt-4o",
        prompt_version="v1",
        graph_version="v1",
        input_tokens=10,
        output_tokens=10,
        latency_ms=20,
    )
    db_session.add(turn)
    db_session.commit()

    guest = Guest(tenant_id=tenant_id)
    db_session.add(guest)
    db_session.commit()

    feedback = ChatFeedback(
        tenant_id=tenant_id,
        turn_id=turn.id,
        user_id=None,  # explicit NULL
        guest_id=guest.id,
        rating=FeedbackRating.down,
        comment_redacted="Did not answer my question",
    )
    db_session.add(feedback)
    db_session.commit()

    db_session.expire_all()
    fetched = db_session.get(ChatFeedback, feedback.id)
    assert fetched is not None
    assert fetched.user_id is None
    assert fetched.guest_id == guest.id
    assert fetched.rating == FeedbackRating.down


def test_timing_row_accepts_user_without_guest(db_session):
    """ChatTurnTiming row accepts user_id set and guest_id NULL."""
    tenant_id = make_tenant(db_session)
    user = make_user(db_session, tenant_id, role="advisor")

    turn = ChatTurn(
        tenant_id=tenant_id,
        user_id=user.id,
        scope_mode="wide",
        session_id="test-session-4",
        question_redacted="Test question",
        answer_redacted="Test answer",
        citations=[],
        retrieved=[],
        outcome=ChatOutcome.answered,
        model_id="gpt-4o",
        prompt_version="v1",
        graph_version="v1",
        input_tokens=10,
        output_tokens=10,
        latency_ms=20,
    )
    db_session.add(turn)
    db_session.commit()

    timing = ChatTurnTiming(
        tenant_id=tenant_id,
        turn_id=turn.id,
        user_id=user.id,
        guest_id=None,
        ttfb_ms=1250,
    )
    db_session.add(timing)
    db_session.commit()

    db_session.expire_all()
    fetched = db_session.get(ChatTurnTiming, timing.id)
    assert fetched is not None
    assert fetched.user_id == user.id
    assert fetched.guest_id is None
    assert fetched.ttfb_ms == 1250


def test_feedback_rejects_neither_user_nor_guest(db_session):
    """ChatFeedback row rejects when both user_id and guest_id are NULL."""
    from app.assistant.models import Guest

    tenant_id = make_tenant(db_session)
    user = make_user(db_session, tenant_id, role="advisor")

    turn = ChatTurn(
        tenant_id=tenant_id,
        user_id=user.id,
        scope_mode="wide",
        session_id="test-session-5",
        question_redacted="Test question",
        answer_redacted="Test answer",
        citations=[],
        retrieved=[],
        outcome=ChatOutcome.answered,
        model_id="gpt-4o",
        prompt_version="v1",
        graph_version="v1",
        input_tokens=10,
        output_tokens=10,
        latency_ms=20,
    )
    db_session.add(turn)
    db_session.commit()

    feedback = ChatFeedback(
        tenant_id=tenant_id,
        turn_id=turn.id,
        user_id=None,
        guest_id=None,
        rating=FeedbackRating.up,
        comment_redacted="Test",
    )
    db_session.add(feedback)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_feedback_rejects_both_user_and_guest(db_session):
    """ChatFeedback row rejects when both user_id and guest_id are set."""
    from app.assistant.models import Guest

    tenant_id = make_tenant(db_session)
    user = make_user(db_session, tenant_id, role="advisor")

    turn = ChatTurn(
        tenant_id=tenant_id,
        user_id=user.id,
        scope_mode="wide",
        session_id="test-session-6",
        question_redacted="Test question",
        answer_redacted="Test answer",
        citations=[],
        retrieved=[],
        outcome=ChatOutcome.answered,
        model_id="gpt-4o",
        prompt_version="v1",
        graph_version="v1",
        input_tokens=10,
        output_tokens=10,
        latency_ms=20,
    )
    db_session.add(turn)
    db_session.commit()

    guest = Guest(tenant_id=tenant_id)
    db_session.add(guest)
    db_session.commit()

    feedback = ChatFeedback(
        tenant_id=tenant_id,
        turn_id=turn.id,
        user_id=user.id,
        guest_id=guest.id,
        rating=FeedbackRating.up,
        comment_redacted="Test",
    )
    db_session.add(feedback)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_timing_rejects_neither_user_nor_guest(db_session):
    """ChatTurnTiming row rejects when both user_id and guest_id are NULL."""
    tenant_id = make_tenant(db_session)
    user = make_user(db_session, tenant_id, role="advisor")

    turn = ChatTurn(
        tenant_id=tenant_id,
        user_id=user.id,
        scope_mode="wide",
        session_id="test-session-7",
        question_redacted="Test question",
        answer_redacted="Test answer",
        citations=[],
        retrieved=[],
        outcome=ChatOutcome.answered,
        model_id="gpt-4o",
        prompt_version="v1",
        graph_version="v1",
        input_tokens=10,
        output_tokens=10,
        latency_ms=20,
    )
    db_session.add(turn)
    db_session.commit()

    timing = ChatTurnTiming(
        tenant_id=tenant_id,
        turn_id=turn.id,
        user_id=None,
        guest_id=None,
        ttfb_ms=1000,
    )
    db_session.add(timing)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_timing_rejects_both_user_and_guest(db_session):
    """ChatTurnTiming row rejects when both user_id and guest_id are set."""
    from app.assistant.models import Guest

    tenant_id = make_tenant(db_session)
    user = make_user(db_session, tenant_id, role="advisor")

    turn = ChatTurn(
        tenant_id=tenant_id,
        user_id=user.id,
        scope_mode="wide",
        session_id="test-session-8",
        question_redacted="Test question",
        answer_redacted="Test answer",
        citations=[],
        retrieved=[],
        outcome=ChatOutcome.answered,
        model_id="gpt-4o",
        prompt_version="v1",
        graph_version="v1",
        input_tokens=10,
        output_tokens=10,
        latency_ms=20,
    )
    db_session.add(turn)
    db_session.commit()

    guest = Guest(tenant_id=tenant_id)
    db_session.add(guest)
    db_session.commit()

    timing = ChatTurnTiming(
        tenant_id=tenant_id,
        turn_id=turn.id,
        user_id=user.id,
        guest_id=guest.id,
        ttfb_ms=1000,
    )
    db_session.add(timing)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_turn_rejects_tenant_scope_mode(db_session):
    """ChatTurn with scope_mode='tenant' raises IntegrityError (only 'wide' or 'household' allowed)."""
    tenant_id = make_tenant(db_session)
    user = make_user(db_session, tenant_id, role="advisor")

    turn = ChatTurn(
        tenant_id=tenant_id,
        user_id=user.id,
        scope_mode="tenant",  # Invalid value - should be 'wide' or 'household'
        session_id="test-session-9",
        question_redacted="Test question",
        answer_redacted="Test answer",
        citations=[],
        retrieved=[],
        outcome=ChatOutcome.answered,
        model_id="gpt-4o",
        prompt_version="v1",
        graph_version="v1",
        input_tokens=10,
        output_tokens=10,
        latency_ms=20,
    )
    db_session.add(turn)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()