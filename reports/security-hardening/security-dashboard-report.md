# Security Dashboard Report

**Route:** `/admin/security` (`src/app/admin/security/page.js`)  
**API:** `/api/admin/security` (`src/app/api/admin/security/route.js`)

## Capabilities Implemented
- **Server-Generated Events Only:** Reads directly from MongoDB `securityEvents` and `auditLogs` collections; protected by `requireAdminSession(auth)`.
- **Summary & Anomaly Detection:** Displays Critical/High alert counts, duplicate `razorpayPaymentId` detection, unverified paid user anomalies, and SHA-256 audit-log integrity verification counts.
- **Live Security Scorecard:** Computes scores dynamically from runtime configuration (`AUTH_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RESEND_WEBHOOK_SECRET`), duplicate payment checks, and audit integrity.
- **Incident Response:** Includes an admin `REVOKE_USER_SESSIONS` action that deletes all active MongoDB sessions for a target email and records an immutable `ADMIN_REVOKE_USER_SESSIONS` event.

## Verification
- Code & build compilation (`next build`): **PASS**
- Admin route authorization scan: **PASS**
- Live browser rendering against production MongoDB: **NOT TESTED**
