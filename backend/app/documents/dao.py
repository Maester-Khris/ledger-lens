import hashlib
import re
import uuid
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

from sqlalchemy import Select, Enum as SAEnum, Text, any_, bindparam, column, func, select, table
from sqlalchemy.dialects.postgresql import ARRAY, UUID, insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.access import dao as access_dao
from app.access.matrix import level
from app.access.types import Level, Operation, Principal
from app.documents import store, vault
from app.documents.errors import DocumentNotFound, VersionNotFound
from app.documents.models import (Document, DocumentDescription, DocumentElement, DocumentPlacement, DocumentVersion,
                                  ElementBox, PiiToken, VersionEvent)
from app.documents.redact import PII_ENTITIES, TOKEN_PATTERN, PiiSpan, apply_redaction, normalise_value, token_maker, REGEX_RECOGNIZERS
from app.documents.sniff import PdfFacts
from app.documents.types import DocumentScope, DocumentType, VersionStage

PDF_MIME = "application/pdf"


@dataclass(frozen=True)
class UploadResult:
    document: Document
    version: DocumentVersion
    created: bool


@dataclass(frozen=True)
class Placement:
    scope: DocumentScope
    household_id: uuid.UUID | None


_CURRENT_PLACEMENT = table(
    "document_current_placement",
    column("document_id", UUID(as_uuid=True)),
    column("scope", SAEnum(DocumentScope, name="document_scope", native_enum=True)),
    column("household_id", UUID(as_uuid=True)),
)


def place_document(
    session: Session,
    document_id: uuid.UUID,
    scope: DocumentScope,
    household_id: uuid.UUID | None,
    placed_by: str,
) -> None:
    """Append a placement row; the latest row per document wins in document_current_placement."""
    session.add(
        DocumentPlacement(
            document_id=document_id,
            scope=scope,
            household_id=household_id,
            placed_by=placed_by,
        )
    )


def current_placement(session: Session, document_id: uuid.UUID) -> Placement | None:
    row = session.execute(
        select(_CURRENT_PLACEMENT.c.scope, _CURRENT_PLACEMENT.c.household_id)
        .where(_CURRENT_PLACEMENT.c.document_id == document_id)
    ).one_or_none()
    if row is None:
        return None
    return Placement(scope=row.scope, household_id=row.household_id)


# ---------- Visibility resolver (household scoping) ----------

def tenant_document_ids(session: Session, tenant_id: uuid.UUID) -> list[uuid.UUID]:
    return list(session.scalars(select(Document.id).where(Document.tenant_id == tenant_id)))


def allowed_document_set_fingerprint(document_ids: Sequence[uuid.UUID]) -> str:
    joined = "\n".join(sorted(str(d) for d in document_ids))
    return hashlib.sha256(joined.encode()).hexdigest()


def allowed_document_ids(
    session: Session,
    tenant_id: uuid.UUID,
    principal: Principal,
    *,
    household_id: uuid.UUID | None = None,
) -> list[uuid.UUID]:
    """Document IDs visible to `principal` now, from current placement + live entitlements.

    Wide mode (household_id=None): every entitled household's client docs, firm docs per the
    matrix, and unassigned docs only where see_unassigned allows in wide mode. Household mode
    narrows client docs to the selected household (firm docs stay; unassigned always excluded).
    A selection outside the principal's entitlements fails closed with []. Guests/anonymous in
    wide mode keep today's tenant-wide behaviour (including placement-less rows); in household
    mode they narrow exactly like a user. Users never see placement-less documents.
    Sorted by str(id) so fingerprints are stable. Recomputed fresh on every call.
    """
    if principal.tenant_id != tenant_id:
        return []
    principal = access_dao.fresh_principal(session, principal)
    if principal is None or principal.tenant_id != tenant_id:
        return []
    entitled = access_dao.allowed_households(session, principal)
    if household_id is not None and household_id not in entitled:
        return []

    if principal.kind in ("guest", "anonymous") and household_id is None:
        return sorted(tenant_document_ids(session, tenant_id), key=str)

    rows = session.execute(
        select(_CURRENT_PLACEMENT.c.document_id, _CURRENT_PLACEMENT.c.scope, _CURRENT_PLACEMENT.c.household_id)
        .join(Document, Document.id == _CURRENT_PLACEMENT.c.document_id)
        .where(Document.tenant_id == tenant_id)
    ).all()

    ids: list[uuid.UUID] = []
    for document_id, scope, placed_household_id in rows:
        if principal.kind in ("guest", "anonymous"):
            # Household mode only (wide handled above): selected client's docs + firm.
            if scope is DocumentScope.firm:
                ids.append(document_id)
            elif scope is DocumentScope.client and placed_household_id == household_id:
                ids.append(document_id)
            continue
        if scope is DocumentScope.client:
            if placed_household_id in entitled and (
                household_id is None or placed_household_id == household_id
            ):
                ids.append(document_id)
        elif scope is DocumentScope.firm:
            if level(principal.role, Operation.read_firm_docs) is not Level.none:
                ids.append(document_id)
        elif scope is DocumentScope.unassigned:
            if household_id is None and level(principal.role, Operation.see_unassigned) is not Level.none:
                ids.append(document_id)
    return sorted(ids, key=str)


def client_document_ids_in_households(session: Session, tenant_id: uuid.UUID, household_ids: Iterable[uuid.UUID]) -> set[uuid.UUID]:
    """Documents whose current placement is client scope in one of `household_ids` (firm and unassigned documents are never in it)."""
    return set(session.scalars(
        select(_CURRENT_PLACEMENT.c.document_id)
        .join(Document, Document.id == _CURRENT_PLACEMENT.c.document_id)
        .where(Document.tenant_id == tenant_id, _CURRENT_PLACEMENT.c.scope == DocumentScope.client,
               _CURRENT_PLACEMENT.c.household_id.in_(list(household_ids)))
    ))


def document_is_visible(
    session: Session,
    tenant_id: uuid.UUID,
    principal: Principal,
    document_id: uuid.UUID,
    *,
    household_id: uuid.UUID | None = None,
) -> bool:
    return document_id in set(allowed_document_ids(session, tenant_id, principal, household_id=household_id))


def _document(
    session: Session, tenant_id: uuid.UUID, document_key: str, title: str, source_url: str | None,
    household_id: uuid.UUID | None, placed_by: str = "ingest",
) -> Document:
    inserted_id = session.scalar(
        insert(Document)
        .values(tenant_id=tenant_id, document_key=document_key, doc_type=DocumentType.contract,
                title=title, source_url=source_url, household_id=household_id)
        .on_conflict_do_nothing(constraint="uq_documents_tenant_key")
        .returning(Document.id)
    )
    if inserted_id is not None:
        scope = DocumentScope.client if household_id is not None else DocumentScope.unassigned
        place_document(session, inserted_id, scope, household_id, placed_by)
    return session.scalars(
        select(Document).where(Document.tenant_id == tenant_id, Document.document_key == document_key)
    ).one()


def register_upload(
    session: Session,
    *,
    tenant_id: uuid.UUID,
    document_key: str,
    title: str,
    source_url: str | None,
    data: bytes,
    facts: PdfFacts,
    uploaded_by: str,
    store_root: Path,
    household_id: uuid.UUID | None = None,
) -> UploadResult:
    """The first upload of a document_key sets its title, source and household; later versions keep them."""
    sha256 = store.save_original(store_root, data)
    for attempt in range(2):  # one retry: a concurrent upload may take the next version number first
        document = _document(session, tenant_id, document_key, title, source_url, household_id, placed_by=uploaded_by)
        existing = session.scalars(
            select(DocumentVersion).where(DocumentVersion.document_id == document.id, DocumentVersion.file_sha256 == sha256)
        ).one_or_none()
        if existing is not None:
            session.commit()
            return UploadResult(document, existing, created=False)
        next_version = session.scalar(
            select(func.coalesce(func.max(DocumentVersion.version), 0) + 1).where(DocumentVersion.document_id == document.id)
        )
        version = DocumentVersion(
            document_id=document.id, version=next_version, file_sha256=sha256, mime_type=PDF_MIME,
            byte_size=facts.byte_size, page_count=facts.page_count, uploaded_by=uploaded_by,
        )
        try:
            session.add(version)
            session.flush()
            append_event(session, version.id, VersionStage.stored, {"file_sha256": sha256})
            session.commit()
            return UploadResult(document, version, created=True)
        except IntegrityError:
            session.rollback()
            if attempt == 1:
                raise
    raise AssertionError("unreachable")


def append_event(session: Session, version_id: uuid.UUID, stage: VersionStage, detail: dict) -> None:
    session.add(VersionEvent(version_id=version_id, stage=stage, detail=detail))


def version_events(session: Session, version_id: uuid.UUID) -> list[VersionEvent]:
    return list(session.scalars(select(VersionEvent).where(VersionEvent.version_id == version_id).order_by(VersionEvent.id)))


def version_events_for_document(session: Session, document_id: uuid.UUID) -> list[tuple[int, VersionEvent]]:
    rows = session.execute(
        select(DocumentVersion.version, VersionEvent).join(VersionEvent, VersionEvent.version_id == DocumentVersion.id)
        .where(DocumentVersion.document_id == document_id).order_by(VersionEvent.id)
    )
    return [(version, event) for version, event in rows]


def get_version(session: Session, version_id: uuid.UUID) -> DocumentVersion:
    version = session.get(DocumentVersion, version_id)
    if version is None:
        raise VersionNotFound(f"Document version {version_id} does not exist.")
    return version


def all_version_ids(session: Session) -> list[uuid.UUID]:
    # ponytail: scans every version on each worker poll; add a "pending" query when the corpus grows past hundreds
    return list(session.scalars(select(DocumentVersion.id).order_by(DocumentVersion.created_at)))


# ---------- PII vault ----------

def save_tokens(session: Session, tenant_id: uuid.UUID, tokens: Mapping[str, tuple[str, str]], key: str) -> None:
    """No commit. A token already in the vault is left alone (same value, same token)."""
    if not tokens:
        return
    rows = [
        {"tenant_id": tenant_id, "token": token, "entity_type": entity_type, "value_encrypted": vault.encrypt_value(value, key)}
        for token, (entity_type, value) in tokens.items()
    ]
    session.execute(insert(PiiToken).values(rows).on_conflict_do_nothing(index_elements=["tenant_id", "token"]))


def _reveal_tokens(
    session: Session, tenant_id: uuid.UUID, texts: Sequence[str], key: str, wanted: set[str],
) -> list[str]:
    if not wanted:
        return list(texts)
    values = {
        row.token: vault.decrypt_value(row.value_encrypted, key)
        for row in session.scalars(select(PiiToken).where(PiiToken.tenant_id == tenant_id, PiiToken.token.in_(wanted)))
    }
    return [TOKEN_PATTERN.sub(lambda m: values.get(m.group(0), m.group(0)), text) for text in texts]


def reveal(session: Session, tenant_id: uuid.UUID, texts: Sequence[str], key: str) -> list[str]:
    """Display only: swap tokens back to values. Unknown tokens stay as they are."""
    wanted = {match.group(0) for text in texts for match in TOKEN_PATTERN.finditer(text)}
    return _reveal_tokens(session, tenant_id, texts, key, wanted)


def reveal_in_scope(
    session: Session,
    tenant_id: uuid.UUID,
    texts: Sequence[str],
    key: str,
    *,
    allowed_sources: Sequence[str],
) -> list[str]:
    """Display only: swap tokens back when the token also appeared in an allowed source."""
    allowed = {match.group(0) for source in allowed_sources for match in TOKEN_PATTERN.finditer(source)}
    if not allowed:
        return list(texts)
    wanted = {match.group(0) for text in texts for match in TOKEN_PATTERN.finditer(text)} & allowed
    return _reveal_tokens(session, tenant_id, texts, key, wanted)


# ---------- Element queries ----------

def list_elements(session: Session, version_id: uuid.UUID) -> list[DocumentElement]:
    return list(
        session.scalars(select(DocumentElement).where(DocumentElement.version_id == version_id).order_by(DocumentElement.ordinal))
    )


def _document_for_version(version_id: uuid.UUID) -> Select:
    return select(Document).join(DocumentVersion, DocumentVersion.document_id == Document.id).where(DocumentVersion.id == version_id)


def get_document_for_version(session: Session, version_id: uuid.UUID) -> Document:
    return session.scalars(_document_for_version(version_id)).one()


def find_document_for_version(session: Session, version_id: uuid.UUID) -> Document | None:
    """For request paths: row-level security hides another household's document, which must read as a missing one."""
    return session.scalars(_document_for_version(version_id)).one_or_none()


def parsed_detail(session: Session, version_id: uuid.UUID) -> dict:
    event = session.scalars(
        select(VersionEvent)
        .where(VersionEvent.version_id == version_id, VersionEvent.stage == VersionStage.parsed)
        .order_by(VersionEvent.id.desc())
    ).first()
    return {} if event is None else dict(event.detail)


# ---------- Document listing ----------

@dataclass(frozen=True)
class DocumentRow:
    document: Document
    version: DocumentVersion
    events: list[VersionEvent]
    element_count: int
    description: str | None = None
    household_id: uuid.UUID | None = None  # from current placement, not frozen column


def _row(session: Session, document: Document) -> DocumentRow:
    version = session.scalars(
        select(DocumentVersion).where(DocumentVersion.document_id == document.id).order_by(DocumentVersion.version.desc())
    ).first()
    if version is None:
        raise DocumentNotFound(f"Document {document.id} has no versions.")
    count = session.scalar(select(func.count()).select_from(DocumentElement).where(DocumentElement.version_id == version.id))
    description = session.scalar(select(DocumentDescription.description).where(DocumentDescription.document_id == document.id))
    # household_id comes from current placement (authority for visibility and billing), not frozen column
    placement = current_placement(session, document.id)
    return DocumentRow(document, version, version_events(session, version.id), count, description,
                       household_id=placement.household_id if placement else None)


def list_documents(session: Session, tenant_id: uuid.UUID, allowed_ids: list[uuid.UUID] | None = None) -> list[DocumentRow]:
    """List documents, optionally scoped to a pre-filtered set of allowed document IDs.

    If allowed_ids is provided, only documents in that set are returned (already sorted by str(id)).
    If None, returns all tenant documents (legacy behavior, used for guests in wide mode or tests).
    """
    if allowed_ids is not None:
        if not allowed_ids:
            return []
        documents = session.scalars(
            select(Document).where(Document.tenant_id == tenant_id, Document.id.in_(allowed_ids))
            .order_by(Document.created_at.desc())
        )
        return [_row(session, document) for document in documents]
    # ponytail: N+1 queries per document; fine for a handful of contracts, one grouped query when it isn't
    documents = session.scalars(select(Document).where(Document.tenant_id == tenant_id).order_by(Document.created_at.desc()))
    return [_row(session, document) for document in documents]


@dataclass(frozen=True)
class DocumentTitle:
    id: uuid.UUID
    document_key: str
    title: str


def document_titles(
    session: Session,
    tenant_id: uuid.UUID,
    document_id: uuid.UUID | None = None,
    *,
    allowed_ids: Sequence[uuid.UUID] | None = None,
) -> list[DocumentTitle]:
    """Id, key and title only, in one query: what the chat needs (list_documents loads versions, events and counts)."""
    if allowed_ids is not None and not allowed_ids:
        return []
    query = select(Document.id, Document.document_key, Document.title).where(Document.tenant_id == tenant_id)
    if document_id is not None:
        query = query.where(Document.id == document_id)
    if allowed_ids is not None:
        query = query.where(Document.id.in_(allowed_ids))
    return [DocumentTitle(*row) for row in session.execute(query.order_by(Document.created_at.desc()))]


def find_documents(
    session: Session,
    tenant_id: uuid.UUID,
    name: str,
    document_id: uuid.UUID | None = None,
    limit: int = 5,
    *,
    allowed_ids: Sequence[uuid.UUID] | None = None,
) -> list[DocumentTitle]:
    """Name lookup over title and key, one query.

    ponytail: the tsvector is computed per query, with no index; add a stored tsvector and a GIN index past a few
    thousand documents.
    """
    if allowed_ids is not None and not allowed_ids:
        return []
    words = re.findall(r"[^\W_]+", name)  # letters and digits only (accents kept): no tsquery operator gets through
    if not words:
        return []
    tsquery = func.to_tsquery("english", bindparam("query", " | ".join(w.lower() for w in words)))
    vector = func.to_tsvector(
        "english",
        Document.title.concat(" ").concat(func.replace(Document.document_key, "-", " ")),
    )
    query = (
        select(Document.id, Document.document_key, Document.title)
        .where(Document.tenant_id == tenant_id, vector.op("@@")(tsquery))
    )
    if document_id is not None:
        query = query.where(Document.id == document_id)
    if allowed_ids is not None:
        query = query.where(Document.id.in_(allowed_ids))
    query = query.order_by(func.ts_rank(vector, tsquery).desc(), Document.created_at.desc()).limit(limit)
    return [DocumentTitle(*row) for row in session.execute(query)]


def get_document_row(session: Session, tenant_id: uuid.UUID, document_id: uuid.UUID) -> DocumentRow:
    document = session.get(Document, document_id)
    if document is None or document.tenant_id != tenant_id:
        raise DocumentNotFound(f"Document {document_id} does not exist.")
    return _row(session, document)


def get_version_by_number(session: Session, tenant_id: uuid.UUID, document_id: uuid.UUID, version: int) -> DocumentVersion:
    get_document_row(session, tenant_id, document_id)  # tenant check
    row = session.scalars(
        select(DocumentVersion).where(DocumentVersion.document_id == document_id, DocumentVersion.version == version)
    ).one_or_none()
    if row is None:
        raise VersionNotFound(f"Document {document_id} has no version {version}.")
    return row


def current_version_id(session: Session, document_id: uuid.UUID) -> uuid.UUID:
    return session.scalars(
        select(DocumentVersion.id).where(DocumentVersion.document_id == document_id).order_by(DocumentVersion.version.desc())
    ).first()

MAX_WINDOW_WORDS = 4
_WORD = re.compile(r"\S+")
_TRAILING_PUNCTUATION = ".,;:!?)\"'"

def tokenize_known_values(session: Session, tenant_id: uuid.UUID, text: str, hmac_key: str, vault_key: str) -> str:
    """Tokenise PII in a question without loading spaCy in the API: hash every 1–4 word window and keep
    the ones the vault already knows. Only values seen in an ingested document can match (by design).
    Then, apply regex recognizers to tokenise standard PII even if it wasn't seen before."""
    words = list(_WORD.finditer(text))
    make = token_maker(tenant_id, hmac_key)
    candidates: dict[str, PiiSpan] = {}
    for i in range(len(words)):
        for n in range(1, MAX_WINDOW_WORDS + 1):
            if i + n > len(words):
                break
            start, end = words[i].start(), words[i + n - 1].end()
            while end > start and text[end - 1] in _TRAILING_PUNCTUATION:
                end -= 1
            value = normalise_value(text[start:end])
            for entity_type in PII_ENTITIES:
                candidates[make(entity_type, value)] = PiiSpan(start, end, entity_type, 1.0)
    # One array parameter, not an IN list of hundreds of binds (621 for a 17-word question): SQLAlchemy's and psycopg's
    # cost grows with the bind count (spec C3a).
    candidate_tokens = bindparam("candidate_tokens", list(candidates), type_=ARRAY(Text))
    known = set(session.scalars(select(PiiToken.token).where(PiiToken.tenant_id == tenant_id,
                                                             PiiToken.token == any_(candidate_tokens))))
    
    # First apply known values
    redacted_text = apply_redaction(text, [candidates[t] for t in known], tenant_id, hmac_key).text

    # Then apply regexes for unknown standard PII
    new_spans: list[PiiSpan] = []
    for entity_type, (pattern, validator) in REGEX_RECOGNIZERS.items():
        for match in pattern.finditer(redacted_text):
            if validator is None or validator(match.group(0)):
                new_spans.append(PiiSpan(match.start(), match.end(), entity_type, 1.0))
            
    if new_spans:
        redaction = apply_redaction(redacted_text, new_spans, tenant_id, hmac_key)
        save_tokens(session, tenant_id, redaction.tokens, vault_key)
        redacted_text = redaction.text

    return redacted_text



def find_document(session: Session, tenant_id: uuid.UUID, document_id: uuid.UUID) -> Document | None:
    document = session.get(Document, document_id)
    return document if document is not None and document.tenant_id == tenant_id else None


def first_page(session: Session, element_ids: Sequence[uuid.UUID]) -> int | None:
    if not element_ids:
        return None
    return session.scalar(select(func.min(DocumentElement.page_start)).where(DocumentElement.id.in_(element_ids)))

def last_event_at(session: Session, tenant_id: uuid.UUID) -> datetime | None:
    return session.scalar(
        select(func.max(VersionEvent.created_at))
        .join(DocumentVersion, DocumentVersion.id == VersionEvent.version_id)
        .join(Document, Document.id == DocumentVersion.document_id)
        .where(Document.tenant_id == tenant_id)
    )

def version_number(session: Session, version_id: uuid.UUID) -> int:
    return session.get(DocumentVersion, version_id).version


def save_boxes(session: Session, element_id: uuid.UUID, boxes: list[dict]) -> None:
    """Insert once; a second call for the same element is a no-op (the backfill and parse_redact may both reach it)."""
    session.execute(insert(ElementBox).values(element_id=element_id, boxes=boxes).on_conflict_do_nothing())


def element_boxes(session: Session, element_ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, list[dict]]:
    if not element_ids:
        return {}
    rows = session.scalars(select(ElementBox).where(ElementBox.element_id.in_(element_ids)))
    return {row.element_id: row.boxes for row in rows}
