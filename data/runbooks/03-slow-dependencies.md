# Runbook: Slow Downstream Dependencies

## Symptoms
- Requests succeed (`200` / `201`) but `p95LatencyMs` exceeds 1500ms–2500ms.
- `dbQueryAvgMs` remains low (< 50ms), ruling out database index issues.
- Logs mention slow downstream response times for `payment`, `inventory`, or `shipping`.

## Investigation Steps
1. Compare `p95LatencyMs` vs `dbQueryAvgMs` in `telemetry_metrics`.
2. Inspect `telemetry_logs` for `Slow payment gateway response` or `Slow downstream dependency in checkout`.

## Remediation (Allowlist)
Use action `reset_dependency_latency` with target:
- `payment` when `/api/payments/charge` latency is > 1500ms.
- `inventory` when `/api/checkout` logs high `inventory` latency.
- `shipping` when `/api/checkout` logs high `shipping` latency.
