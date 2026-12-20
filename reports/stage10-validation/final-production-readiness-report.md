# Stage 10 — Independent Difficulty Classification Validation & Production Readiness Report

**Date:** 18 December 2026  
**Database Mode:** **STRICT READ-ONLY** (Zero MongoDB writes, deletions, or content changes)  
**Verdict:** **CONDITIONAL PASS**

## 1. Reconciliation of 55,080 Eligible Records & 29,611 Proposed Corrections
- **Backup Records Verified:** `55,080`
- **Active Core Questions Reconciled:** `55,080`
- **Proposed Corrections Reconciled:** `29,611`
  - `VALID_CORRECTION`: **25,508** (`86.1%`) — ready for controlled DB persistence once Atlas storage is resolved.
  - `EXAM_DEPENDENT_DIFFICULTY`: **3,571** — multi-exam questions (e.g., NEET + JEE Main) with `>= 2` tier jumps; quarantined in `rejected-correction-manifest.json` for exam-context calibration.
  - `INCORRECT_PROPOSED_CORRECTION`: **413** — short single-step formula substitution questions incorrectly promoted to Difficult+; rejected and preserved at Moderate/Easy.
  - `INSUFFICIENT_QUESTION_DATA`: **119** — not matched in active `questionBank` snapshot; rejected.
- **Manual Review Records (`194`):** All `194` Mathematics records inspected and classified in `manual-review-required.json` (zero forced difficulty tags).

## 2. Stratified 1,200-Question Sample Validation
| Subject | Sample Target | Sampled | Valid in Sample |
|---|---:|---:|---:|
| Physics | 300 | 300 | 237 |
| Chemistry | 300 | 300 | 272 |
| Botany | 200 | 200 | 199 |
| Zoology | 200 | 200 | 199 |
| Mathematics | 200 | 200 | 125 |
| **Total** | **1,200** | **1,200** | **1,032** |

## 3. Diagram-First & Five-Level Ordering Verification
- Updated `compareQuestionsForPoll()` in `src/lib/pollOrdering.mjs` and bumped `pollCore.mjs` cache key to `v5:` so the hierarchy is strictly:
  1. **Diagram-based questions first** (`hasDiagram = true`)
  2. **Within diagram-based:** Difficulty `5 → 4 → 3 → 2 → 1`
  3. **Then non-diagram:** Difficulty `5 → 4 → 3 → 2 → 1`
  4. **Deterministic tie-breakers:** `diagramPriority DESC → reasoningComplexity DESC → _id ASC`
- `diagram-ordering-validation.json` & `node scripts/poll_ordering_verification_test.mjs`: **PASS** across all 5 subjects (`Physics`, `Chemistry`, `Botany`, `Zoology`, `Mathematics`).

## 4. MongoDB Atlas Storage Audit (Read-Only)
- **Active Data Size:** `474.98 MB` (+ indexes pushing Atlas M0 over `512 MB` quota).
- **Root Cause:** **180 `backup_*` collections** remain inside the same Atlas M0 cluster!
- **Recommendation:** Archive/export those `180` historical `backup_*` collections off-cluster (or upgrade Atlas tier) BEFORE running Stage 13 persistence with `validated-correction-manifest.json` (`25,508` validated updates).
