# Runbook: Broken Deployments & Feature Flag Regressions

## Symptoms
- Sudden `500` errors with JavaScript runtime exceptions (`TypeError`, `RangeError`, `Cannot read properties of undefined`) referencing `checkoutV2`, `pricingV2`, or `cartV2`.
- Error codes: `CHECKOUT_V2_NULL_DEREF`, `PRICING_V2_RANGE_ERROR`, or `CART_V2_CORRUPT_STATE`.

## Investigation Steps
1. Check `telemetry_logs` for `TypeError` / `RangeError` and the v2 feature flag name.

## Remediation (Allowlist)
Use action `rollback_feature_flag` with target `checkoutV2`, `pricingV2`, or `cartV2`.
