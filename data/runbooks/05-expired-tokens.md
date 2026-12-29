# Runbook: Expired Service Tokens & Auth Secrets

## Symptoms
- Sudden `401 Unauthorized` or `403 Forbidden` responses on payment or checkout endpoints.
- Error codes include `PAYMENT_TOKEN_EXPIRED`, `WEBHOOK_SIGNER_EXPIRED`, or `INVENTORY_TOKEN_EXPIRED`.

## Investigation Steps
1. Inspect `telemetry_logs` for `401` or `403` errors and note which credential failed (`payment_api`, `webhook_signer`, or internal `inventory` token).

## Remediation (Allowlist)
Use action `rotate_service_token` with target:
- `payment_api` for payment provider bearer token expiration.
- `webhook_signer` for webhook HMAC signing secret expiration.
- `inventory_internal` for internal inventory service 403 token expiration.
