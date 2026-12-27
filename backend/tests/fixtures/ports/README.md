# Port fixtures: where each file comes from

Contract tests (`tests/test_ports_contract.py`) replay these through the adapters offline.

| File | Origin |
|---|---|
| `qbo_creditmemo_created.json`, `qbo_refundreceipt_created.json`, `qbo_fault_validation.json`, `qbo_fault_auth.json` | **Recorded** from the QuickBooks sandbox company on 2026-12-16 by `scripts/record_qbo_sandbox.py` (status and body; realm id and email addresses scrubbed; customer and item names are Intuit's sample sandbox data). Re-record with the script when the API version (`minorversion`) changes. |
| `hubspot_webhook_events.json` | **Hand-written** from the HubSpot webhooks documentation shape. Not recorded: a service key cannot receive webhooks, and the app type that can is not set up. Replace with a recorded payload when W8 builds the receiver. |
| `hubspot_task_created.json`, `hubspot_error_missing_scopes.json` | **Hand-written** from the HubSpot CRM API documentation. Live recording is blocked until the owner adds the tasks and notes scopes to the service key (it currently has contacts read and write only). |

Not covered by any recorded fixture: the QuickBooks stale-object fault (code 5010, tested on a hand-built body in `test_ports_qbo_faults.py`) and QuickBooks rate limiting.
