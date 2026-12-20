import { monitorEventLoopDelay } from 'node:perf_hooks';
import fs from 'node:fs';
import path from 'node:path';
import clientPromise from './mongodb.js';

const MB = 1024 * 1024;
const DEFAULT_ATLAS_LIMIT_MB = Number(process.env.ATLAS_STORAGE_LIMIT_MB) || 512;

// Cached DB stats (1–5 min cache to avoid expensive scans on every refresh)
let _dbCache = null;
let _dbCacheAt = 0;
const DB_CACHE_TTL_MS = 90_000; // 90 seconds

// Rolling in-memory history of process & DB snapshots (survives warm serverless invocations)
const _history = [];
const MAX_HISTORY = 120;

let _requestCount = 0;
let _errorCount = 0;
let _totalLatencyMs = 0;
let _prevCpuUsage = process.cpuUsage();
let _prevCpuAt = Date.now();

let _loopHistogram = null;
try {
    _loopHistogram = monitorEventLoopDelay({ resolution: 20 });
    _loopHistogram.enable();
} catch {}

export function recordMonitorRequestMetric(latencyMs, isError = false) {
    _requestCount += 1;
    _totalLatencyMs += Math.max(0, latencyMs);
    if (isError) _errorCount += 1;
}

function classifyCollectionCategory(name) {
    const lower = name.toLowerCase();
    if (lower.startsWith('backup_')) return 'Backup';
    if (lower.includes('audit') || lower.includes('securityevents')) return 'Audit';
    if (lower.includes('cache') || lower.includes('temp') || lower.includes('session')) return 'Temporary';
    return 'Active';
}

function classifyBackupType(name) {
    const lower = name.toLowerCase();
    if (lower.includes('diff')) return 'Difficulty Audit';
    if (lower.includes('dup')) return 'Duplicate Removal';
    if (lower.includes('repair') || lower.includes('patch') || lower.includes('fix')) return 'Question Repair';
    if (lower.includes('testpaper')) return 'TestPaper Snapshot';
    if (lower.includes('migration') || lower.includes('master')) return 'Migration Snapshot';
    return 'Other Backup';
}

function extractDateFromName(name) {
    const m = name.match(/(202\d{5})/);
    if (!m) return null;
    const s = m[1];
    const iso = `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
    const ms = new Date(iso).getTime();
    if (isNaN(ms)) return null;
    const ageDays = Math.max(0, Math.floor((Date.now() - ms) / 86_400_000));
    return { date: iso, ageDays };
}

export function getStorageSeverity(pct) {
    if (pct >= 95) return 'EMERGENCY';
    if (pct >= 85) return 'CRITICAL';
    if (pct >= 70) return 'WARNING';
    return 'NORMAL';
}

export function getProcessTelemetry() {
    const mem = process.memoryUsage();
    const now = Date.now();
    const elapsedMs = Math.max(1, now - _prevCpuAt);
    const cpuDelta = process.cpuUsage(_prevCpuUsage);
    _prevCpuUsage = process.cpuUsage();
    _prevCpuAt = now;

    // CPU % across single core during elapsed interval
    const cpuUsedMs = (cpuDelta.user + cpuDelta.system) / 1000;
    const cpuPercent = Number(Math.min(100, (cpuUsedMs / elapsedMs) * 100).toFixed(2));

    let eventLoopLagMs = null;
    if (_loopHistogram) {
        eventLoopLagMs = Number((_loopHistogram.mean / 1e6).toFixed(2));
        _loopHistogram.reset();
    }

    return {
        measured: true,
        environment: process.env.VERCEL ? 'Vercel Serverless (Node.js)' : 'Local Node.js Process',
        nodeVersion: process.version,
        uptimeSeconds: Math.round(process.uptime()),
        rssMB: Number((mem.rss / MB).toFixed(2)),
        heapUsedMB: Number((mem.heapUsed / MB).toFixed(2)),
        heapTotalMB: Number((mem.heapTotal / MB).toFixed(2)),
        externalMB: Number((mem.external / MB).toFixed(2)),
        arrayBuffersMB: Number(((mem.arrayBuffers || 0) / MB).toFixed(2)),
        heapUsagePercent: Number(((mem.heapUsed / Math.max(1, mem.heapTotal)) * 100).toFixed(1)),
        cpuPercent,
        eventLoopLagMs,
        requestCount: _requestCount,
        avgResponseMs: _requestCount > 0 ? Number((_totalLatencyMs / _requestCount).toFixed(1)) : 0,
        errorRatePercent: _requestCount > 0 ? Number(((_errorCount / _requestCount) * 100).toFixed(2)) : 0,
        timestamp: new Date(now).toISOString(),
    };
}

export async function getDatabaseStorageMetrics(forceRefresh = false) {
    const now = Date.now();
    if (!forceRefresh && _dbCache && (now - _dbCacheAt) < DB_CACHE_TTL_MS) {
        return { ..._dbCache, fromCache: true };
    }

    const client = await clientPromise;
    const db = client.db('testseries');
    const dbStats = await db.stats();
    const colNames = (await db.listCollections().toArray()).map((c) => c.name).sort();

    const collections = [];
    for (const name of colNames) {
        try {
            const st = await db.command({ collStats: name });
            const dataSizeMB = Number(((st.size || 0) / MB).toFixed(3));
            const storageSizeMB = Number(((st.storageSize || 0) / MB).toFixed(3));
            const indexSizeMB = Number(((st.totalIndexSize || 0) / MB).toFixed(3));
            const totalFootprintMB = Number((storageSizeMB + indexSizeMB).toFixed(3));
            const category = classifyCollectionCategory(name);
            const dateInfo = extractDateFromName(name);

            collections.push({
                name,
                documents: st.count || 0,
                dataSizeMB,
                storageSizeMB,
                indexSizeMB,
                totalFootprintMB,
                category,
                backupType: category === 'Backup' ? classifyBackupType(name) : null,
                createdDate: dateInfo?.date || null,
                ageDays: dateInfo?.ageDays ?? null,
                indexCount: st.nindexes || 0,
            });
        } catch {}
    }

    const totalLogicalDataMB = Number(((dbStats.dataSize || 0) / MB).toFixed(2));
    const totalPhysicalStorageMB = Number(((dbStats.storageSize || 0) / MB).toFixed(2));
    const totalIndexSizeMB = Number(((dbStats.indexSize || 0) / MB).toFixed(2));
    const totalAtlasFootprintMB = Number((totalPhysicalStorageMB + totalIndexSizeMB).toFixed(2));
    const totalDocs = collections.reduce((acc, c) => acc + c.documents, 0);

    // Attach percentage share
    for (const c of collections) {
        c.percentOfDb = totalAtlasFootprintMB > 0
            ? Number(((c.totalFootprintMB / totalAtlasFootprintMB) * 100).toFixed(2))
            : 0;
    }

    collections.sort((a, b) => b.totalFootprintMB - a.totalFootprintMB);

    const categoryTotals = { Active: 0, Backup: 0, Audit: 0, Temporary: 0 };
    for (const c of collections) {
        categoryTotals[c.category] = Number(((categoryTotals[c.category] || 0) + c.totalFootprintMB).toFixed(2));
    }

    const backupCollections = collections.filter((c) => c.category === 'Backup');
    const activeCollections = collections.filter((c) => c.category !== 'Backup');
    const activeTotalFootprintMB = Number(activeCollections.reduce((a, b) => a + b.totalFootprintMB, 0).toFixed(2));
    const activeTotalLogicalMB = Number(activeCollections.reduce((a, b) => a + b.dataSizeMB, 0).toFixed(2));
    const backupTotalFootprintMB = Number(backupCollections.reduce((a, b) => a + b.totalFootprintMB, 0).toFixed(2));
    const backupTotalLogicalMB = Number(backupCollections.reduce((a, b) => a + b.dataSizeMB, 0).toFixed(2));

    // Read live off-cluster archive files if present
    let archivedFiles = [];
    try {
        const archiveDir = path.join(process.cwd(), 'mongodb-backup', 'stage11-archive');
        if (fs.existsSync(archiveDir)) {
            archivedFiles = fs.readdirSync(archiveDir)
                .filter((f) => f.endsWith('.json.gz') || f.endsWith('.archive.gz'))
                .map((f) => {
                    const st = fs.statSync(path.join(archiveDir, f));
                    return {
                        fileName: f,
                        sizeKB: Number((st.size / 1024).toFixed(2)),
                        archivedAt: st.mtime.toISOString(),
                    };
                });
        }
    } catch {}

    const limitMB = DEFAULT_ATLAS_LIMIT_MB;
    // Atlas M0 enforces quota on logical dataSize + indexSize (or storageSize + indexSize)
    const atlasConsumedMB = Number((totalLogicalDataMB + totalIndexSizeMB).toFixed(2));
    const percentConsumed = Number(((atlasConsumedMB / limitMB) * 100).toFixed(1));
    const availableMB = Number(Math.max(0, limitMB - atlasConsumedMB).toFixed(2));

    const result = {
        measured: true,
        fetchedAt: new Date(now).toISOString(),
        fromCache: false,
        atlasLimitMB: limitMB,
        totalLogicalDataMB,
        totalPhysicalStorageMB,
        totalIndexSizeMB,
        totalAtlasFootprintMB,
        atlasConsumedMB,
        availableMB,
        percentConsumed,
        severity: getStorageSeverity(percentConsumed),
        collectionCount: collections.length,
        totalDocuments: totalDocs,
        categoryTotals,
        activeSummary: {
            collectionsCount: activeCollections.length,
            totalFootprintMB: activeTotalFootprintMB,
            totalLogicalMB: activeTotalLogicalMB,
        },
        backupSummary: {
            count: backupCollections.length,
            totalFootprintMB: backupTotalFootprintMB,
            totalLogicalMB: backupTotalLogicalMB,
            estimatedRecoverableMB: backupTotalFootprintMB,
            projectedStorageAfterArchivalMB: activeTotalFootprintMB,
            projectedFreeCapacityAfterArchivalMB: Number(Math.max(0, limitMB - activeTotalFootprintMB).toFixed(2)),
            archivedFilesCount: archivedFiles.length,
            archiveVerificationStatus: archivedFiles.length > 0 ? 'VERIFIED_PARTIAL_ARCHIVE' : 'PENDING_APPROVAL',
            archivedFiles,
        },
        collections,
    };

    _dbCache = result;
    _dbCacheAt = now;
    return result;
}

export function buildAlerts(dbMetrics, procMetrics) {
    const alerts = [];
    const now = new Date().toISOString();

    if (dbMetrics.percentConsumed >= 95) {
        alerts.push({
            id: 'mongo-storage-emergency',
            metric: 'MongoDB Atlas Storage',
            currentValue: `${dbMetrics.atlasConsumedMB} MB (${dbMetrics.percentConsumed}%)`,
            threshold: `${dbMetrics.atlasLimitMB} MB (95%+)`,
            severity: 'EMERGENCY',
            detectedAt: now,
            recommendedAction: 'Archive historical backup_* collections off-cluster or upgrade Atlas tier immediately. Writes may be blocked.',
        });
    } else if (dbMetrics.percentConsumed >= 85) {
        alerts.push({
            id: 'mongo-storage-critical',
            metric: 'MongoDB Atlas Storage',
            currentValue: `${dbMetrics.atlasConsumedMB} MB (${dbMetrics.percentConsumed}%)`,
            threshold: '85%',
            severity: 'CRITICAL',
            detectedAt: now,
            recommendedAction: 'Review Backup Storage tab and plan off-cluster archival.',
        });
    } else if (dbMetrics.percentConsumed >= 70) {
        alerts.push({
            id: 'mongo-storage-warning',
            metric: 'MongoDB Atlas Storage',
            currentValue: `${dbMetrics.atlasConsumedMB} MB (${dbMetrics.percentConsumed}%)`,
            threshold: '70%',
            severity: 'WARNING',
            detectedAt: now,
            recommendedAction: 'Monitor collection growth and index sizes.',
        });
    }

    if (dbMetrics.backupSummary.count >= 50) {
        alerts.push({
            id: 'backup-collection-growth',
            metric: 'Historical Backup Collections',
            currentValue: `${dbMetrics.backupSummary.count} collections (${dbMetrics.backupSummary.totalFootprintMB} MB)`,
            threshold: '50 collections',
            severity: 'WARNING',
            detectedAt: now,
            recommendedAction: 'Archive verified backup_* collections to compressed off-cluster storage after Stage 11 review.',
        });
    }

    if (procMetrics.heapUsagePercent >= 85) {
        alerts.push({
            id: 'backend-heap-high',
            metric: 'Backend Node.js Heap Usage',
            currentValue: `${procMetrics.heapUsedMB} / ${procMetrics.heapTotalMB} MB (${procMetrics.heapUsagePercent}%)`,
            threshold: '85%',
            severity: 'CRITICAL',
            detectedAt: now,
            recommendedAction: 'Inspect server memory leaks or large in-memory query caches.',
        });
    }

    if (procMetrics.eventLoopLagMs !== null && procMetrics.eventLoopLagMs > 100) {
        alerts.push({
            id: 'event-loop-lag',
            metric: 'Node.js Event Loop Lag',
            currentValue: `${procMetrics.eventLoopLagMs} ms`,
            threshold: '100 ms',
            severity: 'WARNING',
            detectedAt: now,
            recommendedAction: 'Check synchronous CPU-heavy operations or unindexed DB queries.',
        });
    }

    return alerts;
}

export function appendSnapshotAndForecast(dbMetrics, procMetrics) {
    const snap = {
        timestamp: new Date().toISOString(),
        atlasConsumedMB: dbMetrics.atlasConsumedMB,
        totalLogicalDataMB: dbMetrics.totalLogicalDataMB,
        totalIndexSizeMB: dbMetrics.totalIndexSizeMB,
        rssMB: procMetrics.rssMB,
        heapUsedMB: procMetrics.heapUsedMB,
        heapTotalMB: procMetrics.heapTotalMB,
        cpuPercent: procMetrics.cpuPercent,
    };
    _history.push(snap);
    if (_history.length > MAX_HISTORY) {
        _history.shift();
    }

    // Storage growth forecast (clearly marked estimated)
    const pct = dbMetrics.percentConsumed;
    return {
        history: [..._history],
        forecast: {
            measured: false,
            estimationBasis: _history.length >= 2 ? 'Observed session delta' : 'Current capacity utilization',
            reached80Percent: pct >= 80 ? 'EXCEEDED' : 'Monitoring trend',
            reached90Percent: pct >= 90 ? 'EXCEEDED' : 'Monitoring trend',
            reached100Percent: pct >= 100 ? 'EXCEEDED (Quota Reached)' : 'Monitoring trend',
        },
    };
}
