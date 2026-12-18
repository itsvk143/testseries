# PollTest.in — Complete Question-Level Difficulty Tag Audit Report

**Date:** 17 December 2026  
**Status:** **CONDITIONAL PASS** *(Complete Read-Only Audit, Backup & Manifest Generated; MongoDB Write Blocked by Atlas M0 512 MB Quota)*

## 1. Overall Statistics
- **Total `questionBank` Records:** `58,969`
- **Eligible Core-Subject Active Questions Audited:** `55,080`
- **Non-Core Skipped (Logical Reasoning / English Proficiency):** `2,301`
- **Inactive/Archived Skipped:** `1,588`
- **Correct Existing Tags:** `25,275`
- **Incorrect Existing Tags (Proposed Corrections):** `29,611`
- **Missing Tags:** `0`
- **Invalid Tags:** `0`
- **Flagged for Manual Review:** `194` (Mathematics records with missing options or `<10` char text; see `manual-review-flagged.json`)

## 2. Subject-Wise Breakdown

| Subject | Total Audited | Correct Tags | Incorrect Tags | Missing | Invalid | Manual Review |
|---|---:|---:|---:|---:|---:|---:|
| Physics | 16,695 | 7,215 | 9,480 | 0 | 0 | 0 |
| Chemistry | 15,527 | 8,409 | 7,118 | 0 | 0 | 0 |
| Botany | 8,132 | 3,898 | 4,234 | 0 | 0 | 0 |
| Zoology | 7,603 | 3,919 | 3,684 | 0 | 0 | 0 |
| Mathematics | 7,123 | 1,834 | 5,095 | 0 | 0 | 194 |
| **Total** | **55,080** | **25,275** | **29,611** | **0** | **0** | **194** |

## 3. Difficulty Distribution (Before vs. After Independent Evaluation)

| Difficulty Tag | Score | Before (Stored) | After (Evaluated) |
|---|---:|---:|---:|
| Extremely Difficult | 5 | 0 | 631 |
| Very Difficult | 4 | 0 | 3,491 |
| Difficult | 3 | 18,951 | 10,302 |
| Moderate | 2 | 27,593 | 37,916 |
| Easy | 1 | 8,536 | 2,546 |
| Missing/Invalid / Manual Review | — | 0 | 194 |

## 4. Stage 9 Database Write Status & Runtime Mitigation
- **Backup Created:** `reports/difficulty-tag-audit/pre_difficulty_audit_backup_20261217.json` (`55,080` records).
- **Correction Manifest Created:** `reports/difficulty-tag-audit/correction-manifest.json` (`29,611` records).
- **MongoDB Apply Attempt (`scripts/difficulty_tag_apply.mjs`):** Stopped cleanly with `BLOCKED_BY_ATLAS_QUOTA` (`513 MB / 512 MB` used on Atlas M0; `AtlasError code 8000`). **Zero** records were modified, deleted, or corrupted.
- **Runtime Mitigation:** Synced the independent 5-level evaluator into `src/lib/pollOrdering.mjs`, so Poll Practice (`pollCore.mjs` and `/api/poll/questions`) already orders polls and questions using the audited 5-level difficulty evaluation at runtime. Once Atlas storage is freed/upgraded, run `node scripts/difficulty_tag_apply.mjs` to persist all `29,611` tag updates in `questionBank`.
