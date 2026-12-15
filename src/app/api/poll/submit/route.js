import clientPromise from '@/lib/mongodb';
import { auth } from '@/lib/auth';
import { normalizeToCanonicalExam } from '@/lib/authorization';
import {
    isAdminUser,
    isPaidStudent,
    getAuthorizedSubjects
} from '@/lib/pollService';
import {
    validatePollSubmissionPayload,
    recordPollSubmission
} from '@/lib/pollProgress';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function POST(request) {
    try {
        const session = await auth();
        if (!session?.user?.email) {
            return Response.json({ error: 'Authentication required' }, { status: 401 });
        }

        let body;
        try {
            body = await request.json();
        } catch {
            return Response.json({ error: 'Invalid JSON request body.' }, { status: 400 });
        }

        const client = await clientPromise;
        const db = client.db('testseries');

        const user = await db.collection('users').findOne({ email: session.user.email });
        if (!user) {
            return Response.json({ error: 'User not found' }, { status: 404 });
        }

        const isAdmin = isAdminUser(user, session);

        // Security guard: never trust client-supplied studentId
        if (body?.studentId && String(body.studentId) !== user._id.toString() && !isAdmin) {
            return Response.json({ error: 'Forbidden: student identity mismatch.' }, { status: 403 });
        }

        if (!isPaidStudent(user, session) && !isAdmin) {
            return Response.json({
                error: 'Poll Practice is available only for students enrolled in a paid test series.'
            }, { status: 403 });
        }

        const canonicalExam = normalizeToCanonicalExam(user.exam || user.examPreparingFor) || 'NEET';
        const authorizedSubjects = isAdmin
            ? ['Physics', 'Chemistry', 'Mathematics', 'Botany', 'Zoology']
            : getAuthorizedSubjects(canonicalExam);

        const idempotencyHeader = request.headers.get('idempotency-key') || request.headers.get('x-idempotency-key');
        const validation = validatePollSubmissionPayload({
            body,
            authorizedSubjects,
            idempotencyHeader
        });

        if (!validation.valid) {
            return Response.json({ error: validation.error }, { status: validation.status });
        }

        const result = await recordPollSubmission({
            db,
            user,
            canonicalExam,
            matchedSubject: validation.matchedSubject,
            chapter: validation.chapter,
            subtopic: validation.subtopic,
            pollNumber: validation.pollNumber,
            isAdmin,
            normalizedAnswers: validation.normalizedAnswers,
            timeTakenSeconds: validation.timeTakenSeconds,
            idempotencyKey: validation.idempotencyKey,
            violationCount: validation.violationCount,
            violations: validation.violations
        });

        if (!result.ok) {
            return Response.json({ error: result.error }, { status: result.status || 400 });
        }

        return Response.json({
            success: true,
            deduplicated: result.deduplicated,
            summary: result.summary,
            progress: result.progress,
            questionsWithAnalysis: result.questionsWithAnalysis
        }, {
            headers: {
                'Cache-Control': 'no-store, no-cache, must-revalidate'
            }
        });

    } catch (error) {
        console.error('Error submitting poll:', error);
        return Response.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
