# Runbook: Payload & Schema Validation Regressions

## Symptoms
- `400 Bad Request` (`VALIDATION_STRICT_SCHEMA`) complaining about missing `taxJurisdictionCode` on checkout.
- `413 Payload Too Large` (`PAYLOAD_TOO_LARGE`) with `maxBodyBytes=64`.
- `422 Unprocessable Entity` (`UNSUPPORTED_CURRENCY`) rejecting `USD` on payments.

## Remediation (Allowlist)
Use action `restore_validation_policy` with target:
- `checkout_schema` for strict checkout schema rejections (`400`).
- `body_size_limit` for `413 PayloadTooLargeError`.
- `currency_policy` for `422` rejecting `USD`.
