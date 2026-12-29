# Runbook: Missing Database Indexes & Collection Scans

## Symptoms
- `p95LatencyMs` and `dbQueryAvgMs` climb above 350ms–500ms while HTTP status codes remain `200`.
- Logs show `COLLSCAN` warnings on `shop_products`, `shop_orders`, or `shop_carts`.

## Investigation Steps
1. Check `telemetry_metrics` for elevated `dbQueryAvgMs` (>= 250ms) and `p95LatencyMs` (>= 350ms) with low error rate.
2. Search `telemetry_logs` for `COLLSCAN` and note the collection and query field.

## Remediation (Allowlist)
Use action `ensure_db_index` with target:
- `shop_products.category_price` when `GET /api/products` logs `COLLSCAN` on `shop_products`.
- `shop_orders.user_created` when `GET /api/orders/:userId` logs `COLLSCAN` on `shop_orders`.
- `shop_carts.session` when `GET /api/cart/:sessionId` logs `COLLSCAN` on `shop_carts`.
