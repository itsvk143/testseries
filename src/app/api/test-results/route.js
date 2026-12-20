import clientPromise from '@/lib/mongodb';
import { auth } from '@/lib/auth';
import { checkTestAccess } from '@/lib/authorization';
import { normalizeCorrectOption, formatQuestionToLegacy } from '@/lib/questionFormatter';
import { calculateTestResult } from '@/lib/scoringEngine';
import { getTestLeaderboard } from '@/lib/rankingEngine';
import { getQuestionsForTest, getTestById } from '@/data/testService';
import { buildExactEmailRegex } from '@/lib/security';

export async function POST(request) {
    const session = await auth();
    
    if (!session?.user?.email) {
        return Response.json({ error: 'Authentication required to save test results.' }, { status: 401 });
    }

    const userEmail = session.user.email.toLowerCase();
    const userName = session.user.name || 'Student';

    const body = await request.json();
    const {
        testId,
        testAttemptId,
        examType,
        score,
        totalMarks,
        answers,
        questions,
        timeTaken,
        subjectStats,
        timeSpent,
        isLiveAttempt,
        violationCount,
        violations
    } = body;

    const client = await clientPromise;
    const db = client.db('testseries');

    const adminEmails = (process.env.ADMIN_EMAILS || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean);
    const isUserAdmin = session?.user?.role === 'admin' ||
        session?.user?.isAdmin === true ||
        adminEmails.includes(userEmail);

    if (!isUserAdmin) {
        let user = await db.collection('users').findOne(
            { email: userEmail },
            { projection: { _id: 1, email: 1, paymentStatus: 1, accountStatus: 1, exam: 1, paidExam: 1, approvals: 1, authorizationExpiryDate: 1, freeAccess: 1, isApproved: 1, hasPaidAccess: 1 } }
        );
        if (!user) {
            user = await db.collection('users').findOne(
                { email: buildExactEmailRegex(userEmail) },
                { projection: { _id: 1, email: 1, paymentStatus: 1, accountStatus: 1, exam: 1, paidExam: 1, approvals: 1, authorizationExpiryDate: 1, freeAccess: 1, isApproved: 1, hasPaidAccess: 1 } }
            );
        }

        const access = checkTestAccess(user, testId, examType);
        if (!access.allowed && !access.authorized) {
            return Response.json({
                error: access.reason || 'ACCESS_DENIED',
                message: access.message || 'You cannot submit tests outside your assigned exam.'
            }, { status: 403 });
        }
    }

    // Recalculate score server-side from authoritative DB questions
    // This prevents score manipulation via tampered client request bodies
    let authoritativeQuestions = null;
    try {
        const testPaper = await db.collection('testPapers').findOne({ testId }, { projection: { questions: 1 } });
        if (testPaper?.questions?.length > 0) {
            const { ObjectId } = await import('mongodb');
            const objectIds = testPaper.questions
                .map(q => {
                    const rawId = typeof q === 'string' ? q : q?.toString?.();
                    if (rawId && rawId.length === 24) {
                        try { return new ObjectId(rawId); } catch { return null; }
                    }
                    return null;
                })
                .filter(Boolean);
            if (objectIds.length > 0) {
                const qDocs = await db.collection('questionBank').find({ _id: { $in: objectIds } }).toArray();
                const qMap = new Map();
                qDocs.forEach(doc => qMap.set(doc._id.toString(), doc));
                // Maintain exact testPaper question ordering and assign 1-based question id with legacy format
                authoritativeQuestions = testPaper.questions.map((rawQId, idx) => {
                    const idStr = rawQId.toString();
                    const doc = qMap.get(idStr) || {};
                    return formatQuestionToLegacy({ ...doc, _id: idStr }, idx + 1);
                });
            }
        }
    } catch (qErr) {
        console.warn('Could not fetch DB questions for score verification:', qErr.message);
    }

    // Use DB questions if available, otherwise fall back to server-side static testService (NEVER trust client-supplied questions)
    let evalQuestions = authoritativeQuestions && authoritativeQuestions.length > 0
        ? authoritativeQuestions
        : null;

    if (!evalQuestions && testId) {
        const staticQs = getQuestionsForTest(testId);
        if (Array.isArray(staticQs) && staticQs.length > 0) {
            evalQuestions = staticQs.map((q, idx) => formatQuestionToLegacy(q, idx + 1));
        }
    }

    if (!evalQuestions || evalQuestions.length === 0) {
        return Response.json({
            error: 'TEST_QUESTIONS_NOT_FOUND',
            message: 'Authoritative test questions could not be verified on the server.'
        }, { status: 404 });
    }

    const evalResult = calculateTestResult({
        answers,
        questions: evalQuestions,
        testDefinition: { id: testId, testId, examType, totalMarks },
        timeSpent
    });

    // Fallback query to testViolations if violations array not supplied directly
    let finalViolations = Array.isArray(violations) ? violations : [];
    if (finalViolations.length === 0 && (testAttemptId || testId)) {
        try {
            const logged = await db.collection('testViolations').find({
                userEmail,
                testId,
                ...(testAttemptId ? { testAttemptId } : {})
            }).sort({ startedAt: 1 }).toArray();
            if (logged.length > 0) {
                finalViolations = logged;
            }
        } catch (e) {
            console.warn('Could not fetch testViolations fallback:', e.message);
        }
    }
    const finalViolationCount = typeof violationCount === 'number' ? violationCount : finalViolations.length;

    // Idempotency & single-attempt lock: if this test already has an active submission for this student, return it
    if (testId) {
        const existingSubmission = await db.collection('testResults').findOne({
            userEmail,
            testId,
            status: { $nin: ['RESET', 'DELETED'] },
            isReset: { $ne: true },
            isDeleted: { $ne: true }
        });
        if (existingSubmission) {
            await db.collection('testSessions').deleteOne({ userEmail, testId }).catch(() => {});
            return Response.json({
                success: true,
                resultId: existingSubmission._id,
                verifiedScore: existingSubmission.score,
                questions: existingSubmission.questions || evalQuestions,
                alreadySubmitted: true
            });
        }
    }

    // Server-authoritative elapsed time from testSessions when available
    let serverTimeTaken = typeof timeTaken === 'number' && timeTaken >= 0 ? timeTaken : 0;
    try {
        const activeSession = await db.collection('testSessions').findOne(
            { userEmail, testId },
            { projection: { startedAt: 1 } }
        );
        if (activeSession?.startedAt) {
            const elapsedSec = Math.max(0, Math.round((Date.now() - new Date(activeSession.startedAt).getTime()) / 1000));
            const staticMeta = getTestById(testId);
            const maxSec = ((staticMeta?.duration || 180) + 5) * 60;
            serverTimeTaken = Math.min(elapsedSec, maxSec);
        }
    } catch {}

    const result = {
        userEmail,
        userName,
        testId,
        testAttemptId: testAttemptId || null,
        examType,
        score: evalResult.marksObtained,
        marksObtained: evalResult.marksObtained,
        totalMarks: evalResult.maximumMarks || totalMarks,
        maximumMarks: evalResult.maximumMarks || totalMarks,
        correctAnswers: evalResult.correctAnswers,
        wrongAnswers: evalResult.wrongAnswers,
        unattemptedQuestions: evalResult.unattemptedQuestions,
        totalQuestions: evalResult.totalQuestions,
        percentage: evalResult.percentage,
        accuracy: evalResult.accuracy,
        subjectStats: evalResult.subjectWiseResults,
        subjectWiseResults: evalResult.subjectWiseResults,
        answers,
        questions: evalQuestions,
        timeTaken: serverTimeTaken,
        timeSpent,
        isLiveAttempt: isLiveAttempt || false,
        status: 'SUBMITTED',
        evaluationStatus: evalResult.evaluationStatus,
        isReset: false,
        isDeleted: false,
        attemptedAt: new Date(),
        violationCount: finalViolationCount,
        violations: finalViolations,
    };

    await db.collection('testResults').insertOne(result);

    // Clean up any in-progress session since test is now finalized
    await db.collection('testSessions').deleteOne({ userEmail, testId }).catch(() => {});

    return Response.json({
        success: true,
        resultId: result._id,
        verifiedScore: evalResult.marksObtained,
        evalResult,
        questions: evalQuestions
    });
}

export async function GET(request) {
    const session = await auth();
    if (!session?.user?.email) {
        return Response.json([]);
    }
    const userEmail = session.user.email.toLowerCase();

    const { searchParams } = new URL(request.url);
    const testId = searchParams.get('testId');
    // Fix #4 — lean=1 strips heavy questions[] snapshot, used by dashboard
    const lean = searchParams.get('lean') === '1';
    const rawPage = searchParams.get('page');
    const rawLimit = searchParams.get('limit');
    const hasPaginationParam = rawPage !== null || rawLimit !== null;
    const page = rawPage !== null ? Number(rawPage) : 1;
    const limit = rawLimit !== null ? Number(rawLimit) : 100;

    if ((rawPage !== null && (!Number.isInteger(page) || page < 1)) ||
        (rawLimit !== null && (!Number.isInteger(limit) || limit < 1 || limit > 100))) {
        return Response.json({ error: 'Invalid pagination parameters. page >= 1 and 1 <= limit <= 100 required.' }, { status: 400 });
    }

    const client = await clientPromise;
    const db = client.db('testseries');

    const query = {
        userEmail,
        status: { $nin: ['RESET', 'DELETED'] },
        isReset: { $ne: true },
        isDeleted: { $ne: true }
    };
    if (testId) {
        const adminEmails = (process.env.ADMIN_EMAILS || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean);
        const isUserAdmin = session?.user?.role === 'admin' ||
            session?.user?.isAdmin === true ||
            adminEmails.includes(userEmail);

        if (!isUserAdmin) {
            let user = await db.collection('users').findOne(
                { email: userEmail },
                { projection: { _id: 1, email: 1, paymentStatus: 1, accountStatus: 1, exam: 1, paidExam: 1, approvals: 1, authorizationExpiryDate: 1, freeAccess: 1, isApproved: 1, hasPaidAccess: 1 } }
            );
            if (!user) {
                user = await db.collection('users').findOne(
                    { email: buildExactEmailRegex(userEmail) },
                    { projection: { _id: 1, email: 1, paymentStatus: 1, accountStatus: 1, exam: 1, paidExam: 1, approvals: 1, authorizationExpiryDate: 1, freeAccess: 1, isApproved: 1, hasPaidAccess: 1 } }
                );
            }
            const access = checkTestAccess(user, testId);
            if (!access.allowed && !access.authorized) {
                return Response.json({ error: 'ACCESS_DENIED', message: access.message || 'Access denied to this test.' }, { status: 403 });
            }
        }
        query.testId = testId;
    }

    // Build projection — always exclude questions[] in lean mode
    const projection = lean ? { questions: 0 } : {};
    const skip = (page - 1) * limit;

    const total = rawPage !== null ? await db.collection('testResults').countDocuments(query) : null;
    const results = await db.collection('testResults')
        .find(query, { projection })
        .sort({ attemptedAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .toArray();

    if (results.length === 0) {
        if (rawPage !== null) {
            return Response.json({ items: [], page, limit, total, totalPages: Math.ceil(total / limit), hasNextPage: false, hasPreviousPage: page > 1 });
        }
        return Response.json([]);
    }

    const activeRankFilter = {
        status: { $nin: ['RESET', 'DELETED'] },
        isReset: { $ne: true },
        isDeleted: { $ne: true }
    };

    // Use canonical ranking engine: per unique testId, compute true competition rankings
    const uniqueTestIds = [...new Set(results.map(r => r.testId).filter(Boolean))];

    const boardsMap = {};
    await Promise.all(
        uniqueTestIds.map(async (tid) => {
            const [globalBoard, liveBoard] = await Promise.all([
                getTestLeaderboard(db, tid, { liveOnly: false }),
                getTestLeaderboard(db, tid, { liveOnly: true })
            ]);
            boardsMap[tid] = { globalBoard, liveBoard };
        })
    );

    // Attach accurate ranks to every result
    const resultsWithRank = results.map((result) => {
        const tid = result.testId;
        const boards = boardsMap[tid] || {
            globalBoard: { totalStudents: 0, rankMap: new Map() },
            liveBoard: { totalStudents: 0, rankMap: new Map() }
        };

        const globalEntry = boards.globalBoard.rankMap.get(userEmail);
        const liveEntry = boards.liveBoard.rankMap.get(userEmail);

        const globalRank = globalEntry?.rank ?? 'N/A';
        const liveRank = liveEntry?.rank ?? 'N/A';

        const formattedQuestions = Array.isArray(result.questions) && result.questions.length > 0
            ? result.questions.map((q, idx) => formatQuestionToLegacy(q, idx + 1))
            : result.questions;

        return {
            ...result,
            questions: formattedQuestions,
            rank: globalRank,
            totalStudents: boards.globalBoard.totalStudents,
            globalRank,
            totalGlobalStudents: boards.globalBoard.totalStudents,
            liveRank,
            totalLiveStudents: boards.liveBoard.totalStudents,
        };
    });

    if (rawPage !== null) {
        const totalPages = Math.ceil(total / limit);
        return Response.json({
            items: resultsWithRank,
            page,
            limit,
            total,
            totalPages,
            hasNextPage: page < totalPages,
            hasPreviousPage: page > 1,
        });
    }

    return Response.json(resultsWithRank);
}
