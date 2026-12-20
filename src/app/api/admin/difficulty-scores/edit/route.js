import { ObjectId } from 'mongodb';
import clientPromise from '@/lib/mongodb';
import { auth } from '@/lib/auth';
import {
    parseScoreStatus,
    validateEditableDifficultyScore,
    validateScoreEditReason,
} from '@/lib/difficultyScore';
import { invalidateDifficultyScoreCache } from '@/lib/difficultyScoreCache';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store, private' };
const AUDIT_COLLECTION = 'difficultyScoreAuditLog';

// Strict allowlist of request keys to prevent mass assignment
const ALLOWED_PATCH_KEYS = new Set([
    'questionId',
    'newScore',
    'reason',
    'hasExpectedPreviousScore',
    'expectedPreviousScore',
    'expectedPreviousDifficulty',
]);

function buildIdCandidates(rawId) {
    const str = String(rawId || '').trim();
    const candidates = [];
    if (!str) return candidates;
    if (ObjectId.isValid(str) && /^[a-f\d]{24}$/i.test(str)) {
        candidates.push(new ObjectId(str));
    }
    candidates.push(str);
    return candidates;
}

function buildPreviousScoreClause(hasExpected, expectedScore) {
    if (!hasExpected) return {};
    if (expectedScore === undefined || expectedScore === null || expectedScore === '') {
        return {
            $or: [
                { difficultyScore: { $exists: false } },
                { difficultyScore: null },
                { difficultyScore: '' },
            ],
        };
    }
    return { difficultyScore: expectedScore };
}

function buildPreviousDifficultyClause(hasExpected, expectedDifficulty) {
    if (!hasExpected) return {};
    if (expectedDifficulty === undefined || expectedDifficulty === null || expectedDifficulty === '') {
        return {
            $or: [
                { difficulty: { $exists: false } },
                { difficulty: null },
                { difficulty: '' },
            ],
        };
    }
    return { difficulty: expectedDifficulty };
}

function extractRequestSource(request) {
    const forwardedFor = request.headers.get('x-forwarded-for');
    const ip = forwardedFor ? forwardedFor.split(',')[0].trim() : (request.headers.get('x-real-ip') || null);
    const userAgent = request.headers.get('user-agent') || null;
    const origin = request.headers.get('origin') || request.headers.get('referer') || null;
    return {
        ip: ip ? ip.slice(0, 64) : null,
        userAgent: userAgent ? userAgent.slice(0, 240) : null,
        referer: origin ? origin.slice(0, 240) : null,
        channel: 'admin-question-bank-explorer',
    };
}

function getAuthenticatedAdminActor(session) {
    const email = session?.user?.email ? String(session.user.email).trim().toLowerCase() : null;
    const adminId = session?.user?.id || email || 'unknown-admin';
    return {
        adminId: String(adminId),
        adminEmail: email,
        adminName: session?.user?.name ? String(session.user.name).trim() : null,
    };
}

/**
 * GET /api/admin/difficulty-scores/edit?questionId=<id>
 * Admin-only immutable audit history viewer for difficulty score modifications.
 */
export async function GET(request) {
    try {
        const session = await auth();
        if (!session?.user?.isAdmin) {
            return Response.json(
                { error: 'Unauthorized. Admin access required.' },
                { status: 403, headers: NO_STORE_HEADERS }
            );
        }

        const { searchParams } = new URL(request.url);
        const questionId = (searchParams.get('questionId') || '').trim();
        const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '50', 10) || 50));

        if (!questionId) {
            return Response.json(
                { error: 'questionId query parameter is required.' },
                { status: 400, headers: NO_STORE_HEADERS }
            );
        }

        const client = await clientPromise;
        const db = client.db();

        const entries = await db.collection(AUDIT_COLLECTION)
            .find({ questionId })
            .sort({ modifiedAt: -1, _id: -1 })
            .limit(limit)
            .toArray();

        return Response.json(
            {
                questionId,
                total: entries.length,
                history: entries.map((e) => ({
                    id: String(e._id),
                    questionId: e.questionId,
                    previousScore: e.previousScore ?? null,
                    newScore: e.newScore,
                    previousClassification: e.previousClassification ?? null,
                    newClassification: e.newClassification,
                    adminId: e.adminId || null,
                    adminEmail: e.adminEmail || null,
                    adminName: e.adminName || null,
                    modifiedAt: e.modifiedAt ? new Date(e.modifiedAt).toISOString() : null,
                    reason: e.reason || '',
                    source: e.source || null,
                })),
            },
            { headers: NO_STORE_HEADERS }
        );
    } catch (err) {
        console.error('[admin/difficulty-scores/edit GET] Error:', err);
        return Response.json(
            { error: 'Failed to load score modification history.' },
            { status: 500, headers: NO_STORE_HEADERS }
        );
    }
}

/**
 * PATCH /api/admin/difficulty-scores/edit
 * Admin-only atomic single-question difficulty score editor with:
 * - Strict RBAC auth guard
 * - Mass-assignment allowlist (no bulk edits, no arbitrary field writes)
 * - Strict numeric validation (1.00–5.00, max 2 decimal places)
 * - Mandatory reason validation
 * - Automatic canonical classification sync via expectedDifficultyFromScore()
 * - Optimistic concurrency control (409 Conflict if changed by another admin)
 * - MongoDB ACID transaction updating ONLY difficultyScore + difficulty and appending immutable audit entry
 */
export async function PATCH(request) {
    let mongoSession = null;
    try {
        const session = await auth();
        if (!session?.user?.isAdmin) {
            return Response.json(
                { error: 'Unauthorized. Admin access required.' },
                { status: 403, headers: NO_STORE_HEADERS }
            );
        }

        let body;
        try {
            body = await request.json();
        } catch {
            return Response.json(
                { error: 'Invalid JSON request body.' },
                { status: 400, headers: NO_STORE_HEADERS }
            );
        }

        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            return Response.json(
                { error: 'Single-question object payload required. Bulk modification is not permitted.' },
                { status: 400, headers: NO_STORE_HEADERS }
            );
        }

        // Reject any unexpected keys to prevent mass assignment / arbitrary field edits
        const unexpectedKeys = Object.keys(body).filter((k) => !ALLOWED_PATCH_KEYS.has(k));
        if (unexpectedKeys.length > 0) {
            return Response.json(
                { error: `Unexpected field(s) rejected: ${unexpectedKeys.join(', ')}` },
                { status: 400, headers: NO_STORE_HEADERS }
            );
        }

        const questionIdRaw = typeof body.questionId === 'string' ? body.questionId.trim() : '';
        if (!questionIdRaw) {
            return Response.json(
                { error: 'questionId is required.' },
                { status: 400, headers: NO_STORE_HEADERS }
            );
        }

        const scoreCheck = validateEditableDifficultyScore(body.newScore);
        if (!scoreCheck.ok) {
            return Response.json(
                { error: scoreCheck.error },
                { status: 400, headers: NO_STORE_HEADERS }
            );
        }

        const reasonCheck = validateScoreEditReason(body.reason);
        if (!reasonCheck.ok) {
            return Response.json(
                { error: reasonCheck.error },
                { status: 400, headers: NO_STORE_HEADERS }
            );
        }

        const candidates = buildIdCandidates(questionIdRaw);
        const client = await clientPromise;
        const db = client.db();
        const col = db.collection('questionBank');
        const auditCol = db.collection(AUDIT_COLLECTION);

        const actor = getAuthenticatedAdminActor(session);
        const source = extractRequestSource(request);
        const hasExpectedPrevScore = body.hasExpectedPreviousScore === true || Object.prototype.hasOwnProperty.call(body, 'expectedPreviousScore');
        const hasExpectedPrevDiff = Object.prototype.hasOwnProperty.call(body, 'expectedPreviousDifficulty');

        // Execute atomic update + immutable audit log insert inside a MongoDB transaction
        mongoSession = client.startSession();
        let txResult = null;

        await mongoSession.withTransaction(async () => {
            const currentDoc = await col.findOne(
                { _id: { $in: candidates } },
                {
                    projection: { _id: 1, difficultyScore: 1, difficulty: 1 },
                    session: mongoSession,
                }
            );

            if (!currentDoc) {
                txResult = { status: 404, payload: { error: 'Question not found.' } };
                return;
            }

            const prevScore = Object.prototype.hasOwnProperty.call(currentDoc, 'difficultyScore')
                ? (currentDoc.difficultyScore ?? null)
                : null;
            const prevDiff = Object.prototype.hasOwnProperty.call(currentDoc, 'difficulty')
                ? (currentDoc.difficulty ?? null)
                : null;

            // Optimistic concurrency guard: reject stale overwrites cleanly with 409 Conflict
            const optimisticFilter = {
                $and: [
                    { _id: currentDoc._id },
                    ...(hasExpectedPrevScore ? [buildPreviousScoreClause(true, body.expectedPreviousScore)] : []),
                    ...(hasExpectedPrevDiff ? [buildPreviousDifficultyClause(true, body.expectedPreviousDifficulty)] : []),
                ],
            };

            if (prevScore === scoreCheck.value && prevDiff === scoreCheck.classification) {
                txResult = {
                    status: 400,
                    payload: { error: 'No change detected: the new score and classification match the stored values.' },
                };
                return;
            }

            // Atomically update ONLY the two canonical fields: difficultyScore and difficulty
            const updateRes = await col.updateOne(
                optimisticFilter,
                {
                    $set: {
                        difficultyScore: scoreCheck.value,
                        difficulty: scoreCheck.classification,
                    },
                },
                { session: mongoSession }
            );

            if (updateRes.matchedCount === 0) {
                txResult = {
                    status: 409,
                    payload: {
                        error: 'Conflict: this question score or classification was modified by another administrator. Please refresh and try again.',
                        code: 'CONCURRENT_MODIFICATION',
                    },
                };
                return;
            }

            const modifiedAt = new Date();
            const canonicalId = String(currentDoc._id);
            const auditEntry = {
                questionId: canonicalId,
                previousScore: prevScore,
                newScore: scoreCheck.value,
                previousClassification: prevDiff,
                newClassification: scoreCheck.classification,
                adminId: actor.adminId,
                adminEmail: actor.adminEmail,
                adminName: actor.adminName,
                modifiedAt,
                reason: reasonCheck.reason,
                source,
            };

            const insertRes = await auditCol.insertOne(auditEntry, { session: mongoSession });
            const parsedNew = parseScoreStatus(scoreCheck.value);

            txResult = {
                status: 200,
                payload: {
                    success: true,
                    questionId: canonicalId,
                    previousScore: prevScore,
                    newScore: scoreCheck.value,
                    scoreDisplay: parsedNew.displayText,
                    scoreBandKey: parsedNew.bandKey,
                    previousClassification: prevDiff,
                    newClassification: scoreCheck.classification,
                    auditLogId: String(insertRes.insertedId),
                    modifiedAt: modifiedAt.toISOString(),
                    modifiedBy: actor.adminEmail || actor.adminId,
                    reason: reasonCheck.reason,
                },
            };
        });

        if (!txResult) {
            return Response.json(
                { error: 'Transaction did not produce a result.' },
                { status: 500, headers: NO_STORE_HEADERS }
            );
        }

        if (txResult.status === 200) {
            invalidateDifficultyScoreCache();
        }

        return Response.json(txResult.payload, {
            status: txResult.status,
            headers: NO_STORE_HEADERS,
        });
    } catch (err) {
        console.error('[admin/difficulty-scores/edit PATCH] Error:', err);
        return Response.json(
            { error: 'Failed to update difficulty score. Transaction aborted and no data was modified.' },
            { status: 500, headers: NO_STORE_HEADERS }
        );
    } finally {
        if (mongoSession) {
            await mongoSession.endSession();
        }
    }
}
