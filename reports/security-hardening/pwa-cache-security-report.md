# PWA & Cache Security Report

## Implemented Controls
1. **Service Worker (`public/sw.js`):** Strict `Network-Only` for `/api/payment/`, `/api/auth/`, `/api/admin/`, `/api/user/`, `/api/poll/submit`, `/api/test-results`, `/api/test-session`, `/api/test-violations`, `/api/webhooks/`. Only `/api/tests` uses Stale-While-Revalidate (**PASS**).
2. **Account Isolation & Logout Cache Clearing (`src/components/PwaManager.js`):** Clears `clearAccountHierarchyCache` and posts `CLEAR_USER_CACHES` to Service Worker on `unauthenticated` transition or account switch (**PASS**).
3. **IndexedDB / localStorage (`src/lib/testSeriesCache.js`):** Stores only non-sensitive test catalog metadata and counts; never grants authorization (**PASS**).

## Verification
- Code review & production build: **PASS**
- Live browser multi-account switch cache test: **NOT TESTED**
