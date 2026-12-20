# PollTest.in — Security Remediation Summary

**Date:** 17 December 2026  
**Branch:** `security/remediation-20261217`  
**Baseline:** Read-Only Security Audit (`security_audit_report_20261217.md`)

## 1. Remediated Findings

| ID | Severity | Vulnerability | Status | Key Fix |
|---|---|---|---|---|
| **VULN-01** | CRITICAL | Legacy Payment Bypass (`/api/create-order`, `/api/verify-payment`) | **PASS** | Decommissioned both legacy routes (`HTTP 410`). |
| **VULN-02** | CRITICAL | Answer-Key Leakage (`/api/questions`) | **PASS** | Stripped `correctOption`, `correctAnswer`, `answer`, `explanation`, `solution`, `solutionText` for students pre-submission; revealed only on verified `review=1` or post-submit `POST /api/test-results`. |
| **VULN-03** | CRITICAL | Admin API Authorization Bypass (3 `audit-*-chapters` POST routes) | **PASS** | Enforced `requireAdminSession(auth)` across all 3 routes; verified 54/54 admin routes now enforce role checks. |
| **VULN-04** | HIGH | Test Result Manipulation & Repeat Submissions (`/api/test-results`) | **PARTIAL** | Removed client-supplied `questions` fallback; added single-submission lock per `(userEmail, testId)` and server `timeTaken` from `testSessions`. Live DB E2E test pending. |
| **VULN-05** | HIGH | Suspended Account Bypass (`/api/user/profile`) | **PASS** | Enforced `accountStatus === 'SUSPENDED'` before paid/free authorization evaluation. |
| **VULN-06** | HIGH | File Upload Stored XSS & Path Traversal (`/api/upload`) | **PASS** | Blocked SVG, enforced magic-byte validation (`PNG/JPG/WebP/GIF`), 5 MB size cap, and UUID filenames. |
| **VULN-07** | HIGH | Fail-Open Razorpay & Resend Verification | **PASS** | Made `razorpay.payments.fetch()` fail-closed (`HTTP 503`); required `RESEND_WEBHOOK_SECRET` in production. |
| **VULN-08** | HIGH | Dependency Vulnerabilities | **PARTIAL** | Ran `npm audit fix` (patched `next-auth`, `@auth/core`, `@auth/mongodb-adapter`, `mongodb@6.22.0`, `nanoid`, `follow-redirects`, `zod`, `source-map-js`). Pinned `next@16.1.5` (`16.5.3` available) and `mongodb@6.x` still have advisories requiring a planned framework upgrade. |
| **VULN-09** | MEDIUM | Missing Global HTTP Security Headers | **PASS** | Added `CSP`, `HSTS`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` in `next.config.mjs`. |
| **VULN-10** | MEDIUM | MongoDB `$regex` Injection / ReDoS | **PASS** | Added `escapeRegex()` and `buildExactEmailRegex()` in `src/lib/security.js` and applied across 9 modules/routes. |
| **VULN-11** | MEDIUM | IDOR on `/api/payment/track-status` | **PASS** | Added order ownership check (`payment.email === session.user.email`). |
| **VULN-12** | MEDIUM | Missing Rate Limiting | **PASS** | Added sliding-window `checkRateLimit()` on `/api/contact`, `/api/payment/create-order`, `/api/payment/validate-coupon`, `/api/payment/track-status`, and `/api/reports`. |
| **VULN-13** | MEDIUM | Middleware Cookie-Presence Check | **PASS** | Verified all 54 `/api/admin/*` endpoints and `/admin/layout.js` independently enforce server-side admin role checks. |
| **VULN-14** | LOW | Excessive User Data in `/api/user/profile` | **PASS** | Stripped `authorizationHistory` from `GET` and `POST` responses. |
| **VULN-15** | LOW | Gateway Error Disclosure in `/api/payment/create-order` | **PASS** | Removed raw `details` field from `500` error responses. |
| **VULN-16** | INFO | Tracked `.auth-error.log` in Git | **PASS** | Added `.auth-error.log` to `.gitignore` and untracked via `git rm --cached`. |

## 2. Verification Evidence
- `npm run build`: **PASS** (`exit code 0`, 87 routes compiled).
- Security unit assertions (`escapeRegex`, `buildExactEmailRegex`, `isAdminIdentity`, `stripQuestionAnswerKeys`, `checkRateLimit`, legacy `410` responses, `next.config.mjs` headers): **PASS**.
- Static admin-route authorization scan: **54/54 routes PASS** (`0` missing admin checks).
