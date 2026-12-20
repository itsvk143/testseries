import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { MongoClient } from 'mongodb';

const REPO_ROOT = '/Users/laxmikumari/Desktop/web/testseries';
const OUT_DIR = path.join(REPO_ROOT, 'reports/stage11_9-batch1-deletion');
const MANIFEST_PATH = path.join(OUT_DIR, 'final_deletion_manifest.json');
const SHA_PATH = path.join(OUT_DIR, 'final_deletion_manifest.sha256');
const MB = 1024 * 1024;

const PROTECTED_SET = new Set([
    'questionBank', 'testPapers', 'users', 'accounts', 'sessions',
    'payments', 'teacherCoupons', 'testResults', 'testSessions', 'testViolations',
    'pollCompletions', 'pollSubmissions', 'questionReports', 'auditLogs',
    'securityEvents', 'webhookEvents', 'emailNotifications', 'contactMessages',
    'counters', 'auditSnapshots', 'pollMetadataCache',
    'backup_all_exact_dups_cleanup_20261217',
    'backup_biology_migration_20261216_questionBank',
]);

const VERIFY_PROTECTED_COUNTS = [
    'questionBank',
    'testPapers',
    'users',
    'payments',
    'pollSubmissions',
    'pollCompletions',
    'testResults',
    'testSessions',
    'auditSnapshots',
    'pollMetadataCache',
    'backup_all_exact_dups_cleanup_20261217',
    'backup_biology_migration_20261216_questionBank',
];

async function main() {
    const manifestRaw = fs.readFileSync(MANIFEST_PATH, 'utf8');
    const actualSha = crypto.createHash('sha256').update(manifestRaw).digest('hex');
    const expectedSha = fs.readFileSync(SHA_PATH, 'utf8').trim().split(/\s+/)[0];

    if (actualSha !== expectedSha) {
        throw new Error(`Manifest SHA-256 mismatch! expected=${expectedSha} actual=${actualSha}`);
    }

    const manifest = JSON.parse(manifestRaw);
    if (manifest.targetDatabase !== 'testseries') {
        throw new Error(`Unexpected targetDatabase: ${manifest.targetDatabase}`);
    }
    if (!Array.isArray(manifest.collections) || manifest.collections.length !== 84) {
        throw new Error(`Expected 84 collections, got ${manifest.collections?.length}`);
    }

    const names = manifest.collections.map((c) => c.collection);
    if (new Set(names).size !== 84) {
        throw new Error('Duplicate collection names in manifest');
    }

    const overlap = names.filter((n) => PROTECTED_SET.has(n));
    if (overlap.length > 0) {
        throw new Error(`Protected collection overlap detected: ${overlap.join(', ')}`);
    }

    const client = new MongoClient(process.env.MONGODB_URI);
    await client.connect();
    const db = client.db('testseries');

    const preStats = await db.stats();
    const preCols = await db.listCollections({}, { nameOnly: true }).toArray();
    const preProtectedCounts = {};
    for (const p of VERIFY_PROTECTED_COUNTS) {
        preProtectedCounts[p] = await db.collection(p).countDocuments();
    }

    const dropResults = [];
    for (const item of manifest.collections) {
        const colName = item.collection;
        if (PROTECTED_SET.has(colName) || item.database !== 'testseries') {
            throw new Error(`Safety abort on ${colName}`);
        }
        try {
            const dropped = await db.dropCollection(colName);
            dropResults.push({
                collection: colName,
                dropped: Boolean(dropped),
                expectedDocs: item.liveDocuments,
                timestamp: new Date().toISOString(),
            });
        } catch (err) {
            dropResults.push({
                collection: colName,
                dropped: false,
                error: err.message,
                expectedDocs: item.liveDocuments,
                timestamp: new Date().toISOString(),
            });
        }
    }

    const postStats = await db.stats();
    const postCols = await db.listCollections({}, { nameOnly: true }).toArray();
    const postColSet = new Set(postCols.map((c) => c.name));

    const remainingCandidates = names.filter((n) => postColSet.has(n));
    const postProtectedCounts = {};
    const protectedMismatches = [];
    for (const p of VERIFY_PROTECTED_COUNTS) {
        const cnt = await db.collection(p).countDocuments();
        postProtectedCounts[p] = cnt;
        if (cnt !== preProtectedCounts[p]) {
            protectedMismatches.push({ collection: p, before: preProtectedCounts[p], after: cnt });
        }
    }

    await client.close();

    const droppedCount = dropResults.filter((r) => r.dropped).length;
    const failedCount = dropResults.filter((r) => !r.dropped).length;

    const preLogicalMB = Number((((preStats.dataSize || 0) + (preStats.indexSize || 0)) / MB).toFixed(3));
    const postLogicalMB = Number((((postStats.dataSize || 0) + (postStats.indexSize || 0)) / MB).toFixed(3));
    const preStorageMB = Number((((preStats.storageSize || 0) + (preStats.indexSize || 0)) / MB).toFixed(3));
    const postStorageMB = Number((((postStats.storageSize || 0) + (postStats.indexSize || 0)) / MB).toFixed(3));

    const executionReport = {
        stage: '11.9',
        phase: '5_EXECUTION_COMPLETE',
        executedAt: new Date().toISOString(),
        manifestSha256: actualSha,
        targetDatabase: 'testseries',
        requestedDrops: 84,
        droppedCount,
        failedCount,
        remainingCandidates,
        protectedMismatches,
        preStats: {
            collections: preCols.length,
            logicalDataMB: Number(((preStats.dataSize || 0) / MB).toFixed(3)),
            indexMB: Number(((preStats.indexSize || 0) / MB).toFixed(3)),
            totalLogicalMB: preLogicalMB,
            storagePlusIndexMB: preStorageMB,
        },
        postStats: {
            collections: postCols.length,
            logicalDataMB: Number(((postStats.dataSize || 0) / MB).toFixed(3)),
            indexMB: Number(((postStats.indexSize || 0) / MB).toFixed(3)),
            totalLogicalMB: postLogicalMB,
            storagePlusIndexMB: postStorageMB,
        },
        recovered: {
            collectionsDropped: preCols.length - postCols.length,
            logicalMBRecovered: Number((preLogicalMB - postLogicalMB).toFixed(3)),
            storagePlusIndexMBRecovered: Number((preStorageMB - postStorageMB).toFixed(3)),
        },
        protectedCollectionCounts: Object.fromEntries(
            VERIFY_PROTECTED_COUNTS.map((p) => [p, { before: preProtectedCounts[p], after: postProtectedCounts[p] }])
        ),
        dropResults,
    };

    fs.writeFileSync(path.join(OUT_DIR, 'phase5_deletion_execution.json'), JSON.stringify(executionReport, null, 2));

    const md = `# Stage 11.9 Phase 5 — Batch 1 Deletion Execution Report

**Executed At:** ${executionReport.executedAt}
**Manifest SHA-256 Verified:** \`${actualSha}\`
**Target Database:** \`testseries\`

## Deletion Summary
- **Requested Collections:** 84
- **Successfully Dropped:** ${droppedCount}
- **Failed:** ${failedCount}
- **Remaining Candidate Collections in DB:** ${remainingCandidates.length}
- **Protected Collection Count Mismatches:** ${protectedMismatches.length}

## Atlas Storage & Collection Impact
| Metric | Before | After | Change |
| --- | ---: | ---: | ---: |
| Total Collections | ${preCols.length} | ${postCols.length} | -${preCols.length - postCols.length} |
| Logical Data (MB) | ${executionReport.preStats.logicalDataMB} | ${executionReport.postStats.logicalDataMB} | -${Number((executionReport.preStats.logicalDataMB - executionReport.postStats.logicalDataMB).toFixed(3))} |
| Indexes (MB) | ${executionReport.preStats.indexMB} | ${executionReport.postStats.indexMB} | -${Number((executionReport.preStats.indexMB - executionReport.postStats.indexMB).toFixed(3))} |
| **Total Logical (Data + Indexes, MB)** | **${preLogicalMB}** | **${postLogicalMB}** | **-${executionReport.recovered.logicalMBRecovered}** |
| Compressed Storage + Indexes (MB) | ${preStorageMB} | ${postStorageMB} | -${executionReport.recovered.storagePlusIndexMBRecovered} |

## Protected Collections Integrity Check
| Collection | Before | After | Status |
| --- | ---: | ---: | --- |
${VERIFY_PROTECTED_COUNTS.map((p) => `| \`${p}\` | ${preProtectedCounts[p]} | ${postProtectedCounts[p]} | ${preProtectedCounts[p] === postProtectedCounts[p] ? 'INTACT' : 'MISMATCH'} |`).join('\n')}
`;
    fs.writeFileSync(path.join(OUT_DIR, 'phase5_deletion_report.md'), md);

    console.log('Dropped:', droppedCount, 'Failed:', failedCount);
    console.log('Collections:', preCols.length, '->', postCols.length);
    console.log('Logical MB:', preLogicalMB, '->', postLogicalMB, '(recovered:', executionReport.recovered.logicalMBRecovered, 'MB)');
    console.log('Protected mismatches:', protectedMismatches.length);
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
