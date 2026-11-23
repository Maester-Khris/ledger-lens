from pathlib import Path

from app.access.matrix import MATRIX, can, level
from app.access.types import Level, Operation, Role

SPEC_PATH = (
    Path(__file__).resolve().parents[2]
    / "docs"
    / "superpowers"
    / "specs"
    / "2026-11-23-permission-matrix.md"
)

_ROW_LABEL_TO_OPERATION: dict[str, Operation] = {
    "Chat and read client docs": Operation.chat_read_client_docs,
    "Read firm docs": Operation.read_firm_docs,
    "See unassigned docs": Operation.see_unassigned,
    "Assign a doc to a household": Operation.assign_document,
    "Propose a fee run or correction": Operation.propose_fee,
    "Approve or post a fee": Operation.approve_fee,
    "Reverse a posting": Operation.reverse_posting,
    "View ledger and review queue": Operation.view_ledger,
    "Access log": Operation.access_log,
    "GL/billing export": Operation.gl_export,
    "Assign users to households": Operation.assign_users,
}

_COLUMNS: list[Role] = [
    Role.advisor,
    Role.billing_ops,
    Role.compliance,
    Role.admin,
]


def _parse_cell(cell: str) -> Level:
    if cell == "N":
        return Level.none
    if cell == "own":
        return Level.own
    if cell == "all":
        return Level.all
    if cell == "all (read)":
        return Level.read_all
    if cell.startswith("Y"):
        return Level.all
    raise AssertionError(f"Unexpected matrix cell value: {cell!r}")


def test_matrix_matches_the_approved_spec_table() -> None:
    lines = [
        line.strip()
        for line in SPEC_PATH.read_text(encoding="utf-8").splitlines()
        if line.strip().startswith("|")
    ]
    # Skip header row and separator row
    data_rows = lines[2:]
    assert len(data_rows) == len(Operation)

    checked = 0
    for row in data_rows:
        cells = [part.strip() for part in row.strip("|").split("|")]
        op_label, role_cells = cells[0], cells[1:]
        assert op_label in _ROW_LABEL_TO_OPERATION, f"Unknown row label: {op_label!r}"
        assert len(role_cells) == len(_COLUMNS)
        op = _ROW_LABEL_TO_OPERATION[op_label]
        for role, cell in zip(_COLUMNS, role_cells):
            assert level(role, op) == _parse_cell(cell)
            checked += 1

    assert checked == 44


def test_every_role_and_operation_has_a_level() -> None:
    assert len(MATRIX) == 44
    for role in Role:
        for op in Operation:
            assert (role, op) in MATRIX


def test_admin_cannot_read_client_docs_or_approve_fees() -> None:
    assert can(Role.admin, Operation.chat_read_client_docs) is False
    assert can(Role.billing_ops, Operation.approve_fee) is True
