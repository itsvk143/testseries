import clientPromise from '@/lib/mongodb';
import { auth } from '@/lib/auth';
import { normalizeToCanonicalExam } from '@/lib/authorization';
import {
    SUBJECT_ICONS,
    isAdminUser,
    getAuthorizedSubjects,
    resolveExamForPoll
} from '@/lib/pollService';
import { fetchStudentProgressMap } from '@/lib/pollProgress';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

async function handleStatsRequest(request, { pollIds = null, subject = null, studentIdParam = null } = {}) {
    const session = await auth();
    if (!session?.user?.email) {
        return Response.json({ error: 'Authentication required' }, { status: 401 });
    }

    const client = await clientPromise;
    const db = client.db('testseries');

    const user = await db.collection('users').findOne({ email: session.user.email });
    if (!user) {
        return Response.json({ error: 'User not found' }, { status: 404 });
    }

    const isAdmin = isAdminUser(user, session);

    // Security guarantee: students can strictly only query their own progress
    if (studentIdParam && String(studentIdParam) !== user._id.toString() && !isAdmin) {
        return Response.json({ error: 'Forbidden: cannot access another student\'s progress.' }, { status: 403 });
    }

    const canonicalExam = normalizeToCanonicalExam(user.exam || user.examPreparingFor) || 'NEET';
    const authorizedSubjects = isAdmin
        ? ['Physics', 'Chemistry', 'Mathematics', 'Botany', 'Zoology']
        : getAuthorizedSubjects(canonicalExam);

    const progressMaps = await fetchStudentProgressMap(db, user, {
        pollIds: Array.isArray(pollIds) && pollIds.length > 0 ? pollIds : null,
        subject: subject || null
    });

    const stats = authorizedSubjects.map(sub => {
        const examForSub = resolveExamForPoll(canonicalExam, sub, isAdmin);
        const count = progressMaps.records.filter(r =>
            r.subject?.toLowerCase() === sub.toLowerCase() &&
            (r.exam === examForSub || r.exam === canonicalExam)
        ).length;
        return {
            subject: sub,
            icon: SUBJECT_ICONS[sub] || '📚',
            completed: count
        };
    });

    const progressByPollId = {};
    for (const rec of progressMaps.records) {
        progressByPollId[rec.pollId] = rec;
    }

    return Response.json({
        exam: canonicalExam,
        fetchedAt: Date.now(),
        stats,
        progress: progressMaps.records,
        progressByPollId
    }, {
        headers: {
            'Cache-Control': 'no-store, no-cache, must-revalidate'
        }
    });
}

export async function GET(request) {
    try {
        const url = new URL(request.url);
        const rawPollIds = url.searchParams.get('pollIds');
        const pollIds = rawPollIds ? rawPollIds.split(',').map(s => s.trim()).filter(Boolean) : null;
        const subject = url.searchParams.get('subject') || null;
        const studentIdParam = url.searchParams.get('studentId') || null;
        return await handleStatsRequest(request, { pollIds, subject, studentIdParam });
    } catch (error) {
        console.error('Error fetching poll stats:', error);
        return Response.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

export async function POST(request) {
    try {
        const body = await request.json().catch(() => ({}));
        const pollIds = Array.isArray(body?.pollIds) ? body.pollIds.map(String).filter(Boolean) : null;
        const subject = body?.subject || null;
        const studentIdParam = body?.studentId || null;
        return await handleStatsRequest(request, { pollIds, subject, studentIdParam });
    } catch (error) {
        console.error('Error fetching batch poll stats:', error);
        return Response.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
