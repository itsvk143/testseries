# Examination Integrity Report

## Implemented Controls
1. **Pre-Submission Answer-Key Protection:** `/api/questions` uses `stripQuestionAnswerKeys()` to remove `correctOption`, `correctAnswer`, `answer`, `explanation`, `solution`, and `solutionText` for students prior to submission. Poll Practice (`/api/poll/questions`) also strips answers (**PASS**).
2. **Server-Side Grading & Authoritative Questions:** `/api/test-results` removed the client-supplied `questions` fallback and grades exclusively from MongoDB `testPapers` or server-side `testService.js` (**PASS**).
3. **Single-Submission Lock & Server Timer:** `/api/test-results` enforces one active submission per `(userEmail, testId)` and derives `serverTimeTaken` from `testSessions.startedAt` when available; `/api/test-session` enforces server-authoritative `serverTimeLeft` with monotonic `clientUpdatedAt` (**PASS**).

## Verification
- `stripQuestionAnswerKeys()` & `checkTestAccess()` unit tests: **PASS**
- Live student test-taking + post-submit Solution Review E2E: **NOT TESTED**
