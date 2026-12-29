# Runbook: Circuit Breakers & Retry Storms

## Symptoms
- `503` errors with `CircuitBreakerOpen` on payment (`PAYMENT_CIRCUIT_OPEN`) or checkout (`CIRCUIT_BREAKER_OPEN`), OR
- `warn` logs showing `Inventory call retried 5x due to aggressive retry policy` (`INVENTORY_RETRY_STORM`) causing multiplied latency.

## Remediation (Allowlist)
Use action `reset_circuit_breaker` with target:
- `payment_breaker` when payment circuit breaker is open.
- `inventory_retry_policy` when inventory retry storm is active.
- `checkout_breaker` when checkout orchestrator circuit breaker is open.
