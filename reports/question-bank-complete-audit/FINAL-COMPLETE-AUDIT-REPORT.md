# PollTest Complete Question Bank Audit Report

- **Audit ID:** `qb-complete-audit-2026-12-16`
- **Mode:** Strictly READ-ONLY
- **Total Questions Audited:** **58,429** across **7** active subjects (`Biology` = 0 post-migration), **108** chapters, **579** subtopics.

## Final Audit Dashboard

| Metric | Actual Result |
| --- | ---: |
| Total questions | 58,429 |
| Unique questions (non-exact-dup) | 56,809 |
| Exact duplicate groups (P0 + P1) | 940 (60 P0, 880 P1) |
| Near-duplicate pairs (P2, same chapter) | 135,181 |
| Low-count subtopics (< 20 Qs) | 31 |
| Subtopics < 45 Qs | 82 |
| Empty subtopics (0 Qs) | 0 |
| Taxonomy missing-field errors | 0 |
| Question quality failures | 202 |
| Fully usable questions (PASS & unique) | 56,555 |
| Scientifically verified (DB flag) | 39,589 |
| Ready chapters (>= 45 usable Qs) | 101 / 108 |
| Ready subtopics (>= 45 usable Qs) | 487 / 579 |

## Subject-Wise Breakdown

| Subject | Chapters | Subtopics | Questions | Unique | Structurally Valid | Quality Failed | Verified Flagged |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Botany | 17 | 93 | 9,107 | 8,133 | 9,103 | 4 | 90 |
| Chemistry | 25 | 167 | 15,057 | 14,931 | 15,044 | 13 | 15,012 |
| Physics | 22 | 118 | 16,905 | 16,852 | 16,813 | 92 | 16,905 |
| Mathematics | 21 | 92 | 7,492 | 7,448 | 7,400 | 92 | 7,492 |
| Zoology | 15 | 72 | 7,567 | 7,334 | 7,566 | 1 | 90 |
| English Proficiency | 4 | 15 | 1,070 | 1,051 | 1,070 | 0 | 0 |
| Logical Reasoning | 4 | 22 | 1,231 | 1,060 | 1,231 | 0 | 0 |

## Production Readiness Conclusion
- **Read-Only Audit Completed:** All 13 deliverable files generated in `reports/question-bank-complete-audit/`.
- **Priority Repairs:** (1) Resolve the **60** P0 exact-duplicate groups with conflicting answer keys; (2) Fix the **202** structural/LaTeX quality failures; (3) Expand the **31** subtopics with `< 20` questions.
