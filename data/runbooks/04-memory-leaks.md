# Runbook: Memory Leaks & Buffer Retention

## Symptoms
- `memoryRssMb` and `heapUsedMb` grow steadily across metric snapshots, pushing service status to `degraded` or `critical`.
- Logs contain `High memory warning` or mention retained buffers in `catalog`, `cart`, or `checkout` handlers.
- HTTP status codes may still be `200` / `201`.

## Investigation Steps
1. Check `telemetry_metrics` for rising `memoryRssMb` or `heapUsedMb`.
2. Check `telemetry_logs` or recent endpoint activity to identify whether `catalog` (`/api/products`), `cart` (`/api/cart/items`), or `checkout` (`/api/checkout`) is retaining buffers.

## Remediation (Allowlist)
Use action `clear_memory_leak` with target `catalog`, `cart`, or `checkout`.
