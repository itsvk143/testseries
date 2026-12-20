import clientPromise from '@/lib/mongodb';
import { auth } from '@/lib/auth';
import { normalizeToCanonicalExam } from '@/lib/authorization';
import {
    STANDARD_POLL_MAX_MARKS,
    SUBJECT_ICONS,
    isAdminUser,
    isPaidStudent,
    getAuthorizedSubjects,
    resolveExamForPoll,
    buildPollId
} from '@/lib/pollService';
import {
    fetchStudentProgressMap,
    lookupPollProgress,
    getSubjectChaptersMetadata
} from '@/lib/pollProgress';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request) {
    try {
        const session = await auth();
        if (!session?.user?.email) {
            return Response.json({ error: 'Authentication required' }, { status: 401 });
        }

        const client = await clientPromise;
        const db = client.db('testseries');

        const user = await db.collection('users').findOne(
            { email: session.user.email },
            { projection: { _id: 1, email: 1, role: 1, isAdmin: 1, paymentStatus: 1, accountStatus: 1, authorizationExpiryDate: 1, exam: 1, examPreparingFor: 1 } }
        );
        if (!user) {
            return Response.json({ error: 'User not found' }, { status: 404 });
        }

        const isAdmin = isAdminUser(user, session);
        const hasPaidAccess = isAdmin || isPaidStudent(user, session);
        const canonicalExam = normalizeToCanonicalExam(user.exam || user.examPreparingFor) || 'NEET';
        const authorizedSubjects = isAdmin
            ? ['Physics', 'Chemistry', 'Mathematics', 'Botany', 'Zoology']
            : getAuthorizedSubjects(canonicalExam);

        if (!hasPaidAccess && !isAdmin) {
            return Response.json({
                hasPaidAccess: false,
                exam: canonicalExam,
                subjects: authorizedSubjects,
                message: 'Poll Practice is available only for students enrolled in a paid test series.'
            });
        }

        const url = new URL(request.url);
        const requestedSubject = url.searchParams.get('subject');

        const progressMaps = await fetchStudentProgressMap(db, user);

        if (requestedSubject) {
            const matchedSubject = authorizedSubjects.find(s => s.toLowerCase() === requestedSubject.toLowerCase());
            if (!matchedSubject) {
                return Response.json({ error: 'Subject not authorized for your enrolled exam.' }, { status: 403 });
            }

            const examForQuery = resolveExamForPoll(canonicalExam, matchedSubject, isAdmin);
            const rawChapters = await getSubjectChaptersMetadata(db, examForQuery, matchedSubject);

            const chapters = rawChapters.map(ch => {
                const subtopics = (ch.subtopics || []).map(st => {
                    const polls = (st.polls || []).map(p => {
                        const pollId = buildPollId(examForQuery, matchedSubject, ch.chapter, p.pollNumber, st.subtopic);
                        const progress = lookupPollProgress(
                            progressMaps,
                            examForQuery,
                            matchedSubject,
                            ch.chapter,
                            p.pollNumber,
                            canonicalExam,
                            st.subtopic
                        );

                        const { avgDifficultyScore: _avgScore, ...publicPoll } = p;
                        return {
                            ...(isAdmin ? p : publicPoll),
                            pollId,
                            completed: Boolean(progress?.isCompleted),
                            isCompleted: Boolean(progress?.isCompleted),
                            latestScore: progress ? progress.latestScore : null,
                            totalMarks: progress ? progress.totalMarks : STANDARD_POLL_MAX_MARKS,
                            percentage: progress ? progress.percentage : null,
                            scoreUnavailable: Boolean(progress?.scoreUnavailable),
                            attemptCount: progress ? progress.attemptCount : 0,
                            latestAttemptAt: progress ? progress.latestAttemptAt : null
                        };
                    });

                    const completedPolls = polls.filter(p => p.isCompleted).length;
                    return {
                        ...st,
                        completedPolls,
                        polls
                    };
                });

                const completedPolls = subtopics.reduce((acc, st) => acc + st.completedPolls, 0);
                return {
                    ...ch,
                    completedPolls,
                    subtopics
                };
            });

            return Response.json({
                hasPaidAccess: true,
                exam: canonicalExam,
                subject: matchedSubject,
                fetchedAt: Date.now(),
                chapters
            }, {
                headers: {
                    'Cache-Control': 'no-store, no-cache, must-revalidate'
                }
            });
        }

        // Top-level subject cards with total chapters, subtopics, polls & completed counts
        const subjectCards = await Promise.all(authorizedSubjects.map(async (sub) => {
            const examForSub = resolveExamForPoll(canonicalExam, sub, isAdmin);
            const chapters = await getSubjectChaptersMetadata(db, examForSub, sub);
            const totalChapters = chapters.length;
            const totalSubtopics = chapters.reduce((acc, ch) => acc + (ch.totalSubtopics || 0), 0);
            const totalPolls = chapters.reduce((acc, ch) => acc + (ch.totalPolls || 0), 0);
            const completedCount = progressMaps.records.filter(r =>
                r.subject?.toLowerCase() === sub.toLowerCase() &&
                (r.exam === examForSub || r.exam === canonicalExam)
            ).length;
            return {
                name: sub,
                icon: SUBJECT_ICONS[sub] || '📚',
                totalPolls,
                totalChapters,
                totalSubtopics,
                completedPolls: completedCount
            };
        }));

        return Response.json({
            hasPaidAccess: true,
            exam: canonicalExam,
            fetchedAt: Date.now(),
            subjects: subjectCards
        }, {
            headers: {
                'Cache-Control': 'no-store, no-cache, must-revalidate'
            }
        });

    } catch (error) {
        console.error('Error fetching poll meta:', error);
        return Response.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
