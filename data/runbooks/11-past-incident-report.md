# Past Incident Report: INC-2026-0412 (Checkout 500s After Config Push)

## Summary
Checkout requests began failing with HTTP 500 (`ConfigError: invalid taxRate`) immediately after a routine configuration update. No database or memory anomalies were observed.

## Root Cause
An invalid negative tax rate was applied to runtime configuration, causing tax calculation to fail on every checkout request.

## Resolution
Executed `restore_config` targeting `taxRate`, restoring 8% default tax rate. Error rate dropped from 100% to 0% within 5 seconds.
