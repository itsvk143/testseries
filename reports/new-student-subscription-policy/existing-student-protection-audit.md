# Existing Student Protection Audit

**Date:** 17 December 2026  
**Branch:** `security/remediation-20261217`

## Guarantees Verified
- **Zero bulk migration:** No scripts or database updates were run against existing `users` or `payments` documents.
- **Fail-safe effective timestamp (`CLASS_BASED_SUBSCRIPTION_EFFECTIVE_AT`):**
  - `getClassBasedPolicyEffectiveDate()` in `src/lib/authorization.js` reads `process.env.CLASS_BASED_SUBSCRIPTION_EFFECTIVE_AT`.
  - If unset (e.g., during development/pre-deployment), `isEligibleForClassBasedPolicy(user)` returns `false`, so all accounts remain on the legacy 732-day rule.
  - Once set to the exact production deployment timestamp, only accounts with server-side `user.createdAt >= effectiveDate` qualify.
- **Class change protection:** Changing `studentClass` in `/api/user/profile` or `/api/admin/users/[id]` never recalculates or extends `authorizationExpiryDate`.
