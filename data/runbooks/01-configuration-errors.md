# Runbook: Configuration & Timeout Misconfigurations

## Symptoms
- Sudden `500` or `502` or `504` errors on checkout or payment endpoints.
- Error messages containing `ConfigError`, `invalid taxRate`, `ECONNREFUSED`, or `MongoNetworkTimeoutError` with abnormally low timeout values (e.g., `1ms`).
- Error rate spikes immediately while CPU and memory remain normal.

## Investigation Steps
1. Check `telemetry_logs` for `INVALID_TAX_CONFIG`, `PAYMENT_GATEWAY_UNREACHABLE`, or `DB_TIMEOUT`.
2. Inspect the failing endpoint (`/api/checkout` or `/api/payments/charge`).

## Remediation (Allowlist)
Use action `restore_config` with target:
- `taxRate` when tax calculation fails due to negative or NaN rate.
- `paymentGatewayUrl` when payment calls fail with `ECONNREFUSED` or unreachable URL.
- `dbTimeoutMs` when DB operations fail with `MongoNetworkTimeoutError` at ~1ms.
