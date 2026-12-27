# Permission matrix (task A, approved 2026-11-23)

Status: approved by the owner in the A brainstorm. Input to the A data-model spec and to tasks G, H, I.
Evidence: `artifacts/research/2026-11-23-permission-matrix-validation.md` (Gemini, URLs unverified), `2026-11-21-llm-tool-permission-scoping.md`, `2026-11-20-client-household-scoping-wealth-ai.md`.

## Roles (static seeded users this sprint; no real sign-in)
advisor, billing_ops, compliance, admin.

## Matrix
`own` = only households entitled to that user. `all` = every household in the firm (tenant). `all (read)` = every household, read-only.

| Operation | Advisor | Billing ops | Compliance | Admin |
|---|---|---|---|---|
| Chat and read client docs | own | all | all (read) | N |
| Read firm docs | Y | Y | Y | Y |
| See unassigned docs | N | Y | Y | N |
| Assign a doc to a household | N | Y | N | N |
| Propose a fee run or correction | own | all | N | N |
| Approve or post a fee | N | Y | N | N |
| Reverse a posting | N | Y | N | N |
| View ledger and review queue | own | all | all (read) | N |
| Access log | N | N | Y | Y (system logs, no client content) |
| GL/billing export | N | Y | Y | N |
| Assign users to households | N | N | N | Y |

## Rules that go with it
- Each tool declares one required operation; one central check in `execute()` enforces it before `run`. Hiding a tool by role is minimisation only; the check always runs.
- Role and households are looked up fresh in the DB on every tool call; never cached in the token, never taken from model arguments.
- An ID outside the caller's scope behaves as "does not exist" (404 on routes, "not found" to the model). 403 only where the caller legitimately knows the object (role-limited action).
- Unassigned documents are invisible to client-mode chat and fee proposals until a person with the assign permission assigns them.
- Not in W4: maker-checker (the proposer cannot be the sole approver or reverser of the same fee) is W6 item 4. Per-value limits ("refund under $50") are not permissions; they belong to the policy gate.
- The demo guest is a separate mode entitled to all demo households (decision J); it is not one of these roles.

## Open
- No evidence found for Canadian (CIRO/CSA) role practice, for splitting "reverse" from "post", or for the firm-docs row. These rows are product choices.
