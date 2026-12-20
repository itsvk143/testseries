import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { MongoClient, ObjectId } from 'mongodb';

const REPO_ROOT = '/Users/laxmikumari/Desktop/web/testseries';
const MANIFEST_PATH = path.join(REPO_ROOT, 'reports/stage11_7-batch1-preflight/batch1_candidate_manifest.json');
const OUT_DIR = path.join(REPO_ROOT, 'reports/stage11_9-batch1-deletion');

const PRIMARY_BACKUP = '/Users/laxmikumari/mongodb-local-backups/2026-12-18_07-49-18';
const DOWNLOADS_BACKUP = '/Users/laxmikumari/Downloads/PollTest-MongoDB-Backup/2026-12-18_07-49-18';

const MONGOD_BIN = '/tmp/mongodb-restore-drill/bin/mongod';
const MONGORESTORE_BIN = '/tmp/mongodb-restore-drill/bin/mongorestore';
const DRILL_DBPATH = '/tmp/mongodb-restore-drill/dbpath';
const DRILL_PORT = 27099;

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

function sha256File(filePath) {
    const hash = crypto.createHash('sha256');
    hash.update(fs.readFileSync(filePath));
    return hash.digest('hex');
}

function walkFiles(dir, baseDir = dir) {
    const results = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            results.push(...walkFiles(full, baseDir));
        } else if (entry.isFile()) {
            const st = fs.statSync(full);
            results.push({
                rel: path.relative(baseDir, full),
                size: st.size,
            });
        }
    }
    return results.sort((a, b) => a.rel.localeCompare(b.rel));
}

function verifyBackupLocation(rootDir) {
    const sumsPath = path.join(rootDir, 'checksums/SHA256SUMS.txt');
    const lines = fs.readFileSync(sumsPath, 'utf8').trim().split('\n').filter(Boolean);
    let verified = 0;
    const failures = [];
    for (const line of lines) {
        const match = line.match(/^([a-f0-9]{64})\s+(.+)$/);
        if (!match) {
            failures.push({ line, reason: 'INVALID_FORMAT' });
            continue;
        }
        const [, expectedHash, relPath] = match;
        const fullPath = path.join(rootDir, relPath);
        if (!fs.existsSync(fullPath)) {
            failures.push({ relPath, reason: 'MISSING_FILE' });
            continue;
        }
        const actualHash = sha256File(fullPath);
        if (actualHash !== expectedHash) {
            failures.push({ relPath, reason: 'HASH_MISMATCH', expectedHash, actualHash });
            continue;
        }
        verified++;
    }
    const files = walkFiles(rootDir);
    const totalBytes = files.reduce((acc, f) => acc + f.size, 0);
    return {
        rootDir,
        exists: fs.existsSync(rootDir),
        totalFiles: files.length,
        totalBytes,
        totalMB: Number((totalBytes / MB).toFixed(3)),
        checksumEntries: lines.length,
        checksumVerified: verified,
        checksumFailures: failures,
        files,
    };
}

function scanCodebaseDependencies(candidateNames) {
    const refs = Object.fromEntries(candidateNames.map((c) => [c, []]));
    const ignoreDirs = new Set(['node_modules', '.git', '.next', 'dist', 'build', 'mongodb-backup', 'reports']);
    const allowedExts = new Set(['.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.json', '.yml', '.yaml', '.md', '.sh']);

    function walk(dir) {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            if (ignoreDirs.has(entry.name)) continue;
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                walk(full);
            } else if (entry.isFile()) {
                const ext = path.extname(entry.name);
                if (!allowedExts.has(ext) && !entry.name.startsWith('.env')) continue;
                const rel = path.relative(REPO_ROOT, full);
                if (rel.startsWith('scripts/stage11_')) continue;
                const content = fs.readFileSync(full, 'utf8');
                for (const c of candidateNames) {
                    if (content.includes(c)) {
                        refs[c].push({ file: rel });
                    }
                }
            }
        }
    }
    walk(REPO_ROOT);
    return refs;
}

async function runIsolatedRestoreDrill(docCountsReport, indexInventoryReport) {
    if (!fs.existsSync(MONGOD_BIN) || !fs.existsSync(MONGORESTORE_BIN)) {
        return {
            status: 'MONGORESTORE_TEST_NOT_EXECUTED',
            reason: 'Missing mongod or mongorestore binary',
        };
    }

    fs.rmSync(DRILL_DBPATH, { recursive: true, force: true });
    fs.mkdirSync(DRILL_DBPATH, { recursive: true });

    const mongodLog = path.join(OUT_DIR, 'mongod_drill.log');
    const logFd = fs.openSync(mongodLog, 'w');
    const mongodProc = spawn(
        MONGOD_BIN,
        ['--dbpath', DRILL_DBPATH, '--port', String(DRILL_PORT), '--bind_ip', '127.0.0.1'],
        { stdio: ['ignore', logFd, logFd] }
    );

    const localUri = `mongodb://127.0.0.1:${DRILL_PORT}`;
    let client;
    try {
        // Wait for mongod to accept connections
        let connected = false;
        for (let i = 0; i < 30; i++) {
            try {
                client = new MongoClient(localUri, { serverSelectionTimeoutMS: 1000 });
                await client.connect();
                await client.db('admin').command({ ping: 1 });
                connected = true;
                break;
            } catch {
                if (client) await client.close().catch(() => {});
                await new Promise((r) => setTimeout(r, 500));
            }
        }
        if (!connected) {
            throw new Error('Timed out waiting for isolated mongod on port ' + DRILL_PORT);
        }

        const dumpDir = path.join(DOWNLOADS_BACKUP, 'database-dump');
        const restoreOutput = execFileSync(
            MONGORESTORE_BIN,
            ['--uri', localUri, '--gzip', '--dir', dumpDir],
            { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }
        );

        const indexMap = new Map(
            indexInventoryReport.map((r) => [`${r.database}.${r.collection}`, r.indexCount])
        );

        const countMismatches = [];
        const indexMismatches = [];
        let verifiedCollections = 0;
        let totalRestoredDocs = 0;

        for (const exp of docCountsReport) {
            const targetDb = client.db(exp.database);
            const col = targetDb.collection(exp.collection);
            const actualCount = await col.countDocuments();
            const indexes = await col.indexes();
            totalRestoredDocs += actualCount;

            if (actualCount !== exp.backupCount) {
                countMismatches.push({ database: exp.database, collection: exp.collection, expected: exp.backupCount, actual: actualCount });
            }
            const expIdxCount = indexMap.get(`${exp.database}.${exp.collection}`);
            if (expIdxCount !== undefined && indexes.length !== expIdxCount) {
                indexMismatches.push({ database: exp.database, collection: exp.collection, expected: expIdxCount, actual: indexes.length });
            }
            verifiedCollections++;
        }

        const restoredDb = client.db('testseries');

        // Representative record & BSON type checks
        const sampleChecks = {};
        for (const colName of ['questionBank', 'testPapers', 'users', 'payments', 'pollSubmissions', 'backup_anatomy_test3_20261213']) {
            const doc = await restoredDb.collection(colName).findOne({});
            if (!doc) {
                sampleChecks[colName] = { found: false };
            } else {
                const dateFields = Object.entries(doc)
                    .filter(([, v]) => v instanceof Date)
                    .map(([k]) => k);
                sampleChecks[colName] = {
                    found: true,
                    idIsObjectId: doc._id instanceof ObjectId || typeof doc._id === 'string',
                    idType: doc._id?.constructor?.name || typeof doc._id,
                    dateFieldsPreserved: dateFields,
                    fieldCount: Object.keys(doc).length,
                };
            }
        }

        return {
            status: countMismatches.length === 0 && indexMismatches.length === 0 ? 'PASS' : 'FAIL',
            sourceDump: dumpDir,
            expectedCollections: docCountsReport.length,
            verifiedCollections,
            totalRestoredDocs,
            countMismatches,
            indexMismatches,
            sampleChecks,
            restoreSummaryLines: restoreOutput.split('\n').slice(-10),
        };
    } finally {
        if (client) await client.close().catch(() => {});
        mongodProc.kill('SIGTERM');
        await new Promise((r) => setTimeout(r, 1000));
        fs.closeSync(logFd);
        fs.rmSync(DRILL_DBPATH, { recursive: true, force: true });
    }
}

async function main() {
    fs.mkdirSync(OUT_DIR, { recursive: true });

    console.log('=== PHASE 1: REVALIDATE BACKUP & RECOVERY ===');
    const primaryCheck = verifyBackupLocation(PRIMARY_BACKUP);
    const downloadsCheck = verifyBackupLocation(DOWNLOADS_BACKUP);

    const primaryMap = new Map(primaryCheck.files.map((f) => [f.rel, f.size]));
    const downloadsMap = new Map(downloadsCheck.files.map((f) => [f.rel, f.size]));
    const fileDiffs = [];
    for (const [rel, size] of primaryMap.entries()) {
        if (!downloadsMap.has(rel)) fileDiffs.push({ rel, issue: 'MISSING_IN_DOWNLOADS' });
        else if (downloadsMap.get(rel) !== size) fileDiffs.push({ rel, issue: 'SIZE_MISMATCH', primary: size, downloads: downloadsMap.get(rel) });
    }
    for (const rel of downloadsMap.keys()) {
        if (!primaryMap.has(rel)) fileDiffs.push({ rel, issue: 'EXTRA_IN_DOWNLOADS' });
    }

    const docCountsReport = JSON.parse(fs.readFileSync(path.join(DOWNLOADS_BACKUP, 'reports/collection-document-counts.json'), 'utf8'));
    const indexInventoryReport = JSON.parse(fs.readFileSync(path.join(DOWNLOADS_BACKUP, 'reports/index-inventory.json'), 'utf8'));
    const restoreDrill = await runIsolatedRestoreDrill(docCountsReport, indexInventoryReport);

    const phase1Report = {
        timestamp: new Date().toISOString(),
        primaryBackup: { ...primaryCheck, files: undefined },
        downloadsBackup: { ...downloadsCheck, files: undefined },
        crossCopyComparison: {
            primaryFileCount: primaryCheck.totalFiles,
            downloadsFileCount: downloadsCheck.totalFiles,
            primaryTotalMB: primaryCheck.totalMB,
            downloadsTotalMB: downloadsCheck.totalMB,
            fileDiffCount: fileDiffs.length,
            fileDiffs,
            identical: fileDiffs.length === 0 && primaryCheck.checksumFailures.length === 0 && downloadsCheck.checksumFailures.length === 0,
        },
        isolatedRestoreDrill: restoreDrill,
    };
    fs.writeFileSync(path.join(OUT_DIR, 'phase1_backup_revalidation.json'), JSON.stringify(phase1Report, null, 2));
    console.log('Phase 1 restore drill status:', restoreDrill.status, 'totalRestoredDocs:', restoreDrill.totalRestoredDocs);

    console.log('=== PHASE 2: REVALIDATE EXACT 84 COLLECTIONS ===');
    const candidateManifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
    const candidateNames = candidateManifest.map((c) => c.collection);
    const uniqueNames = [...new Set(candidateNames)];
    if (uniqueNames.length !== 84 || candidateNames.length !== 84) {
        throw new Error(`Expected exactly 84 unique collections, got ${uniqueNames.length}`);
    }

    const protectedOverlap = uniqueNames.filter((n) => PROTECTED_SET.has(n));
    const codebaseRefs = scanCodebaseDependencies(uniqueNames);
    const activeCodebaseDeps = Object.entries(codebaseRefs)
        .filter(([, list]) => list.length > 0)
        .map(([collection, list]) => ({ collection, references: list }));

    const prodClient = new MongoClient(process.env.MONGODB_URI);
    await prodClient.connect();
    const prodDb = prodClient.db('testseries');
    const prodDbStats = await prodDb.stats();
    const prodCols = await prodDb.listCollections({}, { nameOnly: true }).toArray();
    const prodColSet = new Set(prodCols.map((c) => c.name));

    const testseriesBackupCols = new Map(
        docCountsReport
            .filter((c) => c.database === 'testseries')
            .map((c) => [c.collection, { collection: c.collection, documents: c.backupCount }])
    );

    const validatedCandidates = [];
    const missingInProd = [];
    const docMismatches = [];

    let totalDocs = 0;
    let totalDataBytes = 0;
    let totalStorageBytes = 0;
    let totalIndexBytes = 0;

    for (const entry of candidateManifest) {
        const name = entry.collection;
        if (!prodColSet.has(name)) {
            missingInProd.push(name);
            continue;
        }
        const st = await prodDb.command({ collStats: name });
        const bkp = testseriesBackupCols.get(name);
        const liveCount = st.count || 0;
        const backupCount = bkp?.documents ?? null;
        if (liveCount !== backupCount || liveCount !== entry.documents) {
            docMismatches.push({ collection: name, liveCount, backupCount, manifestCount: entry.documents });
        }

        const dataBytes = st.size || 0;
        const storageBytes = st.storageSize || 0;
        const indexBytes = st.totalIndexSize || 0;

        totalDocs += liveCount;
        totalDataBytes += dataBytes;
        totalStorageBytes += storageBytes;
        totalIndexBytes += indexBytes;

        validatedCandidates.push({
            database: 'testseries',
            collection: name,
            liveDocuments: liveCount,
            backupDocuments: backupCount,
            manifestDocuments: entry.documents,
            documentCountMatch: liveCount === backupCount && liveCount === entry.documents,
            dataSizeMB: Number((dataBytes / MB).toFixed(4)),
            storageSizeMB: Number((storageBytes / MB).toFixed(4)),
            indexSizeMB: Number((indexBytes / MB).toFixed(4)),
            totalSizeMB: Number(((storageBytes + indexBytes) / MB).toFixed(4)),
            indexCount: st.nindexes || 0,
            bsonDumpFile: `database-dump/testseries/${name}.bson.gz`,
            codebaseReferences: codebaseRefs[name].length,
            isProtected: PROTECTED_SET.has(name),
        });
    }

    await prodClient.close();

    const currentLogicalMB = Number((((prodDbStats.dataSize || 0) + (prodDbStats.indexSize || 0)) / MB).toFixed(3));
    const currentStorageMB = Number((((prodDbStats.storageSize || 0) + (prodDbStats.indexSize || 0)) / MB).toFixed(3));
    const estimatedLogicalRecoveryMB = Number(((totalDataBytes + totalIndexBytes) / MB).toFixed(3));
    const estimatedStorageRecoveryMB = Number(((totalStorageBytes + totalIndexBytes) / MB).toFixed(3));

    const phase2Report = {
        timestamp: new Date().toISOString(),
        targetDatabase: 'testseries',
        candidateCount: uniqueNames.length,
        protectedOverlap,
        missingInProd,
        docMismatches,
        activeCodebaseDeps,
        currentProductionStats: {
            collections: prodCols.length,
            logicalDataMB: Number(((prodDbStats.dataSize || 0) / MB).toFixed(3)),
            indexMB: Number(((prodDbStats.indexSize || 0) / MB).toFixed(3)),
            totalLogicalMB: currentLogicalMB,
            storageSizeMB: Number(((prodDbStats.storageSize || 0) / MB).toFixed(3)),
            totalStoragePlusIndexMB: currentStorageMB,
        },
        batch1Totals: {
            collections: validatedCandidates.length,
            totalDocuments: totalDocs,
            logicalDataMB: Number((totalDataBytes / MB).toFixed(3)),
            storageMB: Number((totalStorageBytes / MB).toFixed(3)),
            indexMB: Number((totalIndexBytes / MB).toFixed(3)),
            estimatedLogicalRecoveryMB,
            estimatedStorageRecoveryMB,
            projectedLogicalAfterDeletionMB: Number((currentLogicalMB - estimatedLogicalRecoveryMB).toFixed(3)),
        },
    };
    fs.writeFileSync(path.join(OUT_DIR, 'phase2_collection_revalidation.json'), JSON.stringify(phase2Report, null, 2));

    console.log('=== PHASE 3: FINAL DELETION MANIFEST ===');
    const deletionManifest = {
        stage: '11.9',
        status: 'AWAITING_EXPLICIT_HUMAN_APPROVAL',
        targetDatabase: 'testseries',
        generatedAt: new Date().toISOString(),
        totalCollections: validatedCandidates.length,
        totalDocuments: totalDocs,
        estimatedLogicalRecoveryMB,
        estimatedStorageRecoveryMB,
        collections: validatedCandidates,
    };
    const manifestJson = JSON.stringify(deletionManifest, null, 2);
    const manifestSha256 = crypto.createHash('sha256').update(manifestJson).digest('hex');
    fs.writeFileSync(path.join(OUT_DIR, 'final_deletion_manifest.json'), manifestJson);
    fs.writeFileSync(path.join(OUT_DIR, 'final_deletion_manifest.sha256'), `${manifestSha256}  final_deletion_manifest.json\n`);

    const allGatesPass =
        phase1Report.crossCopyComparison.identical &&
        restoreDrill.status === 'PASS' &&
        protectedOverlap.length === 0 &&
        missingInProd.length === 0 &&
        docMismatches.length === 0 &&
        activeCodebaseDeps.length === 0;

    const md = `# Stage 11.9 Phase 1–3 Pre-Deletion Verification Report

**Generated:** ${new Date().toISOString()}
**Overall Gate Status:** ${allGatesPass ? 'READY FOR PHASE 4 HUMAN APPROVAL' : 'BLOCKED — RECOVERY OR SAFETY PREREQUISITES FAILED'}
**Production Changes Made:** NONE (Strictly Read-Only)

## Phase 1 — Backup & Recovery Revalidation
- **Primary Backup:** \`${PRIMARY_BACKUP}\` (${primaryCheck.totalFiles} files, ${primaryCheck.totalMB} MB, ${primaryCheck.checksumVerified}/${primaryCheck.checksumEntries} SHA-256 OK)
- **Downloads Copy:** \`${DOWNLOADS_BACKUP}\` (${downloadsCheck.totalFiles} files, ${downloadsCheck.totalMB} MB, ${downloadsCheck.checksumVerified}/${downloadsCheck.checksumEntries} SHA-256 OK)
- **Cross-Copy Comparison:** ${phase1Report.crossCopyComparison.identical ? 'IDENTICAL (0 diffs)' : `MISMATCH (${fileDiffs.length} diffs)`}
- **Isolated MongoDB Restore Drill (\`mongod\` 8.0.4 + \`mongorestore\` 100.10.0 on port ${DRILL_PORT}):** **${restoreDrill.status}**
  - Restored Collections Verified: ${restoreDrill.verifiedCollections}/${restoreDrill.expectedCollections}
  - Total Restored Documents: ${restoreDrill.totalRestoredDocs}
  - Count Mismatches: ${restoreDrill.countMismatches?.length ?? 'N/A'}
  - Index Mismatches: ${restoreDrill.indexMismatches?.length ?? 'N/A'}

## Phase 2 — Exact 84 Collections Revalidation
- **Target Database:** \`testseries\` (${prodCols.length} total collections currently)
- **Exact Candidate Count:** ${validatedCandidates.length} / 84
- **Protected Collection Overlap:** ${protectedOverlap.length}
- **Missing in Production:** ${missingInProd.length}
- **Live vs Backup Document Mismatches:** ${docMismatches.length}
- **Active Codebase/Script References:** ${activeCodebaseDeps.length}
- **Current Atlas Logical Footprint (Data + Indexes):** ${currentLogicalMB} MB
- **Batch 1 Documents:** ${totalDocs}
- **Estimated Logical Recovery (Data + Indexes):** ${estimatedLogicalRecoveryMB} MB
- **Projected Logical Footprint After Batch 1:** ${phase2Report.batch1Totals.projectedLogicalAfterDeletionMB} MB

## Phase 3 — Final Deletion Manifest
- **Manifest File:** \`reports/stage11_9-batch1-deletion/final_deletion_manifest.json\`
- **Manifest SHA-256:** \`${manifestSha256}\`
`;
    fs.writeFileSync(path.join(OUT_DIR, 'phase1_to_3_report.md'), md);

    console.log('=== SUMMARY ===');
    console.log('All Gates Pass:', allGatesPass);
    console.log('Manifest SHA-256:', manifestSha256);
    if (!allGatesPass) {
        process.exitCode = 1;
    }
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
