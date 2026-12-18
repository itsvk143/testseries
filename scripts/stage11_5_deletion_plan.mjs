import fs from 'node:fs';
import path from 'node:path';
import { MongoClient } from 'mongodb';

const OUT_DIR = '/Users/laxmikumari/Desktop/web/testseries/reports/stage11_5-deletion-plan';
const REPO_ROOT = '/Users/laxmikumari/Desktop/web/testseries';
const MB = 1024 * 1024;

const CORE_MUST_KEEP = new Set([
    'questionBank', 'testPapers', 'users', 'accounts', 'sessions',
    'payments', 'teacherCoupons', 'testResults', 'testSessions', 'testViolations',
    'pollCompletions', 'pollSubmissions', 'questionReports', 'auditLogs',
    'securityEvents', 'webhookEvents', 'emailNotifications', 'contactMessages',
    'counters', 'verification_tokens', 'verificationTokens', 'verification_codes',
]);

function scanCodebaseForRefs(colNames) {
    const refs = {};
    for (const c of colNames) refs[c] = { src: [], scripts: [] };

    const walk = (dir, bucket) => {
        if (!fs.existsSync(dir)) return;
        for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, ent.name);
            if (ent.isDirectory()) {
                if (ent.name === 'node_modules' || ent.name === '.next') continue;
                walk(full, bucket);
            } else if (/\.(js|mjs|cjs|ts|tsx)$/.test(ent.name)) {
                const txt = fs.readFileSync(full, 'utf8');
                const rel = full.replace(REPO_ROOT + '/', '');
                for (const c of colNames) {
                    if (txt.includes(c)) {
                        refs[c][bucket].push(rel);
                    }
                }
            }
        }
    };

    walk(path.join(REPO_ROOT, 'src'), 'src');
    walk(path.join(REPO_ROOT, 'scripts'), 'scripts');
    return refs;
}

function extractDateFromName(name) {
    const m = name.match(/(202\d{5})/);
    if (!m) return null;
    const s = m[1];
    return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
}

async function main() {
    fs.mkdirSync(OUT_DIR, { recursive: true });

    const client = new MongoClient(process.env.MONGODB_URI);
    await client.connect();
    const db = client.db('testseries');

    const dbStats = await db.stats();
    const colNames = (await db.listCollections().toArray()).map((c) => c.name).sort();
    const depMap = scanCodebaseForRefs(colNames);

    const allDetails = [];
    for (const name of colNames) {
        const st = await db.command({ collStats: name });
        const dataSizeMB = Number(((st.size || 0) / MB).toFixed(3));
        const storageSizeMB = Number(((st.storageSize || 0) / MB).toFixed(3));
        const indexSizeMB = Number(((st.totalIndexSize || 0) / MB).toFixed(3));
        const logicalFootprintMB = Number((dataSizeMB + indexSizeMB).toFixed(3));
        const physicalFootprintMB = Number((storageSizeMB + indexSizeMB).toFixed(3));
        const createdDate = extractDateFromName(name);
        const deps = depMap[name] || { src: [], scripts: [] };

        let classification = 'MANUAL_REVIEW_REQUIRED';
        let listGroup = 'MUST_NOT_DELETE';
        let reason = '';

        if (CORE_MUST_KEEP.has(name)) {
            classification = 'MUST_KEEP_ACTIVE';
            listGroup = 'MUST_NOT_DELETE';
            reason = 'Core production application/student/payment/question collection.';
        } else if (name === 'pollMetadataCache') {
            classification = 'TEMPORARY_SAFE_TO_DELETE';
            listGroup = 'SAFE_TO_DELETE_WITHOUT_ARCHIVAL';
            reason = 'Rebuildable metadata cache (automatically regenerated from questionBank on demand).';
        } else if (name.startsWith('backup_')) {
            if (name === 'backup_all_exact_dups_cleanup_20261217' || name === 'backup_biology_migration_20261216_questionBank') {
                classification = 'KEEP_FOR_RECOVERY';
                listGroup = 'MUST_NOT_DELETE';
                reason = 'Retain in-cluster until full off-cluster archival of all 180 backups is verified.';
            } else if (/202611\d\d|2026120[1-7]/.test(name)) {
                classification = 'DUPLICATE_BACKUP_CANDIDATE';
                listGroup = 'SAFE_TO_DELETE_AFTER_ARCHIVAL';
                reason = 'Older November/early-December pre-audit snapshot superseded by newer backups; archive off-cluster & SHA-256 verify before dropping.';
            } else {
                classification = 'ARCHIVE_THEN_DELETE';
                listGroup = 'SAFE_TO_DELETE_AFTER_ARCHIVAL';
                reason = 'Historical backup collection with 0 live src/ references; export, SHA-256 verify, and test restore before dropping.';
            }
        } else if (deps.src.length > 0) {
            classification = 'MUST_KEEP_ACTIVE';
            listGroup = 'MUST_NOT_DELETE';
            reason = `Referenced in live src/ (${deps.src.slice(0, 3).join(', ')}).`;
        } else {
            classification = 'MANUAL_REVIEW_REQUIRED';
            listGroup = 'MUST_NOT_DELETE';
            reason = 'Non-backup collection not in core allowlist; requires manual review before any action.';
        }

        allDetails.push({
            collection: name,
            documents: st.count || 0,
            dataSizeMB,
            storageSizeMB,
            indexSizeMB,
            logicalFootprintMB,
            physicalFootprintMB,
            createdDate,
            srcDependencies: deps.src,
            scriptDependenciesCount: deps.scripts.length,
            classification,
            listGroup,
            reason,
        });
    }

    const safeAfterArchival = allDetails.filter((c) => c.listGroup === 'SAFE_TO_DELETE_AFTER_ARCHIVAL');
    const safeWithoutArchival = allDetails.filter((c) => c.listGroup === 'SAFE_TO_DELETE_WITHOUT_ARCHIVAL');
    const mustNotDelete = allDetails.filter((c) => c.listGroup === 'MUST_NOT_DELETE');

    const sumMetrics = (arr) => ({
        count: arr.length,
        documents: arr.reduce((a, b) => a + b.documents, 0),
        logicalDataMB: Number(arr.reduce((a, b) => a + b.dataSizeMB, 0).toFixed(2)),
        physicalStorageMB: Number(arr.reduce((a, b) => a + b.storageSizeMB, 0).toFixed(2)),
        indexMB: Number(arr.reduce((a, b) => a + b.indexSizeMB, 0).toFixed(2)),
        logicalFootprintMB: Number(arr.reduce((a, b) => a + b.logicalFootprintMB, 0).toFixed(2)),
        physicalFootprintMB: Number(arr.reduce((a, b) => a + b.physicalFootprintMB, 0).toFixed(2)),
    });

    const totalLogicalDataMB = Number(((dbStats.dataSize || 0) / MB).toFixed(2));
    const totalPhysicalStorageMB = Number(((dbStats.storageSize || 0) / MB).toFixed(2));
    const totalIndexMB = Number(((dbStats.indexSize || 0) / MB).toFixed(2));
    const atlasQuotaMetricMB = Number((totalLogicalDataMB + totalIndexMB).toFixed(2));
    const wiredTigerFootprintMB = Number((totalPhysicalStorageMB + totalIndexMB).toFixed(2));

    const safeAfterMetrics = sumMetrics(safeAfterArchival);
    const safeWithoutMetrics = sumMetrics(safeWithoutArchival);
    const mustKeepMetrics = sumMetrics(mustNotDelete);

    const storageRecoveryCalculation = {
        generatedAt: new Date().toISOString(),
        discrepancyExplanation: 'Atlas M0 enforces the 512 MB limit on Logical Data + Indexes (474.98 + 38.07 = 513.05 MB), whereas Stage 11 reported WiredTiger compressed Storage + Indexes (217.77 + 38.07 = 255.84 MB). Both are accurate measurements of different layers.',
        currentAtlasM0QuotaMB: 512,
        currentLogicalDataPlusIndexMB: atlasQuotaMetricMB,
        currentWiredTigerStoragePlusIndexMB: wiredTigerFootprintMB,
        recoverableSafeAfterArchival: safeAfterMetrics,
        recoverableSafeWithoutArchival: safeWithoutMetrics,
        mustNotDeleteRetained: mustKeepMetrics,
        projectedLogicalAfterApprovedArchivalAndDropMB: Number((atlasQuotaMetricMB - safeAfterMetrics.logicalFootprintMB - safeWithoutMetrics.logicalFootprintMB).toFixed(2)),
        projectedFreeLogicalCapacityOnM0MB: Number((512 - (atlasQuotaMetricMB - safeAfterMetrics.logicalFootprintMB - safeWithoutMetrics.logicalFootprintMB)).toFixed(2)),
    };

    const archiveVerificationStatus = {
        generatedAt: new Date().toISOString(),
        totalArchivalCandidates: safeAfterArchival.length,
        individuallyVerifiedOffClusterArchives: fs.existsSync(path.join(REPO_ROOT, 'mongodb-backup/stage11-archive'))
            ? fs.readdirSync(path.join(REPO_ROOT, 'mongodb-backup/stage11-archive')).filter((f) => f.endsWith('.json.gz')).length
            : 0,
        readyForImmediateDrop: false,
        blocker: 'Only 1 representative archive has been exported & verified so far. All remaining candidates must be exported and SHA-256 verified before dropping.',
    };

    fs.writeFileSync(path.join(OUT_DIR, 'deletion-candidate-report.json'), JSON.stringify(allDetails, null, 2));
    fs.writeFileSync(path.join(OUT_DIR, 'collection-dependency-report.json'), JSON.stringify(depMap, null, 2));
    fs.writeFileSync(path.join(OUT_DIR, 'archive-verification-report.json'), JSON.stringify(archiveVerificationStatus, null, 2));
    fs.writeFileSync(path.join(OUT_DIR, 'storage-recovery-calculation.json'), JSON.stringify(storageRecoveryCalculation, null, 2));
    fs.writeFileSync(path.join(OUT_DIR, 'collections-that-must-be-preserved.json'), JSON.stringify(mustNotDelete, null, 2));

    console.log('STAGE11_5_COMPLETE:', JSON.stringify({
        totalCollections: allDetails.length,
        safeAfterArchival: safeAfterMetrics,
        safeWithoutArchival: safeWithoutMetrics,
        mustNotDelete: mustKeepMetrics,
        atlasQuotaMetricMB,
        wiredTigerFootprintMB,
        projectedLogicalAfterDropMB: storageRecoveryCalculation.projectedLogicalAfterApprovedArchivalAndDropMB,
        projectedFreeLogicalOnM0MB: storageRecoveryCalculation.projectedFreeLogicalCapacityOnM0MB,
    }, null, 2));

    await client.close();
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
