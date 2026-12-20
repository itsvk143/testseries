# Security Incident Response Plan — PollTest.in

## 1. Detection Sources
- Admin Security Dashboard (`/admin/security`) reading immutable `securityEvents`
- Automated alerts on `CRITICAL` / `HIGH` events:
  - `PAYMENT_FRAUD_DUPLICATE`, `PAYMENT_AMOUNT_MISMATCH`, `PAYMENT_SIGNATURE_INVALID`
  - `AUTH_SUSPENDED_SESSION_REVOKED`, `AUTH_EXCESSIVE_SIMULTANEOUS_SESSIONS`

## 2. Automated & Manual Response Matrix
| Detected Event | Automated Response | Admin / Engineering Action |
|---|---|---|
| Repeated API / coupon / contact requests | HTTP `429` rate limit (`checkRateLimit`) | Review IP/email pattern in `/admin/security` |
| Invalid Razorpay signature or amount mismatch | Reject verification, mark `VERIFICATION_FAILED`, log `CRITICAL` event | Investigate order in `/admin/payments` |
| Duplicate `razorpayPaymentId` reuse | Reject activation, log `PAYMENT_FRAUD_DUPLICATE` | Audit linked accounts; suspend fraudulent account if confirmed |
| Suspended account activity | Block `signIn` & revoke all `sessions` automatically | Verify suspension reason in `/admin/user/[id]` |
| Compromised user session | Admin clicks **Revoke All Sessions** in `/admin/security` (`REVOKE_USER_SESSIONS`) | Notify user to re-authenticate via Google |
| Suspected credential/secret exposure | — | Rotate `AUTH_SECRET`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `MONGODB_URI` in Vercel & MongoDB Atlas |
