import { ObjectId } from 'mongodb';
import clientPromise from '@/lib/mongodb';
import { auth } from '@/lib/auth';
import { normalizeToCanonicalExam, getCanonicalExamDisplay } from '@/lib/authorization';
import {
    STANDARD_POLL_MAX_MARKS,
    SUBJECT_ICONS,
    isAdminUser,
    getAuthorizedSubjects,
    resolveExamForPoll,
    buildPollId
} from '@/lib/pollService';
import {
    buildEmailRegex,
    fetchStudentProgressMap,
    lookupPollProgress,
    getSubjectChaptersMetadata
} from '@/lib/pollProgress';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const NO_STORE_HEADERS = {
    'Cache-Control': 'no-store, no-cache, must-revalidate'
};

async function verifyAdminSession(db, session) {
    if (!session?.user?.email) {
        return { ok: false, status: 401, error: 'Authentication required.' };
    }
    const requester = await db.collection('users').findOne(
        { email: session.user.email },
        { projection: { _id: 1, email: 1, role: 1, isAdmin: 1 } }
    );
    if (!isAdminUser(requester || { email: session.user.email }, session)) {
        return { ok: false, status: 403, error: 'Unauthorized. Admin access required.' };
    }
    return { ok: true };
}

export async function GET(request) {
    try {
        const session = await auth();
        const client = await clientPromise;
        const db = client.db('testseries');

        const authCheck = await verifyAdminSession(db, session);
        if (!authCheck.ok) {
            return Response.json({ error: authCheck.error }, { status: authCheck.status });
        }

        const url = new URL(request.url);
        const studentIdParam = (url.searchParams.get('studentId') || '').trim();

        // Mode 1: All Students Poll Performance Directory Summary
        if (!studentIdParam) {
            const [users, allProgress] = await Promise.all([
                db.collection('users').find({}, {
                    projection: {
                        name: 1,
                        email: 1,
                        image: 1,
                        role: 1,
                        isAdmin: 1,
                        exam: 1,
                        examPreparingFor: 1,
                        paymentStatus: 1,
                        studentCode: 1,
                        createdAt: 1
                    }
                }).limit(500).toArray(),
                db.collection('pollCompletions').find({}, {
                    projection: {
                        pollId: 1,
                        exam: 1,
                        subject: 1,
                        chapter: 1,
                        pollNumber: 1,
                        studentId: 1,
                        userId: 1,
                        studentEmail: 1,
                        attemptCount: 1,
                        latestScore: 1,
                        scoreUnavailable: 1,
                        totalMarks: 1,
                        lastAttemptAt: 1,
                        updatedAt: 1
                    }
                }).limit(5000).toArray()
            ]);
            const statsByStudentKey = new Map();

            const addProgressToKey = (key, doc) => {
                if (!key) return;
                if (!statsByStudentKey.has(key)) {
                    statsByStudentKey.set(key, {
                        completedPolls: 0,
                        scoredPolls: 0,
                        unavailablePolls: 0,
                        totalAttempts: 0,
                        scoreSum: 0,
                        maxMarksSum: 0,
                        lastAttemptAt: null,
                        seenPollIds: new Set()
                    });
                }
                const acc = statsByStudentKey.get(key);
                const pid = doc.pollId || `${doc.exam}::${doc.subject}::${doc.chapter}::${doc.pollNumber}`;
                if (acc.seenPollIds.has(pid)) return;
                acc.seenPollIds.add(pid);

                acc.completedPolls += 1;
                acc.totalAttempts += typeof doc.attemptCount === 'number' && doc.attemptCount > 0 ? doc.attemptCount : 1;

                const hasScore = typeof doc.latestScore === 'number' && !doc.scoreUnavailable;
                const maxMarks = typeof doc.totalMarks === 'number' && doc.totalMarks > 0 ? doc.totalMarks : STANDARD_POLL_MAX_MARKS;
                if (hasScore) {
                    acc.scoredPolls += 1;
                    acc.scoreSum += doc.latestScore;
                    acc.maxMarksSum += maxMarks;
                } else {
                    acc.unavailablePolls += 1;
                }

                const dt = doc.latestAttemptAt || doc.completedAt;
                if (dt && (!acc.lastAttemptAt || new Date(dt) > new Date(acc.lastAttemptAt))) {
                    acc.lastAttemptAt = dt;
                }
            };

            const emailToUserId = new Map();
            for (const u of users) {
                const em = String(u.email || '').trim().toLowerCase();
                if (em) emailToUserId.set(em, u._id.toString());
            }

            for (const doc of allProgress) {
                const em = String(doc.userEmail || '').trim().toLowerCase();
                const resolvedKey = doc.studentId ? String(doc.studentId) : (emailToUserId.get(em) || em);
                if (resolvedKey) addProgressToKey(resolvedKey, doc);
            }

            const students = users.map(u => {
                const sid = u._id.toString();
                const em = String(u.email || '').trim().toLowerCase();
                const agg = statsByStudentKey.get(sid) || statsByStudentKey.get(em);
                const canonicalExam = normalizeToCanonicalExam(u.exam || u.examPreparingFor) || '';
                const avgScore = agg && agg.scoredPolls > 0 ? Number((agg.scoreSum / agg.scoredPolls).toFixed(1)) : null;
                const avgPct = agg && agg.maxMarksSum > 0 ? Number(((agg.scoreSum / agg.maxMarksSum) * 100).toFixed(1)) : null;

                return {
                    _id: sid,
                    name: u.name || 'Unknown Student',
                    email: u.email || '',
                    image: u.image || null,
                    studentCode: u.studentCode || null,
                    isAdmin: isAdminUser(u),
                    exam: canonicalExam,
                    examDisplay: getCanonicalExamDisplay(canonicalExam) || 'Not Set',
                    paymentStatus: u.paymentStatus || 'PENDING',
                    completedPolls: agg?.completedPolls || 0,
                    scoredPolls: agg?.scoredPolls || 0,
                    unavailablePolls: agg?.unavailablePolls || 0,
                    totalAttempts: agg?.totalAttempts || 0,
                    averageScore: avgScore,
                    averagePercentage: avgPct,
                    lastAttemptAt: agg?.lastAttemptAt || null
                };
            });

            students.sort((a, b) => {
                if (a.isAdmin !== b.isAdmin) return a.isAdmin ? 1 : -1;
                if (b.completedPolls !== a.completedPolls) return b.completedPolls - a.completedPolls;
                return (a.name || '').localeCompare(b.name || '');
            });

            return Response.json({
                students,
                totalStudents: students.length,
                fetchedAt: Date.now()
            }, { headers: NO_STORE_HEADERS });
        }

        // Mode 2: Full Hierarchical Subject -> Chapter -> Poll Performance for One Student
        if (!/^[0-9a-fA-F]{24}$/.test(studentIdParam)) {
            return Response.json({ error: 'Invalid Student ID format.' }, { status: 400 });
        }

        const student = await db.collection('users').findOne(
            { _id: new ObjectId(studentIdParam) },
            {
                projection: {
                    name: 1,
                    email: 1,
                    image: 1,
                    role: 1,
                    isAdmin: 1,
                    exam: 1,
                    examPreparingFor: 1,
                    paymentStatus: 1,
                    studentCode: 1
                }
            }
        );

        if (!student) {
            return Response.json({ error: 'Student not found.' }, { status: 404 });
        }

        const studentIdStr = student._id.toString();
        const studentIsAdmin = isAdminUser(student);
        const canonicalExam = normalizeToCanonicalExam(student.exam || student.examPreparingFor) || 'NEET';

        const progressMaps = await fetchStudentProgressMap(db, student);
        const emailRegex = buildEmailRegex(student.email);

        // Fetch individual attempt history for this student in one query
        const rawSubmissions = await db.collection('pollSubmissions').find({
            $or: [
                { studentId: studentIdStr },
                ...(emailRegex ? [{ userEmail: emailRegex }] : [])
            ]
        }).sort({ submittedAt: -1 }).toArray();

        const submissionsByPollId = new Map();
        for (const sub of rawSubmissions) {
            const pid = sub.pollId || buildPollId(sub.exam || canonicalExam, sub.subject, sub.chapter, sub.pollNumber);
            if (!submissionsByPollId.has(pid)) submissionsByPollId.set(pid, []);
            submissionsByPollId.get(pid).push({
                _id: sub._id.toString(),
                attemptNumber: sub.attemptNumber || 1,
                score: sub.score,
                totalMarks: sub.totalMarks || STANDARD_POLL_MAX_MARKS,
                percentage: sub.percentage ?? Number(((sub.score / (sub.totalMarks || STANDARD_POLL_MAX_MARKS)) * 100).toFixed(2)),
                attempted: sub.attempted ?? null,
                correct: sub.correct ?? null,
                wrong: sub.wrong ?? null,
                unattempted: sub.unattempted ?? null,
                accuracy: sub.accuracy ?? null,
                timeTakenSeconds: sub.timeTakenSeconds ?? 0,
                submittedAt: sub.submittedAt || sub.createdAt || null
            });
        }

        // Collect authorized subjects + any extra subjects present in historical progress
        const baseSubjects = studentIsAdmin
            ? ['Physics', 'Chemistry', 'Mathematics', 'Botany', 'Zoology']
            : getAuthorizedSubjects(canonicalExam);
        const subjectSet = [...baseSubjects];
        for (const rec of progressMaps.records) {
            if (rec.subject && !subjectSet.some(s => s.toLowerCase() === rec.subject.toLowerCase())) {
                subjectSet.push(rec.subject);
            }
        }

        let totalAvailablePolls = 0;
        let completedPolls = 0;
        let scoreAvailablePolls = 0;
        let scoreUnavailablePolls = 0;
        let totalAttempts = 0;
        let scoredMarksSum = 0;
        let scoredMaxSum = 0;
        let latestActivityAt = null;

        const subjects = await Promise.all(subjectSet.map(async (subjectName) => {
            const examForQuery = resolveExamForPoll(canonicalExam, subjectName, studentIsAdmin);
            const rawChapters = await getSubjectChaptersMetadata(db, examForQuery, subjectName);

            let subTotalPolls = 0;
            let subCompletedPolls = 0;
            let subScoredPolls = 0;
            let subScoreSum = 0;
            let subMaxSum = 0;
            let subTotalAttempts = 0;

            const chapters = rawChapters.map(ch => {
                let chCompleted = 0;
                let chScoreSum = 0;
                let chScoredCount = 0;
                let chAttempts = 0;

                const polls = ch.polls.map(p => {
                    const pollId = buildPollId(examForQuery, subjectName, ch.chapter, p.pollNumber);
                    const progress = lookupPollProgress(
                        progressMaps,
                        examForQuery,
                        subjectName,
                        ch.chapter,
                        p.pollNumber,
                        canonicalExam
                    );

                    const altPollId = buildPollId(canonicalExam, subjectName, ch.chapter, p.pollNumber);
                    const history = submissionsByPollId.get(pollId) || submissionsByPollId.get(altPollId) || [];

                    const isCompleted = Boolean(progress?.isCompleted);
                    const hasValidScore = isCompleted && !progress.scoreUnavailable && typeof progress.latestScore === 'number';
                    const latestScore = hasValidScore ? progress.latestScore : null;
                    const totalMarks = progress?.totalMarks || STANDARD_POLL_MAX_MARKS;
                    const percentage = hasValidScore ? progress.percentage : null;
                    const scoreUnavailable = Boolean(isCompleted && !hasValidScore);
                    const attemptCount = isCompleted ? (progress.attemptCount || Math.max(history.length, 1)) : 0;
                    const latestAttemptAt = isCompleted ? (progress.latestAttemptAt || null) : null;

                    subTotalPolls += 1;
                    totalAvailablePolls += 1;

                    if (isCompleted) {
                        chCompleted += 1;
                        subCompletedPolls += 1;
                        completedPolls += 1;
                        chAttempts += attemptCount;
                        subTotalAttempts += attemptCount;
                        totalAttempts += attemptCount;

                        if (hasValidScore) {
                            chScoreSum += latestScore;
                            chScoredCount += 1;
                            subScoredPolls += 1;
                            subScoreSum += latestScore;
                            subMaxSum += totalMarks;
                            scoreAvailablePolls += 1;
                            scoredMarksSum += latestScore;
                            scoredMaxSum += totalMarks;
                        } else {
                            scoreUnavailablePolls += 1;
                        }

                        if (latestAttemptAt && (!latestActivityAt || new Date(latestAttemptAt) > new Date(latestActivityAt))) {
                            latestActivityAt = latestAttemptAt;
                        }
                    }

                    return {
                        pollId,
                        pollNumber: p.pollNumber,
                        colorType: p.colorType,
                        status: isCompleted ? 'Completed' : 'Not Attempted',
                        isCompleted,
                        latestScore,
                        totalMarks,
                        percentage,
                        scoreUnavailable,
                        attemptCount,
                        latestAttemptAt,
                        ...(history.length > 0 ? { attempts: history } : {})
                    };
                });

                return {
                    chapter: ch.chapter,
                    totalQuestions: ch.totalQuestions,
                    totalPolls: ch.totalPolls,
                    completedPolls: chCompleted,
                    attemptCount: chAttempts,
                    averageScore: chScoredCount > 0 ? Number((chScoreSum / chScoredCount).toFixed(1)) : null,
                    polls
                };
            });

            return {
                subject: subjectName,
                icon: SUBJECT_ICONS[subjectName] || '📚',
                totalPolls: subTotalPolls,
                completedPolls: subCompletedPolls,
                scoredPolls: subScoredPolls,
                totalAttempts: subTotalAttempts,
                averageScore: subScoredPolls > 0 ? Number((subScoreSum / subScoredPolls).toFixed(1)) : null,
                averagePercentage: subMaxSum > 0 ? Number(((subScoreSum / subMaxSum) * 100).toFixed(1)) : null,
                chapters
            };
        }));

        return Response.json({
            student: {
                _id: studentIdStr,
                name: student.name || 'Unknown Student',
                email: student.email || '',
                image: student.image || null,
                studentCode: student.studentCode || null,
                exam: canonicalExam,
                examDisplay: getCanonicalExamDisplay(canonicalExam) || canonicalExam,
                paymentStatus: student.paymentStatus || 'PENDING'
            },
            summary: {
                totalAvailablePolls,
                completedPolls,
                scoreAvailablePolls,
                scoreUnavailablePolls,
                totalAttempts,
                averageScore: scoreAvailablePolls > 0 ? Number((scoredMarksSum / scoreAvailablePolls).toFixed(1)) : null,
                averagePercentage: scoredMaxSum > 0 ? Number(((scoredMarksSum / scoredMaxSum) * 100).toFixed(1)) : null,
                latestActivityAt
            },
            subjects,
            fetchedAt: Date.now()
        }, { headers: NO_STORE_HEADERS });

    } catch (error) {
        console.error('Error in admin student-poll-progress:', error);
        return Response.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
