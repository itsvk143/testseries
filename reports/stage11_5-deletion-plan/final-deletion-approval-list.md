# Stage 11.5 — Final Deletion Approval List & Storage Reconciliation

**Date:** 18 December 2026  
**Database Mode:** **STRICT READ-ONLY** (Zero collections dropped, zero documents deleted)  
**Approval Gate:** **EXPLICIT HUMAN APPROVAL REQUIRED BEFORE ANY ARCHIVAL OR DROP**

---

## 1. Storage Discrepancy Reconciled (`513.05 MB` vs `255.84 MB`)
| Metric Layer | Formula | Measured Total | Explanation |
|---|---|---:|---|
| **Atlas M0 Quota Metric** | `Logical dataSize + indexSize` | **513.05 MB** | Atlas M0 enforces its 512 MB limit on uncompressed BSON logical data (`474.98 MB`) + indexes (`38.07 MB`). |
| **WiredTiger Physical Footprint** | `Physical storageSize + indexSize` | **255.84 MB** | WiredTiger compresses data on disk (`217.77 MB`) + indexes (`38.07 MB`). |

---

## 2. Three-List Classification Summary (All 209 Collections)

### List 1: SAFE TO DELETE AFTER ARCHIVAL (`178` collections · `142,233` docs)
- **Recoverable Logical Storage (Atlas Quota):** **`196.37 MB`** (`184.78 MB` data + `11.59 MB` indexes)
- **Recoverable Physical Storage:** **`126.11 MB`**
- **Contents:** `178` historical `backup_*` collections with **0 references in `src/`**.
- **Prerequisite Before Drop:** Export every single one of these `178` collections to `.json.gz` / `mongodump --gzip`, verify document counts & SHA-256 checksums, and pass isolated restore verification (currently only `1` representative archive has been exported & verified).

### List 2: SAFE TO DELETE WITHOUT ARCHIVAL (`1` collection · `20` docs)
- **Collection:** `pollMetadataCache`
- **Recoverable Logical Storage (Atlas Quota):** **`1.26 MB`** (`1.22 MB` data + `0.04 MB` indexes)
- **Recoverable Physical Storage:** **`0.32 MB`**
- **Reason:** Rebuildable metadata cache automatically regenerated from `questionBank` on demand.

### List 3: MUST NOT DELETE (`30` collections · `138,756` docs)
- **Retained Logical Storage (Atlas Quota):** **`315.43 MB`** (`288.98 MB` data + `26.45 MB` indexes)
- **Retained Physical Storage:** **`129.41 MB`**
- **Contents:**
  - All active production collections (`questionBank`, `testPapers`, `users`, `accounts`, `sessions`, `payments`, `teacherCoupons`, `testResults`, `testSessions`, `testViolations`, `pollCompletions`, `pollSubmissions`, `questionReports`, `auditLogs`, `securityEvents`, `webhookEvents`, `emailNotifications`, `contactMessages`, `counters`, etc.)
  - `2` recent recovery anchor backups (`backup_all_exact_dups_cleanup_20261217`, `backup_biology_migration_20261216_questionBank`) retained in-cluster until full off-cluster archival is complete.
  - Non-core/custom collections flagged `MANUAL_REVIEW_REQUIRED` (`auditSnapshots`, etc.).

---

## 3. Projected Atlas M0 Capacity After Approved Archival & Drop
- **Current Atlas Quota Usage:** `513.05 MB / 512 MB` (**Over Quota**)
- **Projected Logical Usage After List 1 + List 2:** **`315.42 MB / 512 MB`**
- **Projected Free Logical Capacity on Atlas M0:** **`196.58 MB`** (`38.4%` free headroom — sufficient for Stage 13's `25,434` difficulty-tag updates).
