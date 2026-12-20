# Razorpay Integration & Payment Activation Results

## Server-Side Activation (`src/lib/paymentService.js`)
- `activateStudentTestAccess()` fetches the student's trusted `users` document (`createdAt`, `studentClass`) from MongoDB.
- Computes `{ durationDays, policyType, expiryDate }` using `calculateSubscriptionExpiryForUser(existingUser, startDate)`.
- Stores `subscriptionDurationDays`, `subscriptionPolicyType` (`CLASS_BASED` or `LEGACY_732`), `authorizationStartDate`, and `authorizationExpiryDate` on `users` and in `authorizationHistory`.
- Duplicate payment activation and webhook replay are blocked by `/api/payment/verify` and `/api/payment/webhook` (`webhookEvents` deduplication + `duplicateProcessing` check).
- Failed payments never invoke `activateStudentTestAccess()`.

## Verification
- Code inspection & `next build`: **PASS**
- Live Razorpay Test Mode checkout E2E: **NOT TESTED** in offline CLI (verify on staging with `CLASS_BASED_SUBSCRIPTION_EFFECTIVE_AT` set).
