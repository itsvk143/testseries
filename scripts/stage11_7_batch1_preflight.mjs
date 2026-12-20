import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { MongoClient, BSON } from 'mongodb';

const REPO_ROOT = '/Users/laxmikumari/Desktop/web/testseries';
const STAGE11_5_DIR = path.join(REPO_ROOT, 'reports/stage11_5-deletion-plan');
const STAGE11_6_DIR = path.join(REPO_ROOT, 'reports/stage11_6-archival');
const ARCHIVE_DIR = path.join(REPO_ROOT, 'mongodb-backup/stage11_6-archive');
const LOCAL_BSON_DIR = '/Users/laxmikumari/mongodb-local-backups/2026-12-18_07-49-18/database-dump/testseries';
const OUT_DIR = path.join(REPO_ROOT, 'reports/stage11_7-batch1-preflight');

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

function sha256(buf) {
    return crypto.createHash('sha256').update(buf).digest('hex');
}

function scanEntireProject(candidateNames) {
    const refs = {};
    for (const c of candidateNames) refs[c] = [];
    const dynamicBackupRefs = [];

    const skipDirs = new Set(['node_modules', '.next', '.git', 'mongodb-backup', 'mongodb-local-backups']);
    const skipReportSubdirs = new Set([
        'stage11-storage-audit',
        'stage11_5-deletion-plan',
        'stage11_6-archival',
        'stage11_7-batch1-preflight',
    ]);

    function walk(dir) {
        for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, ent.name);
            if (ent.isDirectory()) {
                if (skipDirs.has(ent.name)) continue;
                if (dir.endsWith('/reports') && skipReportSubdirs.has(ent.name)) continue;
                walk(full);
            } else if (/\.(js|mjs|cjs|ts|tsx|json|md|yml|yaml|sh)$/.test(ent.name)) {
                const rel = full.replace(REPO_ROOT + '/', '');
                const txt = fs.readFileSync(full, 'utf8');
                if (/['"`]backup_\$\{|startsWith\(['"]backup_/.test(txt) && (rel.startsWith('src/') || rel.startsWith('scripts/'))) {
                    dynamicBackupRefs.push(rel);
                }
                for (const c of candidateNames) {
                    if (txt.includes(c)) {
                        let refType = 'DOCUMENTATION_ONLY';
                        if (rel.startsWith('src/')) refType = 'LIVE_APPLICATION_DEPENDENCY';
                        else if (rel.startsWith('scripts/')) refType = 'ACTIVE_SCRIPT_DEPENDENCY';
                        else if (rel.startsWith('.github/')) refType = 'LIVE_APPLICATION_DEPENDENCY';
                        else if (rel.startsWith('reports/')) refType = 'HISTORICAL_AUDIT_REFERENCE';
                        refs[c].push({ file: rel, classification: refType });
                    }
                }
            }
        }
    }

    walk(REPO_ROOT);
    return { refs, dynamicBackupRefs: [...new Set(dynamicBackupRefs)] };
}

async function main() {
    fs.mkdirSync(OUT_DIR, { recursive: true });

    const deletionAll = JSON.parse(fs.readFileSync(path.join(STAGE11_5_DIR, 'deletion-candidate-report.json'), 'utf8'));
    const archiveManifest = JSON.parse(fs.readFileSync(path.join(STAGE11_6_DIR, 'archive-manifest.json'), 'utf8'));
    const restore11_6 = JSON.parse(fs.readFileSync(path.join(STAGE11_6_DIR, 'restore-verification-report.json'), 'utf8'));

    const manifestByCol = new Map(archiveManifest.map((m) => [m.collection, m]));
    const batch1Candidates = restore11_6
        .filter((r) => r.classification === 'VERIFIED_ARCHIVE_AND_RESTORE')
        .map((r) => r.collection)
        .filter((name) => !PROTECTED_SET.has(name))
        .sort();

    const excludedCollections = deletionAll
        .filter((c) => !batch1Candidates.includes(c.collection))
        .map((c) => ({
            collection: c.collection,
            classification: c.classification,
            listGroup: c.listGroup,
            reason: c.reason,
        }));

    // 3. Expanded dependency audit across repo
    const { refs: expandedRefs, dynamicBackupRefs } = scanEntireProject(batch1Candidates);

    // 4. Live MongoDB read-only stats
    const client = new MongoClient(process.env.MONGODB_URI);
    await client.connect();
    const db = client.db('testseries');
    const dbStats = await db.stats();

    const currentLogicalDataMB = Number(((dbStats.dataSize || 0) / MB).toFixed(3));
    const currentIndexMB = Number(((dbStats.indexSize || 0) / MB).toFixed(3));
    const currentTotalLogicalMB = Number((currentLogicalDataMB + currentIndexMB).toFixed(3));
    const atlasQuotaMB = 512;

    const batch1Stats = [];
    const archiveReverification = [];
    const protectedCheck = [];
    const finalManifest = [];

    let batch1DataBytes = 0;
    let batch1StorageBytes = 0;
    let batch1IndexBytes = 0;
    let batch1Docs = 0;

    for (const colName of batch1Candidates) {
        const st = await db.command({ collStats: colName });
        const count = st.count || 0;
        const dataSize = st.size || 0;
        const storageSize = st.storageSize || 0;
        const totalIndexSize = st.totalIndexSize || 0;
        const totalSize = storageSize + totalIndexSize;
        const indexCount = st.nindexes || 0;

        batch1Docs += count;
        batch1DataBytes += dataSize;
        batch1StorageBytes += storageSize;
        batch1IndexBytes += totalIndexSize;

        batch1Stats.push({
            collection: colName,
            count,
            dataSizeBytes: dataSize,
            dataSizeMB: Number((dataSize / MB).toFixed(4)),
            storageSizeBytes: storageSize,
            storageSizeMB: Number((storageSize / MB).toFixed(4)),
            totalIndexSizeBytes: totalIndexSize,
            totalIndexSizeMB: Number((totalIndexSize / MB).toFixed(4)),
            logicalFootprintMB: Number(((dataSize + totalIndexSize) / MB).toFixed(4)),
            physicalFootprintMB: Number((totalSize / MB).toFixed(4)),
            indexCount,
        });

        // Archive integrity reverification
        const m = manifestByCol.get(colName);
        const archivePath = m ? path.join(ARCHIVE_DIR, m.exportFilename) : null;
        let shaOk = false;
        let gzipOk = false;
        let ejsonOk = false;
        let countOk = false;
        let uniqueIdsOk = false;
        let indexesOk = false;
        let recalcSha = null;
        let archiveBytes = 0;

        if (archivePath && fs.existsSync(archivePath)) {
            const diskBuf = fs.readFileSync(archivePath);
            archiveBytes = diskBuf.length;
            recalcSha = sha256(diskBuf);
            shaOk = recalcSha === m.sha256;
            try {
                const raw = zlib.gunzipSync(diskBuf).toString('utf8');
                gzipOk = true;
                const parsed = BSON.EJSON.parse(raw);
                ejsonOk = true;
                const docs = Array.isArray(parsed?.docs) ? parsed.docs : [];
                countOk = docs.length === count;
                const idSet = new Set(docs.map((d) => String(d._id)));
                uniqueIdsOk = docs.every((d) => d._id !== undefined && d._id !== null) && idSet.size === docs.length;
                indexesOk = Array.isArray(parsed?.indexes) && parsed.indexes.length === indexCount;
            } catch {}
        }

        const hasLiveOrScriptDep = (expandedRefs[colName] || []).some(
            (r) => r.classification === 'LIVE_APPLICATION_DEPENDENCY' || r.classification === 'ACTIVE_SCRIPT_DEPENDENCY'
        );

        const archivePass = shaOk && gzipOk && ejsonOk && countOk && uniqueIdsOk && indexesOk;

        // Classification per Section 9
        let finalClass = 'READY_FOR_SEPARATE_EXPLICIT_DELETION_APPROVAL';
        if (PROTECTED_SET.has(colName)) finalClass = 'PROTECTED_COLLECTION';
        else if (hasLiveOrScriptDep) finalClass = 'LIVE_OR_DYNAMIC_DEPENDENCY_FOUND';
        else if (!archivePass) finalClass = 'ARCHIVE_INTEGRITY_FAILED';
        else finalClass = 'SECONDARY_OFFCLUSTER_COPY_NOT_VERIFIED';

        archiveReverification.push({
            collection: colName,
            archiveFilename: m?.exportFilename || null,
            archiveBytes,
            sha256: recalcSha,
            shaOk,
            gzipOk,
            ejsonOk,
            countOk,
            uniqueIdsOk,
            indexesOk,
            verifiedAt: new Date().toISOString(),
            archiveStatus: archivePass ? 'PASS' : 'FAIL',
        });

        protectedCheck.push({
            collection: colName,
            isProtected: PROTECTED_SET.has(colName),
            status: PROTECTED_SET.has(colName) ? 'FAIL' : 'PASS',
        });

        finalManifest.push({
            collection: colName,
            documents: count,
            logicalFootprintMB: Number(((dataSize + totalIndexSize) / MB).toFixed(4)),
            archiveFilename: m?.exportFilename || null,
            sha256: recalcSha,
            archiveIntegrity: archivePass ? 'PASS' : 'FAIL',
            independentOffClusterCopy: 'SECONDARY_OFFCLUSTER_COPY_NOT_VERIFIED (same local Mac disk)',
            actualMongoRestoreStatus: 'MONGORESTORE_TEST_NOT_EXECUTED',
            finalClassification: finalClass,
        });
    }

    await client.close();

    const batch1DataMB = Number((batch1DataBytes / MB).toFixed(3));
    const batch1IndexMB = Number((batch1IndexBytes / MB).toFixed(3));
    const batch1LogicalMB = Number(((batch1DataBytes + batch1IndexBytes) / MB).toFixed(3));
    const batch1PhysicalMB = Number(((batch1StorageBytes + batch1IndexBytes) / MB).toFixed(3));
    const projectedLogicalAfterBatch1MB = Number((currentTotalLogicalMB - batch1LogicalMB).toFixed(3));
    const projectedRemainingHeadroomMB = Number((atlasQuotaMB - projectedLogicalAfterBatch1MB).toFixed(3));

    const quotaCalc = {
        generatedAt: new Date().toISOString(),
        currentAtlasLogicalDataMB: currentLogicalDataMB,
        currentAtlasIndexMB: currentIndexMB,
        currentAtlasTotalLogicalMB: currentTotalLogicalMB,
        atlasQuotaMB,
        currentHeadroomMB: Number((atlasQuotaMB - currentTotalLogicalMB).toFixed(3)),
        batch1CandidateCount: batch1Candidates.length,
        batch1TotalDocuments: batch1Docs,
        batch1DataMB,
        batch1IndexMB,
        batch1TotalLogicalRecoveryMB: batch1LogicalMB,
        batch1PhysicalDiskRecoveryMB: batch1PhysicalMB,
        projectedLogicalAfterBatch1MB,
        projectedRemainingHeadroomMB,
        isBatch1AloneSufficientBelowQuota: projectedLogicalAfterBatch1MB < atlasQuotaMB,
    };

    const independentCopyReport = {
        generatedAt: new Date().toISOString(),
        primaryArchiveLocation: ARCHIVE_DIR,
        secondaryLocalBsonCopyLocation: LOCAL_BSON_DIR,
        sameHostMachine: true,
        externalOrCloudCopyVerified: false,
        status: 'SECONDARY_OFFCLUSTER_COPY_NOT_VERIFIED',
        note: 'Both archive directories reside on the same local Mac disk; copy to an external SSD or separate cloud storage before treating as disaster-recovery independent.',
    };

    const restoreReport = {
        generatedAt: new Date().toISOString(),
        status: 'MONGORESTORE_TEST_NOT_EXECUTED',
        reason: 'mongod / mongorestore binaries are not installed on this Mac and Atlas M0 is over quota.',
        ejsonRoundTripVerifiedCount: archiveReverification.filter((a) => a.archiveStatus === 'PASS').length,
    };

    fs.writeFileSync(path.join(OUT_DIR, 'batch1_candidate_manifest.json'), JSON.stringify(finalManifest, null, 2));
    fs.writeFileSync(path.join(OUT_DIR, 'batch1_current_mongodb_stats.json'), JSON.stringify(batch1Stats, null, 2));
    fs.writeFileSync(path.join(OUT_DIR, 'expanded_dependency_audit.json'), JSON.stringify({ dynamicBackupRefs, candidateReferences: expandedRefs }, null, 2));
    fs.writeFileSync(path.join(OUT_DIR, 'archive_integrity_reverification.json'), JSON.stringify(archiveReverification, null, 2));
    fs.writeFileSync(path.join(OUT_DIR, 'independent_archive_copy_verification.json'), JSON.stringify(independentCopyReport, null, 2));
    fs.writeFileSync(path.join(OUT_DIR, 'mongodb_restore_test_report.json'), JSON.stringify(restoreReport, null, 2));
    fs.writeFileSync(path.join(OUT_DIR, 'atlas_quota_recovery_calculation.json'), JSON.stringify(quotaCalc, null, 2));
    fs.writeFileSync(path.join(OUT_DIR, 'protected_collection_validation.json'), JSON.stringify(protectedCheck, null, 2));
    fs.writeFileSync(path.join(OUT_DIR, 'batch1_excluded_collections.json'), JSON.stringify(excludedCollections, null, 2));

    console.log('STAGE11_7_PREFLIGHT_COMPLETE:', JSON.stringify(quotaCalc, null, 2));
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
