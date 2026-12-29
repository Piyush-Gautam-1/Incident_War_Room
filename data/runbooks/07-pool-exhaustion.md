# Runbook: Connection & Worker Pool Exhaustion

## Symptoms
- `503 Service Unavailable` responses with `DB_POOL_EXHAUSTED`, `PAYMENT_SOCKET_POOL_EXHAUSTED`, or `WORKER_POOL_EXHAUSTED`.
- Log messages mention `MongoPoolClearedError`, `SocketPoolExhausted`, or `WorkerQueueFullError`.

## Investigation Steps
1. Check `telemetry_logs` for `503` errors and identify whether the exhausted pool is DB connections, payment HTTP sockets, or checkout workers.

## Remediation (Allowlist)
Use action `restore_connection_pool` with target:
- `db_pool` for database connection pool exhaustion.
- `payment_http_pool` for outbound payment socket pool exhaustion.
- `checkout_workers` for checkout worker queue exhaustion.
