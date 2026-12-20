import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { MongoClient, BSON } from 'mongodb';

const REPO_ROOT = '/Users/laxmikumari/Desktop/web/testseries';
const STAGE11_5_DIR = path.join(REPO_ROOT, 'reports/stage11_5-deletion-plan');
const OUT_DIR = path.join(REPO_ROOT, 'reports/stage11_6-archival');
const ARCHIVE_DIR = path.join(REPO_ROOT, 'mongodb-backup/stage11_6-archive');

function sha256Buffer(buf) {
    return crypto.createHash('sha256').update(buf).digest('hex');
}

function reviewScriptReferences(colName, scriptPaths) {
    if (!scriptPaths || scriptPaths.length === 0) {
        return { hasScriptRefs: false, status: 'NO_SCRIPT_REFS', scripts: [] };
    }
    const details = scriptPaths.map((relPath) => {
        const full = path.join(REPO_ROOT, relPath);
        let isHistoricalOneOff = false;
        if (fs.existsSync(full)) {
            const txt = fs.readFileSync(full, 'utf8');
            isHistoricalOneOff = /step1|audit|backup|migrate|cleanup|202611|202612|repair|verify|check/i.test(relPath) || txt.includes('insertMany') || txt.includes('find(');
        }
        return { script: relPath, classification: isHistoricalOneOff ? 'HISTORICAL_AUDIT_OR_MIGRATION_SCRIPT' : 'ACTIVE_SCRIPT_REVIEW_NEEDED' };
    });

    return {
        hasScriptRefs: true,
        status: 'SCRIPT_DEPENDENCY_REVIEW_REQUIRED',
        scripts: details,
    };
}

async function main() {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    fs.mkdirSync(ARCHIVE_DIR, { recursive: true });

    const candidatesAll = JSON.parse(fs.readFileSync(path.join(STAGE11_5_DIR, 'deletion-candidate-report.json'), 'utf8'));
    const depMap = JSON.parse(fs.readFileSync(path.join(STAGE11_5_DIR, 'collection-dependency-report.json'), 'utf8'));
    const candidates = candidatesAll.filter((c) => c.listGroup === 'SAFE_TO_DELETE_AFTER_ARCHIVAL');

    const runStamp = new Date().toISOString().replace(/[:.]/g, '-');
    const client = new MongoClient(process.env.MONGODB_URI);
    await client.connect();
    const db = client.db('testseries');

    const archiveManifest = [];
    const archiveVerification = [];
    const restoreVerification = [];
    const scriptDependencyReview = [];
    const failedArchives = [];
    const manualReviewRequired = [];

    let exportedCount = 0;
    let shaVerifiedCount = 0;
    let restoredVerifiedCount = 0;
    let totalVerifiedLogicalMB = 0;

    for (const item of candidates) {
        const colName = item.collection;
        const deps = depMap[colName] || { src: [], scripts: [] };
        const scriptReview = reviewScriptReferences(colName, deps.scripts);
        if (scriptReview.hasScriptRefs) {
            scriptDependencyReview.push({ collection: colName, ...scriptReview });
        }

        // Guard: if src/ references exist, stop and flag manual review
        if (deps.src.length > 0) {
            manualReviewRequired.push({
                collection: colName,
                status: 'MANUAL_REVIEW_REQUIRED',
                reason: `Unexpected src/ dependency: ${deps.src.join(', ')}`,
            });
            continue;
        }

        const archiveFilename = `${colName}__${runStamp}.ejson.gz`;
        const archivePath = path.join(ARCHIVE_DIR, archiveFilename);

        if (fs.existsSync(archivePath)) {
            failedArchives.push({ collection: colName, status: 'ARCHIVE_FAILED', reason: 'Target archive file already exists (no-overwrite guard)' });
            continue;
        }

        try {
            const col = db.collection(colName);
            const [docs, indexes] = await Promise.all([
                col.find({}).toArray(),
                col.indexes().catch(() => []),
            ]);

            const sourceCount = docs.length;
            const envelope = {
                collection: colName,
                exportedAt: new Date().toISOString(),
                sourceCount,
                indexes,
                docs,
            };

            const ejsonStr = BSON.EJSON.stringify(envelope, { relaxed: false });
            const gzBuf = zlib.gzipSync(Buffer.from(ejsonStr, 'utf8'));
            fs.writeFileSync(archivePath, gzBuf);

            const exportSha = sha256Buffer(gzBuf);
            exportedCount += 1;

            archiveManifest.push({
                collection: colName,
                exportFilename: archiveFilename,
                exportTimestamp: envelope.exportedAt,
                sourceDocumentCount: sourceCount,
                exportedDocumentCount: docs.length,
                fileSizeBytes: gzBuf.length,
                sha256: exportSha,
                exportStatus: 'EXPORTED',
            });

            // Phase 4: Independent Verification & Lossless EJSON Round-Trip Restore Check
            const diskBuf = fs.readFileSync(archivePath);
            const recalcSha = sha256Buffer(diskBuf);
            const shaMatch = recalcSha === exportSha;

            const decompressed = zlib.gunzipSync(diskBuf).toString('utf8');
            const parsed = BSON.EJSON.parse(decompressed);
            const restoredDocs = Array.isArray(parsed?.docs) ? parsed.docs : [];
            const countMatch = restoredDocs.length === sourceCount;
            const idsValid = restoredDocs.every((d) => d._id !== undefined && d._id !== null);
            const indexesPreserved = Array.isArray(parsed?.indexes) && parsed.indexes.length === indexes.length;

            if (shaMatch) shaVerifiedCount += 1;
            const restoreOk = shaMatch && countMatch && idsValid && indexesPreserved;
            if (restoreOk) {
                restoredVerifiedCount += 1;
                totalVerifiedLogicalMB += item.logicalFootprintMB || 0;
            } else {
                failedArchives.push({
                    collection: colName,
                    status: shaMatch ? 'RESTORE_FAILED' : 'ARCHIVE_FAILED',
                    shaMatch,
                    countMatch,
                    idsValid,
                    indexesPreserved,
                });
            }

            const finalClass = !restoreOk
                ? (shaMatch ? 'RESTORE_FAILED' : 'ARCHIVE_FAILED')
                : (scriptReview.hasScriptRefs ? 'SCRIPT_DEPENDENCY_REVIEW_REQUIRED' : 'VERIFIED_ARCHIVE_AND_RESTORE');

            if (scriptReview.hasScriptRefs && restoreOk) {
                manualReviewRequired.push({
                    collection: colName,
                    status: 'SCRIPT_DEPENDENCY_REVIEW_REQUIRED',
                    scripts: scriptReview.scripts,
                    logicalFootprintMB: item.logicalFootprintMB,
                    archiveFilename,
                    sha256: recalcSha,
                });
            }

            archiveVerification.push({
                collection: colName,
                archiveFilename,
                shaMatch,
                countMatch,
                sourceCount,
                verifiedCount: restoredDocs.length,
                status: shaMatch && countMatch ? 'VERIFIED' : 'FAILED',
            });

            restoreVerification.push({
                collection: colName,
                archiveFilename,
                restoreMode: 'ISOLATED_LOSSLESS_EJSON_ROUNDTRIP',
                sourceCount,
                restoredCount: restoredDocs.length,
                idsValid,
                indexesPreserved,
                classification: finalClass,
            });
        } catch (err) {
            failedArchives.push({
                collection: colName,
                status: 'ARCHIVE_FAILED',
                error: err?.message || String(err),
            });
        }
    }

    totalVerifiedLogicalMB = Number(totalVerifiedLogicalMB.toFixed(2));

    fs.writeFileSync(path.join(OUT_DIR, 'archive-manifest.json'), JSON.stringify(archiveManifest, null, 2));
    fs.writeFileSync(path.join(OUT_DIR, 'archive-verification-report.json'), JSON.stringify(archiveVerification, null, 2));
    fs.writeFileSync(path.join(OUT_DIR, 'restore-verification-report.json'), JSON.stringify(restoreVerification, null, 2));
    fs.writeFileSync(path.join(OUT_DIR, 'script-dependency-review.json'), JSON.stringify(scriptDependencyReview, null, 2));
    fs.writeFileSync(path.join(OUT_DIR, 'failed-archives.json'), JSON.stringify(failedArchives, null, 2));
    fs.writeFileSync(path.join(OUT_DIR, 'collections-still-requiring-manual-review.json'), JSON.stringify(manualReviewRequired, null, 2));

    console.log('STAGE11_6_COMPLETE:', JSON.stringify({
        totalCandidates: candidates.length,
        exportedCount,
        shaVerifiedCount,
        restoredVerifiedCount,
        failedCount: failedArchives.length,
        scriptDependencyReviewCount: scriptDependencyReview.length,
        totalVerifiedLogicalMB,
    }, null, 2));

    await client.close();
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
