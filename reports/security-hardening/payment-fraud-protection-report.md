# Payment Fraud Protection Report

## Implemented Controls
1. **Legacy Bypass Decommissioned:** `/api/create-order` and `/api/verify-payment` return `HTTP 410 LEGACY_ENDPOINT_DISABLED` (**PASS**).
2. **Fail-Closed Verification (`/api/payment/verify`):** Aborts with `HTTP 503` if `razorpay.payments.fetch()` fails; verifies HMAC-SHA256 (`timingSafeEqual`), order ownership, amount, currency, gateway status (`captured`/`authorized`), and duplicate `razorpayPaymentId` (**PASS**).
3. **Webhook Replay Protection (`/api/payment/webhook`):** Deduplicates `x-razorpay-event-id` via `webhookEvents` collection and emits `PAYMENT_WEBHOOK_REPLAY` on replays (**PASS**).
4. **IDOR & Rate Limiting:** `/api/payment/track-status` enforces order ownership; `/api/payment/create-order`, `/api/payment/validate-coupon`, and `/api/payment/track-status` enforce sliding-window rate limits (**PASS**).
5. **Fraud Event Logging & Dashboard Anomaly Queries:** Logs `PAYMENT_SIGNATURE_INVALID`, `PAYMENT_AMOUNT_MISMATCH`, `PAYMENT_FRAUD_DUPLICATE`, and `SUBSCRIPTION_ACTIVATED`; `/api/admin/security` aggregates duplicate payment IDs and unverified paid accounts (**PASS**).

## Verification
- Legacy `410` unit tests & `next build`: **PASS**
- Live Razorpay Test Mode checkout & webhook replay E2E: **NOT TESTED**
