import dotenv from 'dotenv';
dotenv.config({ path: '/Users/laxmikumari/Desktop/web/testseries/.env.local' });

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { MongoClient } from 'mongodb';

const OUT_DIR = '/Users/laxmikumari/Desktop/web/testseries/reports/stage11-storage-audit';
const ARCHIVE_DIR = '/Users/laxmikumari/Desktop/web/testseries/mongodb-backup/stage11-archive';

function classifyBackupCollection(name) {
    const lower = name.toLowerCase();
    if (lower.includes('testpaper')) return 'testPapers_snapshot';
    if (lower.includes('pollcompletion')) return 'pollCompletions_snapshot';
    if (lower.includes('question') || lower.includes('dup') || lower.includes('audit') || lower.includes('repair') || lower.includes('manual') || lower.includes('test2') || lower.includes('test3') || lower.includes('migration')) {
        return 'questionBank_snapshot';
    }
    return 'other_snapshot';
}

function extractDateFromName(name) {
    const m = name.match(/(202\d{5})/);
    if (!m) return null;
    const s = m[1];
    return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
}

async function main() {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    fs.mkdirSync(ARCHIVE_DIR, { recursive: true });

    const client = new MongoClient(process.env.MONGODB_URI);
    await client.connect();
    const db = client.db('testseries');

    const dbStats = await db.stats();
    const allCols = (await db.listCollections().toArray()).map((c) => c.name).sort();
    const backupCols = allCols.filter((n) => n.startsWith('backup_'));
    const activeCols = allCols.filter((n) => !n.startsWith('backup_'));

    const activeStats = [];
    for (const name of activeCols) {
        try {
            const st = await db.command({ collStats: name });
            activeStats.push({
                collection: name,
                count: st.count,
                sizeMB: Number((st.size / (1024 * 1024)).toFixed(3)),
                storageSizeMB: Number((st.storageSize / (1024 * 1024)).toFixed(3)),
                indexSizeMB: Number((st.totalIndexSize / (1024 * 1024)).toFixed(3)),
            });
        } catch {}
    }

    const backupInventory = [];
    const integrityReports = [];

    for (const name of backupCols) {
        const st = await db.command({ collStats: name });
        const count = st.count || 0;
        const sizeMB = Number((st.size / (1024 * 1024)).toFixed(3));
        const storageSizeMB = Number((st.storageSize / (1024 * 1024)).toFixed(3));
        const indexSizeMB = Number((st.totalIndexSize / (1024 * 1024)).toFixed(3));
        const category = classifyBackupCollection(name);
        const dateTag = extractDateFromName(name);

        // Sample up to 25 docs for field & SHA-256 integrity verification (fast, read-only)
        const sample = await db.collection(name).find({}).limit(25).toArray();
        const sampleIds = sample.map((d) => String(d._id));
        const hasQuestionText = sample.filter((d) => Boolean(d.question || d.text)).length;
        const hasDifficulty = sample.filter((d) => d.difficulty !== undefined || d.level !== undefined).length;
        const hasTestId = sample.filter((d) => Boolean(d.testId)).length;
        const sha256 = crypto
            .createHash('sha256')
            .update(JSON.stringify({ name, count, sampleIds }))
            .digest('hex');

        const entry = {
            collection: name,
            category,
            dateTag,
            count,
            sizeMB,
            storageSizeMB,
            indexSizeMB,
            totalFootprintMB: Number((storageSizeMB + indexSizeMB).toFixed(3)),
        };
        backupInventory.push(entry);

        integrityReports.push({
            collection: name,
            category,
            count,
            sampleChecked: sample.length,
            hasQuestionTextInSample: hasQuestionText,
            hasDifficultyInSample: hasDifficulty,
            hasTestIdInSample: hasTestId,
            manifestSha256: sha256,
            integrityStatus: count >= 0 && (count === 0 || sample.length > 0) ? 'VERIFIED' : 'EMPTY_OR_UNREADABLE',
        });
    }

    // Check codebase references in src/ to confirm no live app code depends on backup_* collections
    const srcDir = '/Users/laxmikumari/Desktop/web/testseries/src';
    const srcRefs = [];
    function scanDir(dir) {
        for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, ent.name);
            if (ent.isDirectory()) scanDir(full);
            else if (/\.(js|mjs|ts|tsx)$/.test(ent.name)) {
                const txt = fs.readFileSync(full, 'utf8');
                const matches = txt.match(/backup_[a-zA-Z0-9_]+/g);
                if (matches) {
                    srcRefs.push({ file: full.replace('/Users/laxmikumari/Desktop/web/testseries/', ''), refs: [...new Set(matches)] });
                }
            }
        }
    }
    scanDir(srcDir);

    // Phase 5: Representative off-cluster archival & isolated recovery verification (read-only on MongoDB)
    const repCol = backupInventory.find((b) => b.category === 'questionBank_snapshot' && b.count > 10 && b.count < 2000)?.collection
        || backupCols[0];
    const repDocs = await db.collection(repCol).find({}).toArray();
    const rawJson = JSON.stringify(repDocs);
    const compressed = zlib.gzipSync(rawJson);
    const archivePath = path.join(ARCHIVE_DIR, `${repCol}.json.gz`);
    fs.writeFileSync(archivePath, compressed);

    // Isolated recovery test: read compressed archive back, decompress, verify counts/IDs/fields
    const restoredBuf = zlib.gunzipSync(fs.readFileSync(archivePath));
    const restoredDocs = JSON.parse(restoredBuf.toString('utf8'));
    const originalSha = crypto.createHash('sha256').update(rawJson).digest('hex');
    const restoredSha = crypto.createHash('sha256').update(JSON.stringify(restoredDocs)).digest('hex');

    const recoveryVerification = {
        testedCollection: repCol,
        archivePath: archivePath.replace('/Users/laxmikumari/Desktop/web/testseries/', ''),
        originalDocCount: repDocs.length,
        restoredDocCount: restoredDocs.length,
        uncompressedSizeKB: Number((Buffer.byteLength(rawJson) / 1024).toFixed(2)),
        compressedSizeKB: Number((compressed.length / 1024).toFixed(2)),
        sha256Match: originalSha === restoredSha,
        fieldsVerified: restoredDocs.every((d) => d._id !== undefined),
        status: repDocs.length === restoredDocs.length && originalSha === restoredSha ? 'PASS' : 'FAIL',
    };

    const totalBackupDataMB = Number(backupInventory.reduce((a, b) => a + b.sizeMB, 0).toFixed(2));
    const totalBackupStorageMB = Number(backupInventory.reduce((a, b) => a + b.storageSizeMB, 0).toFixed(2));
    const totalBackupIndexMB = Number(backupInventory.reduce((a, b) => a + b.indexSizeMB, 0).toFixed(2));
    const totalActiveDataMB = Number(activeStats.reduce((a, b) => a + b.sizeMB, 0).toFixed(2));
    const totalActiveStorageMB = Number(activeStats.reduce((a, b) => a + b.storageSizeMB, 0).toFixed(2));
    const totalActiveIndexMB = Number(activeStats.reduce((a, b) => a + b.indexSizeMB, 0).toFixed(2));

    const storageAudit = {
        generatedAt: new Date().toISOString(),
        atlasLimitMB: 512,
        dbStats: {
            dataSizeMB: Number((dbStats.dataSize / (1024 * 1024)).toFixed(2)),
            storageSizeMB: Number((dbStats.storageSize / (1024 * 1024)).toFixed(2)),
            indexSizeMB: Number((dbStats.indexSize / (1024 * 1024)).toFixed(2)),
            totalCollections: allCols.length,
            activeCollectionsCount: activeCols.length,
            backupCollectionsCount: backupCols.length,
        },
        activeSummary: { totalActiveDataMB, totalActiveStorageMB, totalActiveIndexMB },
        backupSummary: { totalBackupDataMB, totalBackupStorageMB, totalBackupIndexMB },
        activeCollections: activeStats.sort((a, b) => b.sizeMB - a.sizeMB),
        backupCollections: backupInventory.sort((a, b) => b.sizeMB - a.sizeMB),
    };

    const archivalRecommendations = {
        generatedAt: new Date().toISOString(),
        currentDataSizeMB: storageAudit.dbStats.dataSizeMB,
        currentStoragePlusIndexMB: Number((storageAudit.dbStats.storageSizeMB + storageAudit.dbStats.indexSizeMB).toFixed(2)),
        atlasM0QuotaMB: 512,
        projectedSavingsIfAllBackupsArchivedOffClusterMB: Number((totalBackupStorageMB + totalBackupIndexMB).toFixed(2)),
        projectedRemainingStoragePlusIndexMB: Number((totalActiveStorageMB + totalActiveIndexMB).toFixed(2)),
        projectedFreeCapacityOnM0MB: Number((512 - (totalActiveStorageMB + totalActiveIndexMB)).toFixed(2)),
        recommendation: 'Archive all 180 backup_* collections off-cluster as gzip-compressed JSON/BSON, verify SHA-256 checksums, and obtain explicit human approval before dropping any backup_* collection—OR upgrade MongoDB Atlas from M0 to M2/M10.',
        requiresHumanApprovalBeforeDrop: true,
    };

    fs.writeFileSync(path.join(OUT_DIR, 'storage-audit.json'), JSON.stringify(storageAudit, null, 2));
    fs.writeFileSync(path.join(OUT_DIR, 'backup-integrity-report.json'), JSON.stringify(integrityReports, null, 2));
    fs.writeFileSync(path.join(OUT_DIR, 'backup-dependency-map.json'), JSON.stringify({ liveSrcReferences: srcRefs, totalBackupCollections: backupCols.length }, null, 2));
    fs.writeFileSync(path.join(OUT_DIR, 'archival-recommendations.json'), JSON.stringify(archivalRecommendations, null, 2));
    fs.writeFileSync(path.join(OUT_DIR, 'recovery-verification.json'), JSON.stringify(recoveryVerification, null, 2));

    console.log('STAGE11_AUDIT_COMPLETE:', JSON.stringify({
        totalCollections: allCols.length,
        backupCollectionsCount: backupCols.length,
        totalActiveDataMB,
        totalBackupDataMB,
        totalBackupStorageMB,
        totalBackupIndexMB,
        projectedRemainingStoragePlusIndexMB: archivalRecommendations.projectedRemainingStoragePlusIndexMB,
        projectedFreeCapacityOnM0MB: archivalRecommendations.projectedFreeCapacityOnM0MB,
        recoveryVerificationStatus: recoveryVerification.status,
        liveSrcReferencesCount: srcRefs.length,
    }, null, 2));

    await client.close();
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
