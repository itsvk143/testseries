import { ObjectId } from 'mongodb';
import crypto from 'node:crypto';

export const BATCH_SIZE_STEPS = [500, 750, 1000, 1500, 2000, 3000, 4000, 5000];
export const MIN_BATCH_SIZE = 500;
export const MAX_BATCH_SIZE = 5000;
export const JOBS_COLLECTION = 'latexAuditJobs';
export const AUDIT_LOGS_COLLECTION = 'latexRepairAuditLogs';

const LATEX_CMDS = 'sqrt|vec|hat|bar|dot|ddot|tilde|overline|underline|mathbf|mathrm|mathit';

/**
 * Pure idempotent LaTeX detection and repair for a single question document.
 * Preserves existing rules: \command(expr) -> \command{expr} and wrapping
 * bare LaTeX-command options in $$...$$.
 */
export function computeLatexRepair(q) {
    let needsUpdate = false;
    const beforeOptions = Array.isArray(q.options) ? q.options : null;
    let newOptions = q.options;

    if (Array.isArray(q.options)) {
        newOptions = q.options.map((opt) => {
            if (typeof opt !== 'string') return opt;
            let text = opt;

            const re = new RegExp(`\\\\(${LATEX_CMDS})\\(([^)]+)\\)`, 'g');
            text = text.replace(re, (m, cmd, content) => `\\${cmd}{${content}}`);

            if (!text.includes('$') && /^\\[a-zA-Z]/.test(text.trim())) {
                text = `$$${text.trim()}$$`;
            }

            if (text !== opt) {
                needsUpdate = true;
                return text;
            }
            return opt;
        });
    }

    const beforeQuestion = q.question || '';
    let newQuestionText = beforeQuestion;
    const reQ = new RegExp(`\\\\(${LATEX_CMDS})\\(([^)]+)\\)`, 'g');
    const fixedText = newQuestionText.replace(reQ, (m, cmd, content) => `\\${cmd}{${content}}`);

    if (fixedText !== newQuestionText) {
        needsUpdate = true;
        newQuestionText = fixedText;
    }

    return {
        needsUpdate,
        before: { options: beforeOptions, question: beforeQuestion },
        after: { options: newOptions, question: newQuestionText },
    };
}

/**
 * Classify MongoDB / runtime errors as transient (retryable) or permanent.
 */
export function isTransientError(err) {
    if (!err) return false;
    const transientCodes = new Set([6, 7, 89, 91, 189, 262, 9001, 10107, 11600, 11602, 13435, 13436]);
    if (transientCodes.has(err.code)) return true;
    const msg = String(err.message || '').toLowerCase();
    return (
        msg.includes('timeout') ||
        msg.includes('timed out') ||
        msg.includes('econnreset') ||
        msg.includes('network') ||
        msg.includes('topology') ||
        msg.includes('socket') ||
        msg.includes('pool')
    );
}

/**
 * Execute an async operation with bounded exponential backoff + jitter on transient errors.
 */
export async function withTransientRetry(fn, { maxRetries = 3, baseDelayMs = 100 } = {}) {
    let attempt = 0;
    let retriesUsed = 0;
    while (true) {
        try {
            const result = await fn();
            return { result, retriesUsed };
        } catch (err) {
            if (!isTransientError(err) || attempt >= maxRetries) {
                err.retriesUsed = retriesUsed;
                throw err;
            }
            attempt++;
            retriesUsed++;
            const jitter = Math.floor(Math.random() * 50);
            const delay = Math.min(2000, baseDelayMs * Math.pow(2, attempt - 1)) + jitter;
            await new Promise((r) => setTimeout(r, delay));
        }
    }
}

/**
 * Adaptive batch-size adjuster between 500 and 5,000.
 * Requires >= 2 consecutive healthy batches to step up; steps down immediately on pressure.
 */
export function adjustBatchSize(currentSize, metrics, consecutiveHealthyCount) {
    const idx = BATCH_SIZE_STEPS.indexOf(currentSize);
    const currentIdx = idx === -1 ? 0 : idx;

    const highLatency = (metrics.queryLatencyMs || 0) > 2500 || (metrics.writeLatencyMs || 0) > 2500;
    const memoryPressure = (metrics.heapUsedMB || 0) > 512;
    const hadPressureOrErrors = highLatency || memoryPressure || (metrics.retries || 0) > 0 || (metrics.failed || 0) > 0;

    if (hadPressureOrErrors) {
        const nextIdx = Math.max(0, currentIdx - (highLatency || memoryPressure ? 2 : 1));
        return {
            nextBatchSize: BATCH_SIZE_STEPS[nextIdx],
            nextConsecutiveHealthy: 0,
            reason: highLatency ? 'HIGH_LATENCY_STEP_DOWN' : memoryPressure ? 'MEMORY_PRESSURE_STEP_DOWN' : 'ERROR_RETRY_STEP_DOWN',
        };
    }

    const nextHealthy = consecutiveHealthyCount + 1;
    if (nextHealthy >= 2 && currentIdx < BATCH_SIZE_STEPS.length - 1) {
        return {
            nextBatchSize: BATCH_SIZE_STEPS[currentIdx + 1],
            nextConsecutiveHealthy: 0,
            reason: 'HEALTHY_STEP_UP',
        };
    }

    return {
        nextBatchSize: BATCH_SIZE_STEPS[currentIdx],
        nextConsecutiveHealthy: nextHealthy,
        reason: 'STEADY',
    };
}

/**
 * Run or resume an adaptive batch LaTeX audit/repair job across ALL eligible questions.
 * No artificial total-record cap.
 */
export async function runAdaptiveLatexJob(db, options = {}) {
    const {
        jobId: resumeJobId = null,
        dryRun = true,
        batchDelayMs = 50,
        maxBatchesThisRun = Infinity, // Optional slice limit for testing/stepwise runs; Infinity = run to completion
        simulatedPressureHook = null,
        collectionName = 'questionBank',
    } = options;

    const qCol = db.collection(collectionName);
    const jobsCol = db.collection(JOBS_COLLECTION);
    const auditCol = db.collection(AUDIT_LOGS_COLLECTION);

    // Prevent concurrent RUNNING jobs
    const activeJob = await jobsCol.findOne({ status: 'RUNNING', ...(resumeJobId ? { jobId: { $ne: resumeJobId } } : {}) });
    if (activeJob) {
        const err = new Error(`Another LaTeX audit job (${activeJob.jobId}) is currently RUNNING.`);
        err.statusCode = 409;
        throw err;
    }

    let job;
    if (resumeJobId) {
        job = await jobsCol.findOne({ jobId: resumeJobId });
        if (!job) {
            const err = new Error(`Job ${resumeJobId} not found.`);
            err.statusCode = 404;
            throw err;
        }
        if (job.status === 'COMPLETED') {
            return job;
        }
    } else {
        const newestString = await qCol.find({ _id: { $type: 'string' } }, { projection: { _id: 1 } }).sort({ _id: -1 }).limit(1).toArray();
        const newestObjectId = await qCol.find({ _id: { $type: 'objectId' } }, { projection: { _id: 1 } }).sort({ _id: -1 }).limit(1).toArray();
        const highWaterMarks = {
            string: newestString[0]?._id ?? null,
            objectId: newestObjectId[0]?._id ?? null,
        };
        const totalEligible =
            (highWaterMarks.string !== null ? await qCol.countDocuments({ _id: { $type: 'string', $lte: highWaterMarks.string } }) : 0) +
            (highWaterMarks.objectId !== null ? await qCol.countDocuments({ _id: { $type: 'objectId', $lte: highWaterMarks.objectId } }) : 0);

        const initialPhase = highWaterMarks.string !== null ? 'string' : 'objectId';

        job = {
            jobId: `latex_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
            status: 'PENDING',
            dryRun,
            collectionName,
            highWaterMarks,
            highWaterMarkId: highWaterMarks.objectId ?? highWaterMarks.string,
            currentPhase: initialPhase,
            lastProcessedByPhase: { string: null, objectId: null },
            lastProcessedId: null,
            currentBatchSize: MIN_BATCH_SIZE,
            consecutiveHealthyBatches: 0,
            batchNumber: 0,
            totalEligible,
            totalScanned: 0,
            totalProcessed: 0,
            totalRepaired: 0,
            totalUnchanged: 0,
            totalFailed: 0,
            failedRecordIds: [],
            skippedOrExcludedCount: 0,
            batchMetrics: [],
            errorDetails: [],
            reconciliation: null,
            createdAt: new Date(),
            lastCheckpointAt: null,
            completedAt: null,
        };
        await jobsCol.insertOne(job);
    }

    await jobsCol.updateOne({ jobId: job.jobId }, { $set: { status: 'RUNNING', updatedAt: new Date() } });
    job.status = 'RUNNING';

    let batchesExecutedThisRun = 0;

    try {
        while (batchesExecutedThisRun < maxBatchesThisRun && (job.highWaterMarks?.string !== null || job.highWaterMarks?.objectId !== null)) {
            // Check for external pause/cancel
            const latestState = await jobsCol.findOne({ jobId: job.jobId }, { projection: { status: 1 } });
            if (latestState?.status === 'CANCELLED' || latestState?.status === 'PAUSED') {
                job.status = latestState.status;
                return job;
            }

            const phase = job.currentPhase || 'objectId';
            const phaseHwm = job.highWaterMarks?.[phase] ?? null;
            if (phaseHwm === null) {
                if (phase === 'string' && job.highWaterMarks?.objectId !== null) {
                    job.currentPhase = 'objectId';
                    continue;
                }
                break;
            }

            const batchStart = performance.now();
            const batchNum = job.batchNumber + 1;
            const lastInPhase = job.lastProcessedByPhase?.[phase] ?? null;
            const filter = {
                _id: {
                    $type: phase,
                    ...(lastInPhase !== null ? { $gt: lastInPhase } : {}),
                    $lte: phaseHwm,
                },
            };

            const qStart = performance.now();
            const { result: batchDocs, retriesUsed: queryRetries } = await withTransientRetry(() =>
                qCol
                    .find(filter, { projection: { _id: 1, options: 1, question: 1, updatedAt: 1 } })
                    .sort({ _id: 1 })
                    .limit(job.currentBatchSize)
                    .toArray()
            );
            const queryLatencyMs = Number((performance.now() - qStart).toFixed(2));

            if (batchDocs.length === 0) {
                if (phase === 'string' && job.highWaterMarks?.objectId !== null) {
                    job.currentPhase = 'objectId';
                    await jobsCol.updateOne({ jobId: job.jobId }, { $set: { currentPhase: 'objectId', updatedAt: new Date() } });
                    continue;
                }
                break; // All phases exhausted!
            }

            let batchRepaired = 0;
            let batchUnchanged = 0;
            let batchFailed = 0;
            let writeRetries = 0;
            const batchAuditLogs = [];
            const wStart = performance.now();

            for (const doc of batchDocs) {
                try {
                    const repair = computeLatexRepair(doc);
                    if (!repair.needsUpdate) {
                        batchUnchanged++;
                        continue;
                    }

                    if (!job.dryRun) {
                        const { result: updRes, retriesUsed } = await withTransientRetry(() =>
                            qCol.updateOne(
                                { _id: doc._id, updatedAt: doc.updatedAt },
                                {
                                    $set: {
                                        options: repair.after.options,
                                        question: repair.after.question,
                                        updatedAt: new Date(),
                                    },
                                }
                            )
                        );
                        writeRetries += retriesUsed;

                        if (updRes.matchedCount === 0) {
                            // Concurrent edit detected — do not overwrite silently; record for review
                            batchFailed++;
                            job.failedRecordIds.push({
                                _id: doc._id,
                                reason: 'CONCURRENT_EDIT_CONFLICT',
                                permanent: true,
                            });
                            continue;
                        }

                        batchAuditLogs.push({
                            jobId: job.jobId,
                            questionId: doc._id,
                            before: repair.before,
                            after: repair.after,
                            repairedAt: new Date(),
                        });
                    }
                    batchRepaired++;
                } catch (recErr) {
                    batchFailed++;
                    job.failedRecordIds.push({
                        _id: doc._id,
                        reason: recErr.message,
                        permanent: !isTransientError(recErr),
                    });
                    job.errorDetails.push({
                        batchNumber: batchNum,
                        questionId: String(doc._id),
                        message: recErr.message,
                        at: new Date(),
                    });
                }
            }

            if (batchAuditLogs.length > 0) {
                await auditCol.insertMany(batchAuditLogs, { ordered: false }).catch(() => {});
            }

            const writeLatencyMs = Number((performance.now() - wStart).toFixed(2));
            const heapUsedMB = Number((process.memoryUsage().heapUsed / (1024 * 1024)).toFixed(2));
            const durationMs = Number((performance.now() - batchStart).toFixed(2));

            const sim = simulatedPressureHook ? simulatedPressureHook(batchNum, job.currentBatchSize) : {};
            const metric = {
                batchNumber: batchNum,
                batchSize: job.currentBatchSize,
                recordsFetched: batchDocs.length,
                repaired: batchRepaired,
                unchanged: batchUnchanged,
                failed: batchFailed,
                queryLatencyMs: sim.queryLatencyMs ?? queryLatencyMs,
                writeLatencyMs: sim.writeLatencyMs ?? writeLatencyMs,
                heapUsedMB: sim.heapUsedMB ?? heapUsedMB,
                durationMs,
                retries: (sim.retries ?? 0) + queryRetries + writeRetries,
                timestamp: new Date(),
            };

            const adj = adjustBatchSize(job.currentBatchSize, metric, job.consecutiveHealthyBatches);

            job.batchNumber = batchNum;
            job.lastProcessedId = batchDocs[batchDocs.length - 1]._id;
            if (!job.lastProcessedByPhase) job.lastProcessedByPhase = { string: null, objectId: null };
            job.lastProcessedByPhase[phase] = job.lastProcessedId;
            job.totalScanned += batchDocs.length;
            job.totalRepaired += batchRepaired;
            job.totalUnchanged += batchUnchanged;
            job.totalProcessed += batchRepaired + batchUnchanged;
            job.totalFailed += batchFailed;
            job.currentBatchSize = adj.nextBatchSize;
            job.consecutiveHealthyBatches = adj.nextConsecutiveHealthy;
            job.lastCheckpointAt = new Date();
            metric.nextBatchSize = adj.nextBatchSize;
            metric.adjustmentReason = adj.reason;

            job.batchMetrics.push(metric);
            if (job.batchMetrics.length > 200) {
                job.batchMetrics = job.batchMetrics.slice(-200);
            }

            // Durable checkpoint after every batch
            await jobsCol.updateOne(
                { jobId: job.jobId },
                {
                    $set: {
                        batchNumber: job.batchNumber,
                        currentPhase: job.currentPhase,
                        lastProcessedByPhase: job.lastProcessedByPhase,
                        lastProcessedId: job.lastProcessedId,
                        totalScanned: job.totalScanned,
                        totalProcessed: job.totalProcessed,
                        totalRepaired: job.totalRepaired,
                        totalUnchanged: job.totalUnchanged,
                        totalFailed: job.totalFailed,
                        failedRecordIds: job.failedRecordIds.slice(-1000),
                        currentBatchSize: job.currentBatchSize,
                        consecutiveHealthyBatches: job.consecutiveHealthyBatches,
                        lastCheckpointAt: job.lastCheckpointAt,
                        batchMetrics: job.batchMetrics,
                        errorDetails: job.errorDetails.slice(-200),
                        updatedAt: new Date(),
                    },
                }
            );

            batchesExecutedThisRun++;

            if (batchDelayMs > 0 && batchesExecutedThisRun < maxBatchesThisRun) {
                await new Promise((r) => setTimeout(r, batchDelayMs));
            }
        }

        // Check if cursor actually exhausted vs paused by maxBatchesThisRun
        const remStr = job.highWaterMarks?.string !== null
            ? await qCol.countDocuments({
                  _id: {
                      $type: 'string',
                      ...(job.lastProcessedByPhase?.string !== null ? { $gt: job.lastProcessedByPhase.string } : {}),
                      $lte: job.highWaterMarks.string,
                  },
              })
            : 0;
        const remObj = job.highWaterMarks?.objectId !== null
            ? await qCol.countDocuments({
                  _id: {
                      $type: 'objectId',
                      ...(job.lastProcessedByPhase?.objectId !== null ? { $gt: job.lastProcessedByPhase.objectId } : {}),
                      $lte: job.highWaterMarks.objectId,
                  },
              })
            : 0;
        const remainingCount = remStr + remObj;

        if (remainingCount > 0) {
            job.status = 'PAUSED';
            await jobsCol.updateOne({ jobId: job.jobId }, { $set: { status: 'PAUSED', updatedAt: new Date() } });
            return job;
        }

        // Final reconciliation
        const processedSumOk = job.totalProcessed === job.totalRepaired + job.totalUnchanged;
        const totalAccountedOk = job.totalEligible === job.totalProcessed + job.totalFailed;
        const reconciliationPass = processedSumOk && totalAccountedOk;

        job.reconciliation = {
            status: reconciliationPass ? 'PASS' : 'INCOMPLETE',
            totalEligible: job.totalEligible,
            totalProcessed: job.totalProcessed,
            totalRepaired: job.totalRepaired,
            totalUnchanged: job.totalUnchanged,
            totalFailed: job.totalFailed,
            processedSumOk,
            totalAccountedOk,
            verifiedAt: new Date(),
        };

        job.status = reconciliationPass ? 'COMPLETED' : 'FAILED';
        job.completedAt = new Date();

        await jobsCol.updateOne(
            { jobId: job.jobId },
            {
                $set: {
                    status: job.status,
                    reconciliation: job.reconciliation,
                    completedAt: job.completedAt,
                    updatedAt: new Date(),
                },
            }
        );

        return job;
    } catch (err) {
        job.status = 'FAILED';
        job.errorDetails.push({ message: err.message, permanent: !isTransientError(err), at: new Date() });
        await jobsCol.updateOne(
            { jobId: job.jobId },
            { $set: { status: 'FAILED', errorDetails: job.errorDetails.slice(-200), updatedAt: new Date() } }
        );
        throw err;
    }
}

/**
 * Retry only the failed records recorded on a job without reprocessing successful records.
 */
export async function retryFailedLatexRecords(db, jobId, { dryRun = true, collectionName = 'questionBank' } = {}) {
    const jobsCol = db.collection(JOBS_COLLECTION);
    const qCol = db.collection(collectionName);
    const auditCol = db.collection(AUDIT_LOGS_COLLECTION);

    const job = await jobsCol.findOne({ jobId });
    if (!job) {
        const err = new Error(`Job ${jobId} not found.`);
        err.statusCode = 404;
        throw err;
    }

    const pendingFailures = job.failedRecordIds || [];
    if (pendingFailures.length === 0) {
        return { jobId, retried: 0, repaired: 0, unchanged: 0, remainingFailed: 0 };
    }

    const stillFailed = [];
    let retriedRepaired = 0;
    let retriedUnchanged = 0;

    for (const item of pendingFailures) {
        const idObj = item._id instanceof ObjectId
            ? item._id
            : (typeof item._id === 'string' && ObjectId.isValid(item._id) && item._id.length === 24)
            ? new ObjectId(item._id)
            : item._id;
        const doc = await qCol.findOne({ _id: idObj }, { projection: { _id: 1, options: 1, question: 1, updatedAt: 1 } });
        if (!doc) {
            stillFailed.push({ ...item, reason: 'RECORD_NOT_FOUND', permanent: true });
            continue;
        }
        try {
            const repair = computeLatexRepair(doc);
            if (!repair.needsUpdate) {
                retriedUnchanged++;
                continue;
            }
            if (!dryRun) {
                await withTransientRetry(() =>
                    qCol.updateOne(
                        { _id: doc._id, updatedAt: doc.updatedAt },
                        { $set: { options: repair.after.options, question: repair.after.question, updatedAt: new Date() } }
                    )
                );
                await auditCol.insertOne({
                    jobId,
                    questionId: doc._id,
                    before: repair.before,
                    after: repair.after,
                    repairedAt: new Date(),
                    isRetry: true,
                });
            }
            retriedRepaired++;
        } catch (err) {
            stillFailed.push({ _id: doc._id, reason: err.message, permanent: !isTransientError(err) });
        }
    }

    const resolvedCount = retriedRepaired + retriedUnchanged;
    const newTotalRepaired = job.totalRepaired + retriedRepaired;
    const newTotalUnchanged = job.totalUnchanged + retriedUnchanged;
    const newTotalProcessed = newTotalRepaired + newTotalUnchanged;
    const newTotalFailed = stillFailed.length;

    await jobsCol.updateOne(
        { jobId },
        {
            $set: {
                failedRecordIds: stillFailed,
                totalRepaired: newTotalRepaired,
                totalUnchanged: newTotalUnchanged,
                totalProcessed: newTotalProcessed,
                totalFailed: newTotalFailed,
                status: newTotalFailed === 0 && newTotalProcessed === job.totalEligible ? 'COMPLETED' : job.status,
                updatedAt: new Date(),
            },
        }
    );

    return { jobId, retried: pendingFailures.length, repaired: retriedRepaired, unchanged: retriedUnchanged, remainingFailed: stillFailed.length, resolvedCount };
}
