import clientPromise from '@/lib/mongodb';
import { auth } from '@/lib/auth';
import { checkTestAccess } from '@/lib/authorization';
import { isPaidStudent } from '@/lib/pollService';

async function verifySessionTestAccess(db, session, testId) {
    const adminEmails = (process.env.ADMIN_EMAILS || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean);
    const email = session.user.email.toLowerCase();
    if (session.user.role === 'admin' || session.user.isAdmin === true || adminEmails.includes(email)) {
        return { allowed: true };
    }
    const user = await db.collection('users').findOne(
        { email: { $regex: new RegExp(`^${email}$`, 'i') } },
        { projection: { _id: 1, email: 1, role: 1, isAdmin: 1, paymentStatus: 1, accountStatus: 1, authorizationExpiryDate: 1, exam: 1, examPreparingFor: 1, approvals: 1, freeAccess: 1 } }
    );
    if (String(testId).startsWith('POLL::')) {
        return isPaidStudent(user, session)
            ? { allowed: true }
            : { allowed: false, reason: 'PAYMENT_REQUIRED', message: 'Paid subscription required for Poll Practice.' };
    }
    return checkTestAccess(user, testId);
}

/**
 * Test Session API — Handles continuous autosave and server-side state recovery
 * for in-progress tests.
 */
export async function GET(request) {
    const session = await auth();
    if (!session?.user?.email) {
        return Response.json({ error: 'Authentication required' }, { status: 401 });
    }

    const userEmail = session.user.email.toLowerCase();
    const { searchParams } = new URL(request.url);
    const testId = searchParams.get('testId');
    const testAttemptId = searchParams.get('testAttemptId');

    if (!testId) {
        return Response.json({ error: 'testId is required' }, { status: 400 });
    }

    try {
        const client = await clientPromise;
        const db = client.db('testseries');

        const access = await verifySessionTestAccess(db, session, testId);
        if (!access.allowed && !access.authorized) {
            return Response.json({ error: access.reason || 'ACCESS_DENIED', message: access.message || 'Access denied.' }, { status: 403 });
        }

        const query = { userEmail, testId, status: 'IN_PROGRESS' };
        if (testAttemptId) {
            query.testAttemptId = testAttemptId;
        }

        const activeSession = await db.collection('testSessions')
            .find(query)
            .sort({ updatedAt: -1 })
            .limit(1)
            .next();

        if (!activeSession) {
            return Response.json({ session: null });
        }

        // Compute server-authoritative remaining time
        let serverTimeLeft = activeSession.timeLeft;
        if (activeSession.startedAt && typeof activeSession.durationSeconds === 'number') {
            const elapsedSec = Math.max(0, Math.floor((Date.now() - new Date(activeSession.startedAt).getTime()) / 1000));
            serverTimeLeft = Math.max(0, activeSession.durationSeconds - elapsedSec);
        }

        return Response.json({
            session: {
                ...activeSession,
                serverTimeLeft,
            }
        });
    } catch (error) {
        console.error('Error fetching test session:', error);
        return Response.json({ error: 'Failed to fetch test session' }, { status: 500 });
    }
}

export async function POST(request) {
    const session = await auth();
    if (!session?.user?.email) {
        return Response.json({ error: 'Authentication required' }, { status: 401 });
    }

    const userEmail = session.user.email.toLowerCase();
    const userName = session.user.name || 'Student';

    try {
        const body = await request.json();
        const {
            testId,
            testAttemptId,
            answers,
            markedForReview,
            currentQuestionIndex,
            timeLeft,
            durationSeconds,
            clientUpdatedAt,
            timeSpent,
            status = 'IN_PROGRESS'
        } = body;

        if (!testId) {
            return Response.json({ error: 'testId is required' }, { status: 400 });
        }

        const client = await clientPromise;
        const db = client.db('testseries');

        const access = await verifySessionTestAccess(db, session, testId);
        if (!access.allowed && !access.authorized) {
            return Response.json({ error: access.reason || 'ACCESS_DENIED', message: access.message || 'Access denied.' }, { status: 403 });
        }

        // Check if this attempt was already submitted in testResults
        if (testAttemptId) {
            const alreadySubmitted = await db.collection('testResults').findOne({
                userEmail,
                testAttemptId,
                status: { $nin: ['RESET', 'DELETED'] },
                isReset: { $ne: true },
                isDeleted: { $ne: true }
            });
            if (alreadySubmitted) {
                return Response.json({
                    success: false,
                    alreadySubmitted: true,
                    message: 'Test has already been submitted.'
                }, { status: 409 });
            }
        }

        // Monotonic timestamp guard: never overwrite newer saved answers with an older delayed sync
        const existingSession = await db.collection('testSessions').findOne(
            { userEmail, testId },
            { projection: { clientUpdatedAt: 1, status: 1 } }
        );
        if (
            existingSession &&
            typeof clientUpdatedAt === 'number' &&
            typeof existingSession.clientUpdatedAt === 'number' &&
            clientUpdatedAt < existingSession.clientUpdatedAt
        ) {
            return Response.json({ success: true, staleIgnored: true });
        }

        const now = new Date();
        const resolvedDuration = typeof durationSeconds === 'number' && durationSeconds > 0
            ? durationSeconds
            : (typeof timeLeft === 'number' && timeLeft > 0 ? timeLeft : 1800);

        const updateDoc = {
            userEmail,
            userName,
            testId,
            testAttemptId: testAttemptId || null,
            answers: answers || {},
            markedForReview: markedForReview || {},
            currentQuestionIndex: typeof currentQuestionIndex === 'number' ? currentQuestionIndex : 0,
            timeLeft: typeof timeLeft === 'number' ? timeLeft : 0,
            timeSpent: timeSpent || {},
            clientUpdatedAt: typeof clientUpdatedAt === 'number' ? clientUpdatedAt : Date.now(),
            status: status === 'SUBMITTED' ? 'SUBMITTED' : 'IN_PROGRESS',
            updatedAt: now
        };

        await db.collection('testSessions').updateOne(
            { userEmail, testId },
            {
                $set: updateDoc,
                $setOnInsert: {
                    createdAt: now,
                    startedAt: now,
                    durationSeconds: resolvedDuration,
                }
            },
            { upsert: true }
        );

        return Response.json({ success: true, savedAt: updateDoc.updatedAt });
    } catch (error) {
        console.error('Error saving test session:', error);
        return Response.json({ error: 'Failed to save test session' }, { status: 500 });
    }
}

export async function DELETE(request) {
    const session = await auth();
    if (!session?.user?.email) {
        return Response.json({ error: 'Authentication required' }, { status: 401 });
    }

    const userEmail = session.user.email.toLowerCase();
    const { searchParams } = new URL(request.url);
    const testId = searchParams.get('testId');

    if (!testId) {
        return Response.json({ error: 'testId is required' }, { status: 400 });
    }

    try {
        const client = await clientPromise;
        const db = client.db('testseries');

        const access = await verifySessionTestAccess(db, session, testId);
        if (!access.allowed && !access.authorized) {
            return Response.json({ error: access.reason || 'ACCESS_DENIED', message: access.message || 'Access denied.' }, { status: 403 });
        }

        await db.collection('testSessions').deleteOne({ userEmail, testId });
        return Response.json({ success: true });
    } catch (error) {
        console.error('Error deleting test session:', error);
        return Response.json({ error: 'Failed to delete test session' }, { status: 500 });
    }
}
