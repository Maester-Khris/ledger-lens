from app.access.types import Level, Operation, Role

# Literal permission matrix from docs/superpowers/specs/2026-11-23-permission-matrix.md.
MATRIX: dict[tuple[Role, Operation], Level] = {
    (Role.advisor, Operation.chat_read_client_docs): Level.own,
    (Role.billing_ops, Operation.chat_read_client_docs): Level.all,
    (Role.compliance, Operation.chat_read_client_docs): Level.read_all,
    (Role.admin, Operation.chat_read_client_docs): Level.none,

    (Role.advisor, Operation.read_firm_docs): Level.all,
    (Role.billing_ops, Operation.read_firm_docs): Level.all,
    (Role.compliance, Operation.read_firm_docs): Level.all,
    (Role.admin, Operation.read_firm_docs): Level.all,

    (Role.advisor, Operation.see_unassigned): Level.none,
    (Role.billing_ops, Operation.see_unassigned): Level.all,
    (Role.compliance, Operation.see_unassigned): Level.all,
    (Role.admin, Operation.see_unassigned): Level.none,

    (Role.advisor, Operation.assign_document): Level.none,
    (Role.billing_ops, Operation.assign_document): Level.all,
    (Role.compliance, Operation.assign_document): Level.none,
    (Role.admin, Operation.assign_document): Level.none,

    (Role.advisor, Operation.propose_fee): Level.own,
    (Role.billing_ops, Operation.propose_fee): Level.all,
    (Role.compliance, Operation.propose_fee): Level.none,
    (Role.admin, Operation.propose_fee): Level.none,

    (Role.advisor, Operation.approve_fee): Level.none,
    (Role.billing_ops, Operation.approve_fee): Level.all,
    (Role.compliance, Operation.approve_fee): Level.none,
    (Role.admin, Operation.approve_fee): Level.none,

    (Role.advisor, Operation.reverse_posting): Level.none,
    (Role.billing_ops, Operation.reverse_posting): Level.all,
    (Role.compliance, Operation.reverse_posting): Level.none,
    (Role.admin, Operation.reverse_posting): Level.none,

    (Role.advisor, Operation.view_ledger): Level.own,
    (Role.billing_ops, Operation.view_ledger): Level.all,
    (Role.compliance, Operation.view_ledger): Level.read_all,
    (Role.admin, Operation.view_ledger): Level.none,

    (Role.advisor, Operation.access_log): Level.none,
    (Role.billing_ops, Operation.access_log): Level.none,
    (Role.compliance, Operation.access_log): Level.all,
    (Role.admin, Operation.access_log): Level.all,

    (Role.advisor, Operation.gl_export): Level.none,
    (Role.billing_ops, Operation.gl_export): Level.all,
    (Role.compliance, Operation.gl_export): Level.all,
    (Role.admin, Operation.gl_export): Level.none,

    (Role.advisor, Operation.assign_users): Level.none,
    (Role.billing_ops, Operation.assign_users): Level.none,
    (Role.compliance, Operation.assign_users): Level.none,
    (Role.admin, Operation.assign_users): Level.all,
}


def level(role: Role, operation: Operation) -> Level:
    """Return the access level granted to a role for an operation."""
    return MATRIX[(role, operation)]


def can(role: Role, operation: Operation) -> bool:
    """Return True when the role has any access level other than none."""
    return level(role, operation) is not Level.none
