# Runbook: Cache Stampedes, Stale Prices & Poisoned Cache

## Symptoms
- Either high latency (`380ms+`) on `GET /api/products` with `Cache miss storm on product_catalog`, OR
- `409 Conflict` (`STALE_PRICE_CONFLICT`) during checkout due to stale `price_cache`, OR
- `500` (`CART_CACHE_DESERIALIZATION`) on `GET /api/cart/:sessionId` with `SyntaxError` in `cart_cache`.

## Remediation (Allowlist)
Use action `flush_and_reset_cache` with target `product_catalog`, `price_cache`, or `cart_cache`.
