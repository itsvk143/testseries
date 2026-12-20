import clientPromise from '@/lib/mongodb';
import { auth } from '@/lib/auth';
import { normalizeToCanonicalExam } from '@/lib/authorization';
import { isAdminUser, isPaidStudent, getAuthorizedSubjects, buildQuestionQuery, resolveExamForPoll } from '@/lib/pollService';
import { canonicalizeLatex } from '@/lib/questionFormatter';
import { sortSubtopicQuestionsForPolls } from '@/lib/pollOrdering.mjs';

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
        if (!isPaidStudent(user, session) && !isAdmin) {
            return Response.json({
                error: 'Poll Practice is available only for students enrolled in a paid test series.'
            }, { status: 403 });
        }

        const canonicalExam = normalizeToCanonicalExam(user.exam || user.examPreparingFor) || 'NEET';
        const authorizedSubjects = isAdmin
            ? ['Physics', 'Chemistry', 'Mathematics', 'Botany', 'Zoology']
            : getAuthorizedSubjects(canonicalExam);

        const url = new URL(request.url);
        const subject = url.searchParams.get('subject');
        const chapter = url.searchParams.get('chapter');
        const subtopic = url.searchParams.get('subtopic');
        const pollNumber = parseInt(url.searchParams.get('poll') || '1', 10);

        if (!subject || !chapter || isNaN(pollNumber) || pollNumber < 1) {
            return Response.json({ error: 'Invalid parameters. Subject, chapter, and poll number are required.' }, { status: 400 });
        }

        // Validate subject authorization
        const matchedSubject = authorizedSubjects.find(s => s.toLowerCase() === subject.toLowerCase());
        if (!matchedSubject) {
            return Response.json({ error: `Subject ${subject} is not authorized for your enrolled exam (${canonicalExam}).` }, { status: 403 });
        }

        const examForQuery = resolveExamForPoll(canonicalExam, matchedSubject, isAdmin);

        const query = buildQuestionQuery(examForQuery, matchedSubject);
        const fullQuery = {
            ...query,
            chapter: { $regex: `^\\s*${chapter.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, $options: 'i' }
        };
        if (subtopic && subtopic.trim()) {
            const stRegex = { $regex: `^\\s*${subtopic.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, $options: 'i' };
            fullQuery.$and = [
                ...(fullQuery.$and || []),
                { $or: [{ subtopic: stRegex }, { subTopic: stRegex }] }
            ];
        }

        const skipCount = (pollNumber - 1) * 20;

        // Fetch subtopic questions and sort deterministically by difficultyScore DESC -> diagramPriority DESC -> reasoningComplexity DESC -> _id ASC
        const allSubtopicQuestions = await db.collection('questionBank')
            .find(fullQuery)
            .project({
                _id: 1,
                question: 1,
                text: 1,
                options: 1,
                image: 1,
                img: 1,
                difficulty: 1,
                level: 1,
                type: 1,
                questionType: 1,
                exam: 1,
                targetExams: 1,
                explanation: 1,
                difficultyScore: 1,
                difficultyLevel: 1,
                hasDiagram: 1,
                diagramType: 1,
                diagramPriority: 1,
                reasoningComplexity: 1
            })
            .sort({ _id: 1 })
            .toArray();

        const sortedSubtopicQuestions = sortSubtopicQuestionsForPolls(allSubtopicQuestions);
        const rawQuestions = sortedSubtopicQuestions.slice(skipCount, skipCount + 20);

        // Incomplete polls rule: only full 20 questions can form a poll
        if (rawQuestions.length < 20) {
            return Response.json({
                error: `Poll ${pollNumber} is incomplete or does not exist. A poll requires exactly 20 questions.`
            }, { status: 404 });
        }

        // Format questions for student (STRIP correctAnswer and explanation for test-taking integrity)
        const sanitizedQuestions = rawQuestions.map((q, idx) => {
            const qText = canonicalizeLatex(q.question || q.text || '');
            let options = [];

            if (Array.isArray(q.options)) {
                options = q.options.map((opt, oIdx) => {
                    const id = String.fromCharCode(97 + oIdx);
                    const text = typeof opt === 'string' ? opt : (opt?.text || opt?.value || '');
                    return {
                        id,
                        label: id.toUpperCase(),
                        text: canonicalizeLatex(text)
                    };
                });
            } else if (typeof q.options === 'object' && q.options !== null) {
                options = Object.entries(q.options).map(([key, val], oIdx) => ({
                    id: String.fromCharCode(97 + oIdx),
                    label: String.fromCharCode(65 + oIdx),
                    text: canonicalizeLatex(typeof val === 'string' ? val : (val?.text || ''))
                }));
            }

            // Ensure 4 options
            while (options.length < 4) {
                const id = String.fromCharCode(97 + options.length);
                options.push({ id, label: id.toUpperCase(), text: 'N/A' });
            }

            return {
                id: q._id.toString(),
                index: idx + 1,
                questionNumber: skipCount + idx + 1,
                text: qText,
                image: q.image || q.img || '',
                options
            };
        });

        return Response.json({
            exam: canonicalExam,
            subject: matchedSubject,
            chapter,
            pollNumber,
            totalQuestions: 20,
            timeLimitMinutes: 30,
            questions: sanitizedQuestions
        });

    } catch (error) {
        console.error('Error loading poll questions:', error);
        return Response.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
