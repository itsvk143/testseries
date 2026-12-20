# New Registration Logic Audit

## Registration Flow
- **Frontend (`src/components/ProfileCompletion.js`, `src/app/dashboard/page.js`):**
  - Students select `Class 11`, `Class 12`, or `Dropper`.
- **Backend (`src/app/api/user/profile/route.js`):**
  - Validates `studentClass` via `normalizeStudentClass()` (accepts `Class 11`, `Class 12`, `Dropper`, and maps legacy `12 Passed` → `Dropper`; rejects arbitrary values with HTTP `400`).
  - Persists `studentClass: canonicalClass` in MongoDB `users` `$set` (and syncs to `teachingcommunity.in`).
  - Never accepts `subscriptionDurationDays`, `authorizationExpiryDate`, or `createdAt` from client payloads.
