import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { MongoClient, ObjectId } from 'mongodb';

const DEFAULT_MANIFEST = path.join(
    process.cwd(),
    'reports/difficulty-tag-final/stage19/final-academic-eligibility-manifest.json'
);
const DEFAULT_REPORT_OUT = path.join(
    process.cwd(),
    'reports/difficulty-tag-final/stage19/migration-dry-run-final.json'
);
const APPLY_LOG_DIR = path.join(
    process.cwd(),
    'reports/difficulty-tag-final/stage19/audit-logs'
);

const DRY_RUN = !process.argv.includes('--apply-approved');

const manifestArg = process.argv.find((a) => a.startsWith('--manifest='));
const MANIFEST_PATH = manifestArg ? path.resolve(manifestArg.slice('--manifest='.length)) : DEFAULT_MANIFEST;

const reportArg = process.argv.find((a) => a.startsWith('--report='));
const REPORT_OUT = reportArg ? path.resolve(reportArg.slice('--report='.length)) : DEFAULT_REPORT_OUT;

const shaArg = process.argv.find((a) => a.startsWith('--expected-sha256='));
const EXPECTED_SHA256 = shaArg ? shaArg.slice('--expected-sha256='.length).trim().toLowerCase() : null;

const batchArg = process.argv.find((a) => a.startsWith('--batch-size='));
const BATCH_SIZE = batchArg ? Math.max(50, Math.min(500, Number(batchArg.split('=')[1]) || 250)) : 250;

// MIG-GAP-1: Official 5-level canonical labels + legacy synonyms (comparison only)
const CANONICAL_SCORE_TO_LABEL = {
    1: 'Easy',
    2: 'Moderate',
    3: 'Difficult',
    4: 'Very Difficult',
    5: 'Extremely Difficult',
};

const LEGACY_LABEL_TO_SCORE = {
    easy: 1,
    moderate: 2,
    medium: 2,
    difficult: 3,
    hard: 3,
    'very difficult': 4,
    'very hard': 4,
    'extremely difficult': 5,
    'extremely hard': 5,
};

function normalizeLabelToScore(label) {
    if (label === null || label === undefined) return null;
    return LEGACY_LABEL_TO_SCORE[String(label).trim().toLowerCase()] ?? null;
}

function isCanonicalLabel(label) {
    return typeof label === 'string' && Object.values(CANONICAL_SCORE_TO_LABEL).includes(label);
}

function toQueryIds(id) {
    const out = [id];
    if (typeof id === 'string' && ObjectId.isValid(id) && id.length === 24) {
        out.push(new ObjectId(id));
    }
    return out;
}

// Validate the entire manifest before connecting or starting any write
function validateManifest(manifest) {
    if (!Array.isArray(manifest) || manifest.length === 0) {
        throw new Error('Manifest must be a non-empty JSON array.');
    }
    const seen = new Set();
    for (let idx = 0; idx < manifest.length; idx++) {
        const item = manifest[idx];
        if (!item || typeof item.questionId !== 'string' || !item.questionId.trim()) {
            throw new Error(`Invalid questionId at manifest index ${idx}`);
        }
        if (seen.has(item.questionId)) {
            throw new Error(`Duplicate questionId in manifest: ${item.questionId}`);
        }
        seen.add(item.questionId);

        const prevScore = item.previousDifficulty?.score;
        const targetScore = item.finalValidatedDifficulty?.score;
        const targetLabel = item.finalValidatedDifficulty?.label;
        if (![1, 2, 3, 4, 5].includes(prevScore)) {
            throw new Error(`Invalid previousDifficulty.score at index ${idx} (${item.questionId}): ${prevScore}`);
        }
        if (![1, 2, 3, 4, 5].includes(targetScore) || CANONICAL_SCORE_TO_LABEL[targetScore] !== targetLabel) {
            throw new Error(`Invalid finalValidatedDifficulty at index ${idx} (${item.questionId}): ${JSON.stringify(item.finalValidatedDifficulty)}`);
        }
        if (!item.subject || !item.chapter) {
            throw new Error(`Missing subject/chapter at index ${idx} (${item.questionId})`);
        }
    }
}

// MIG-GAP-2: Build exact conditional filter checking _id, difficulty, AND difficultyScore
function buildConditionalFilter(live) {
    const filter = { _id: live._id };
    if (Object.prototype.hasOwnProperty.call(live, 'difficulty')) {
        filter.difficulty = live.difficulty;
    } else {
        filter.difficulty = { $exists: false };
    }
    if (Object.prototype.hasOwnProperty.call(live, 'difficultyScore')) {
        filter.difficultyScore = live.difficultyScore;
    } else {
        filter.difficultyScore = { $exists: false };
    }
    return filter;
}

async function main() {
    // MIG-GAP-4: Require explicit manifest path and pinned SHA-256 in apply mode
    if (!DRY_RUN) {
        if (!manifestArg) {
            throw new Error('APPLY mode requires an explicit --manifest=<path> argument.');
        }
        if (!EXPECTED_SHA256 || !/^[a-f0-9]{64}$/.test(EXPECTED_SHA256)) {
            throw new Error('APPLY mode requires --expected-sha256=<64-hex-chars>.');
        }
    }

    if (!fs.existsSync(MANIFEST_PATH)) {
        throw new Error(`Manifest file not found: ${MANIFEST_PATH}`);
    }

    const raw = fs.readFileSync(MANIFEST_PATH, 'utf8');
    const manifestSha256 = crypto.createHash('sha256').update(raw).digest('hex');

    if (EXPECTED_SHA256 && manifestSha256 !== EXPECTED_SHA256) {
        throw new Error(`Manifest SHA-256 mismatch! expected=${EXPECTED_SHA256} actual=${manifestSha256}`);
    }

    const manifest = JSON.parse(raw);
    validateManifest(manifest);

    const runStamp = new Date().toISOString().replace(/[:.]/g, '-');
    const modeLabel = DRY_RUN ? 'DRY_RUN' : 'APPLY_APPROVED';

    const client = new MongoClient(process.env.MONGODB_URI);
    await client.connect();
    const db = client.db('testseries');
    const qCol = db.collection('questionBank');

    const stats = {
        mode: modeLabel,
        timestamp: new Date().toISOString(),
        manifestPath: MANIFEST_PATH,
        manifestSha256,
        expectedSha256Verified: Boolean(EXPECTED_SHA256 && manifestSha256 === EXPECTED_SHA256),
        totalManifestRecords: manifest.length,
        batchSize: BATCH_SIZE,
        batchesProcessed: 0,
        eligibleToUpdate: 0,
        legacyLabelRecords: 0,
        nullScoreRecords: 0,
        labelScoreMismatchRecords: 0,
        alreadyAtTargetIdempotent: 0,
        conflictsSkipped: 0,
        missingInDb: 0,
        matched: 0,
        updated: 0,
        failed: 0,
        batchErrors: [],
        conflictSamples: [],
        auditLogPath: null,
    };

    const rollbackRecords = [];

    try {
        for (let i = 0; i < manifest.length; i += BATCH_SIZE) {
            const batch = manifest.slice(i, i + BATCH_SIZE);
            const queryIds = batch.flatMap((b) => toQueryIds(b.questionId));

            const liveDocs = await qCol
                .find(
                    { _id: { $in: queryIds } },
                    { projection: { _id: 1, difficulty: 1, difficultyScore: 1 } }
                )
                .toArray();
            const liveMap = new Map(liveDocs.map((d) => [String(d._id), d]));

            const bulkOps = [];
            const batchOpMeta = [];

            for (const item of batch) {
                const live = liveMap.get(item.questionId);
                if (!live) {
                    stats.missingInDb++;
                    continue;
                }

                const rawLabel = live.difficulty ?? null;
                const rawScore = live.difficultyScore ?? null;
                const normLabelScore = normalizeLabelToScore(rawLabel);
                const prevScore = item.previousDifficulty.score;
                const targetScore = item.finalValidatedDifficulty.score;
                const targetLabel = item.finalValidatedDifficulty.label;

                if (rawLabel !== null && !isCanonicalLabel(rawLabel)) stats.legacyLabelRecords++;
                if (rawScore === null) stats.nullScoreRecords++;
                else if (normLabelScore !== null && normLabelScore !== rawScore) stats.labelScoreMismatchRecords++;

                // Idempotence: already strictly at target label and score
                if (rawLabel === targetLabel && rawScore === targetScore) {
                    stats.alreadyAtTargetIdempotent++;
                    continue;
                }

                // Normalized comparison: verify live semantic label (or score if label missing) matches previousDifficulty
                const effectivePrevScore = normLabelScore ?? rawScore;
                if (effectivePrevScore !== prevScore) {
                    stats.conflictsSkipped++;
                    if (stats.conflictSamples.length < 25) {
                        stats.conflictSamples.push({
                            questionId: item.questionId,
                            expectedPreviousScore: prevScore,
                            actualLiveLabel: rawLabel,
                            actualLiveScore: rawScore,
                            normalizedLiveScore: normLabelScore,
                        });
                    }
                    continue;
                }

                stats.eligibleToUpdate++;
                const beforeState = {
                    difficulty: Object.prototype.hasOwnProperty.call(live, 'difficulty') ? live.difficulty : '__MISSING__',
                    difficultyScore: Object.prototype.hasOwnProperty.call(live, 'difficultyScore') ? live.difficultyScore : '__MISSING__',
                };
                const afterState = {
                    difficulty: targetLabel,
                    difficultyScore: targetScore,
                };

                rollbackRecords.push({
                    batchNumber: stats.batchesProcessed + 1,
                    questionId: item.questionId,
                    idType: live._id instanceof ObjectId ? 'objectId' : typeof live._id,
                    before: beforeState,
                    after: afterState,
                });

                if (!DRY_RUN) {
                    bulkOps.push({
                        updateOne: {
                            filter: buildConditionalFilter(live),
                            update: {
                                $set: {
                                    difficulty: targetLabel,
                                    difficultyScore: targetScore,
                                    difficultyAuditUpdatedAt: new Date(),
                                },
                            },
                        },
                    });
                    batchOpMeta.push(item.questionId);
                }
            }

            if (!DRY_RUN && bulkOps.length > 0) {
                try {
                    const res = await qCol.bulkWrite(bulkOps, { ordered: false });
                    stats.matched += res.matchedCount || 0;
                    stats.updated += res.modifiedCount || 0;
                } catch (batchErr) {
                    // MIG-GAP-5: Capture partial bulkWrite counts, writeErrors, and failed IDs
                    const partialMatched = batchErr?.result?.matchedCount ?? batchErr?.result?.nMatched ?? 0;
                    const partialModified = batchErr?.result?.modifiedCount ?? batchErr?.result?.nModified ?? 0;
                    const writeErrors = Array.isArray(batchErr?.writeErrors)
                        ? batchErr.writeErrors.map((we) => ({
                              index: we.index,
                              questionId: batchOpMeta[we.index] || null,
                              code: we.code,
                              errmsg: we.errmsg,
                          }))
                        : [];
                    stats.matched += partialMatched;
                    stats.updated += partialModified;
                    stats.failed += writeErrors.length > 0 ? writeErrors.length : bulkOps.length - partialModified;
                    stats.batchErrors.push({
                        batchNumber: stats.batchesProcessed + 1,
                        message: batchErr.message,
                        partialMatched,
                        partialModified,
                        writeErrors,
                    });
                    throw batchErr; // Stop safely on unexpected error; never auto-retry
                }
            }

            stats.batchesProcessed++;
        }
    } finally {
        await client.close();
        // MIG-GAP-3: Always write timestamped before/after audit/rollback log for rollback of exact modified fields
        fs.mkdirSync(APPLY_LOG_DIR, { recursive: true });
        const auditLogPath = path.join(APPLY_LOG_DIR, `migration-${modeLabel.toLowerCase()}-${runStamp}.json`);
        fs.writeFileSync(
            auditLogPath,
            JSON.stringify(
                {
                    mode: modeLabel,
                    timestamp: new Date().toISOString(),
                    manifestPath: MANIFEST_PATH,
                    manifestSha256,
                    totalPlannedUpdates: rollbackRecords.length,
                    batchErrors: stats.batchErrors,
                    records: rollbackRecords,
                },
                null,
                2
            )
        );
        stats.auditLogPath = auditLogPath;
    }

    fs.mkdirSync(path.dirname(REPORT_OUT), { recursive: true });
    fs.writeFileSync(REPORT_OUT, JSON.stringify(stats, null, 2));

    console.log(
        JSON.stringify(
            {
                mode: stats.mode,
                totalManifestRecords: stats.totalManifestRecords,
                eligibleToUpdate: stats.eligibleToUpdate,
                legacyLabelRecords: stats.legacyLabelRecords,
                nullScoreRecords: stats.nullScoreRecords,
                labelScoreMismatchRecords: stats.labelScoreMismatchRecords,
                alreadyAtTargetIdempotent: stats.alreadyAtTargetIdempotent,
                conflictsSkipped: stats.conflictsSkipped,
                missingInDb: stats.missingInDb,
                updated: stats.updated,
                auditLogPath: stats.auditLogPath,
            },
            null,
            2
        )
    );
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
