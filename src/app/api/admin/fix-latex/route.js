import clientPromise from '@/lib/mongodb';
import { auth } from '@/lib/auth';
import { formatQuestionToLegacy } from '@/lib/questionFormatter';
import {
    JOBS_COLLECTION,
    runAdaptiveLatexJob,
    retryFailedLatexRecords,
} from '@/lib/latexBatchProcessor';

function formatJobProgress(job) {
    const remainingQuestions = Math.max(0, (job.totalEligible || 0) - (job.totalScanned || 0));
    const elapsedSec = job.createdAt
        ? Math.max(0.001, ((job.completedAt || job.lastCheckpointAt || new Date()) - new Date(job.createdAt)) / 1000)
        : 0;
    return {
        jobId: job.jobId,
        status: job.status,
        dryRun: job.dryRun,
        totalEligible: job.totalEligible,
        totalScanned: job.totalScanned,
        totalProcessed: job.totalProcessed,
        totalRepaired: job.totalRepaired,
        totalUnchanged: job.totalUnchanged,
        totalFailed: job.totalFailed,
        remainingQuestions,
        currentBatchSize: job.currentBatchSize,
        batchNumber: job.batchNumber,
        processingSpeedDocsPerSec: elapsedSec > 0 ? Number((job.totalScanned / elapsedSec).toFixed(2)) : 0,
        lastCheckpoint: job.lastCheckpointAt,
        lastProcessedId: job.lastProcessedId ? String(job.lastProcessedId) : null,
        reconciliation: job.reconciliation || null,
        recentBatchMetrics: (job.batchMetrics || []).slice(-10),
        errorDetails: (job.errorDetails || []).slice(-20),
    };
}

// GET: Job progress reporting (?jobId=... or ?mode=jobs) OR legacy raw option debug (?testId=...)
export async function GET(request) {
    try {
        const session = await auth();
        if (!session?.user?.isAdmin) {
            return Response.json({ error: 'Unauthorized' }, { status: 403 });
        }

        const { searchParams } = new URL(request.url);
        const jobId = searchParams.get('jobId');
        const mode = searchParams.get('mode');

        const client = await clientPromise;
        const db = client.db('testseries');

        if (jobId) {
            const job = await db.collection(JOBS_COLLECTION).findOne({ jobId });
            if (!job) {
                return Response.json({ error: 'Job not found' }, { status: 404 });
            }
            return Response.json(formatJobProgress(job));
        }

        if (mode === 'jobs') {
            const jobs = await db.collection(JOBS_COLLECTION)
                .find({}, { projection: { batchMetrics: 0, failedRecordIds: 0 } })
                .sort({ createdAt: -1 })
                .limit(20)
                .toArray();
            return Response.json({ jobs: jobs.map(formatJobProgress) });
        }

        const testId = searchParams.get('testId') || 'neet-CHAPTER-Physics-Physics-and-Measurement-11';
        const testPaper = await db.collection('testPapers').findOne({ testId });
        if (!testPaper || !testPaper.questions) {
            return Response.json({ error: 'Test paper not found' });
        }

        const questionIds = testPaper.questions;
        const questions = await db.collection('questionBank')
            .find({ _id: { $in: questionIds } })
            .toArray();

        const questionsMap = new Map(questions.map(q => [q._id.toString(), q]));
        const orderedQuestions = questionIds
            .map((id, index) => {
                const q = questionsMap.get(id.toString());
                if (!q) return null;
                return formatQuestionToLegacy(q, index + 1);
            })
            .filter(Boolean);

        const result = orderedQuestions.map(q => ({
            id: q.id,
            text: (q.text || '').substring(0, 80),
            options: q.options?.map(o => ({ id: o.id, rawText: o.text }))
        }));

        return Response.json({ total: orderedQuestions.length, testId, questions: result });
    } catch (e) {
        return Response.json({ error: e.message }, { status: 500 });
    }
}

// POST: Adaptive cursor-based batch LaTeX audit & repair (no artificial total-record limit)
export async function POST(request) {
    try {
        const session = await auth();
        if (!session?.user?.isAdmin) {
            return Response.json({ error: 'Unauthorized' }, { status: 403 });
        }

        const body = await request.json().catch(() => ({}));
        const {
            action = 'start',
            jobId = null,
            dryRun = true,
            confirmProductionRepair = false,
            batchDelayMs = 50,
            maxBatchesThisRun = Infinity,
        } = body;

        if (!dryRun && !confirmProductionRepair && (action === 'start' || action === 'resume' || action === 'retry_failed')) {
            return Response.json(
                { error: 'Explicit confirmProductionRepair: true is required to write repairs to questionBank.' },
                { status: 400 }
            );
        }

        const client = await clientPromise;
        const db = client.db('testseries');

        if (action === 'pause' || action === 'cancel') {
            if (!jobId) return Response.json({ error: 'jobId is required' }, { status: 400 });
            const nextStatus = action === 'pause' ? 'PAUSED' : 'CANCELLED';
            const res = await db.collection(JOBS_COLLECTION).findOneAndUpdate(
                { jobId },
                { $set: { status: nextStatus, updatedAt: new Date() } },
                { returnDocument: 'after' }
            );
            if (!res) return Response.json({ error: 'Job not found' }, { status: 404 });
            return Response.json({ success: true, ...formatJobProgress(res) });
        }

        if (action === 'retry_failed') {
            if (!jobId) return Response.json({ error: 'jobId is required' }, { status: 400 });
            const retryRes = await retryFailedLatexRecords(db, jobId, { dryRun });
            return Response.json({ success: true, ...retryRes });
        }

        const job = await runAdaptiveLatexJob(db, {
            jobId: action === 'resume' ? jobId : null,
            dryRun,
            batchDelayMs: Math.max(0, Math.min(5000, Number(batchDelayMs) || 50)),
            maxBatchesThisRun: Number.isFinite(Number(maxBatchesThisRun)) ? Number(maxBatchesThisRun) : Infinity,
        });

        return Response.json({
            success: job.status === 'COMPLETED' || job.status === 'PAUSED',
            message: `LaTeX adaptive batch job ${job.jobId} is ${job.status} (repaired: ${job.totalRepaired}, scanned: ${job.totalScanned}/${job.totalEligible})`,
            fixed: job.totalRepaired,
            ...formatJobProgress(job),
        });
    } catch (e) {
        const status = e.statusCode || 500;
        return Response.json({ error: e.message }, { status });
    }
}
