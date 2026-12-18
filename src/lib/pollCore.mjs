import { CANONICAL_PHYSICS_CHAPTERS } from './physicsMasterTaxonomy.js';
import { CANONICAL_CHEMISTRY_CHAPTERS } from './chemistryMasterTaxonomy.js';
import { CANONICAL_MATHEMATICS_CHAPTERS } from './mathematicsMasterTaxonomy.js';
import { CANONICAL_BOTANY_CHAPTERS } from './botanyMasterTaxonomy.js';
import { CANONICAL_ZOOLOGY_CHAPTERS } from './zoologyMasterTaxonomy.js';
import { sortSubtopicQuestionsForPolls, getPollDifficultyLabel } from './pollOrdering.mjs';

const TAXONOMY_BY_SUBJECT = {
    physics: CANONICAL_PHYSICS_CHAPTERS,
    chemistry: CANONICAL_CHEMISTRY_CHAPTERS,
    mathematics: CANONICAL_MATHEMATICS_CHAPTERS,
    botany: CANONICAL_BOTANY_CHAPTERS,
    zoology: CANONICAL_ZOOLOGY_CHAPTERS
};

function getClassBucket(chObj) {
    const cls = String(chObj?.classLevel || '').trim();
    const name = String(chObj?.chapter || '').trim();
    if (cls === 'Class 11') return 1;
    if (name === 'Sets, Relations, and Functions') return 1;
    if (cls === 'Class 12') return 2;
    return 3;
}

function getNcertOrdering(subject) {
    const list = TAXONOMY_BY_SUBJECT[String(subject || '').trim().toLowerCase()] || [];
    const chapterRank = new Map();
    const subtopicRank = new Map();
    list.forEach((chObj, idx) => {
        const chName = (chObj.chapter || '').trim();
        if (!chName) return;
        const key = chName.toLowerCase();
        chapterRank.set(key, {
            bucket: getClassBucket(chObj),
            order: typeof chObj.order === 'number' ? chObj.order : idx + 1,
            classLevel: chObj.classLevel || ''
        });
        const stMap = new Map();
        (chObj.subtopics || []).forEach((st, sIdx) => {
            stMap.set(String(st).trim().toLowerCase(), sIdx);
        });
        subtopicRank.set(key, stMap);
    });
    return { chapterRank, subtopicRank };
}

export const STANDARD_POLL_QUESTION_COUNT = 20;
export const MARKS_PER_CORRECT_ANSWER = 4;
export const STANDARD_POLL_MAX_MARKS = STANDARD_POLL_QUESTION_COUNT * MARKS_PER_CORRECT_ANSWER; // 80

export const EXAM_SUBJECTS = {
    NEET: ['Physics', 'Chemistry', 'Botany', 'Zoology'],
    JEE_MAIN: ['Physics', 'Chemistry', 'Mathematics'],
    BITSAT: ['Physics', 'Chemistry', 'Mathematics', 'Botany', 'Zoology']
};

export const SUBJECT_ICONS = {
    Physics: '⚡',
    Chemistry: '🧪',
    Mathematics: '📐',
    Botany: '🌿',
    Zoology: '🦁',
    Biology: '🧬'
};

export function normalizeExamCode(exam) {
    if (!exam || Array.isArray(exam)) return '';
    const upper = String(exam).trim().toUpperCase().replace(/[\s-]+/g, '_');
    if (upper.includes('ADVANCE') || upper.includes('BOTH') || upper.includes('ALL') || upper.includes('+') || upper.includes('&')) {
        return '';
    }
    if (upper === 'NEET') return 'NEET';
    if (upper === 'JEE_MAIN' || upper === 'JEE_MAINS' || upper === 'JEEM' || upper === 'JEE') return 'JEE_MAIN';
    if (upper === 'BITSAT') return 'BITSAT';
    return '';
}

export function escapeRegex(value) {
    return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildEmailRegex(email) {
    const clean = String(email || '').trim();
    if (!clean) return null;
    return new RegExp(`^${escapeRegex(clean)}$`, 'i');
}

export function isAdminUser(user, session = null) {
    const adminEmails = (process.env.ADMIN_EMAILS || 'itsvikash143@gmail.com,cvksir07@gmail.com')
        .split(',')
        .map(e => e.trim().toLowerCase())
        .filter(Boolean);
    const email = (user?.email || session?.user?.email || '').trim().toLowerCase();
    return Boolean(
        session?.user?.isAdmin ||
        user?.role === 'admin' ||
        user?.isAdmin === true ||
        (email && adminEmails.includes(email))
    );
}

export function isPaidStudent(user, session = null) {
    if (!user && !session) return false;
    if (isAdminUser(user, session)) return true;
    if (!user) return false;
    if (user.accountStatus === 'SUSPENDED' || user.accountStatus === 'PENDING_APPROVAL') return false;
    const isPaid = user.paymentStatus === 'CONFIRMED' || user.paymentStatus === 'PAID';
    if (!isPaid) return false;
    if (user.authorizationExpiryDate) {
        const expiryMs = new Date(user.authorizationExpiryDate).getTime();
        if (isNaN(expiryMs) || Date.now() > expiryMs) return false;
    }
    return true;
}

export function getAuthorizedSubjects(userExam) {
    const canonical = normalizeExamCode(userExam);
    return EXAM_SUBJECTS[canonical] || [];
}

export function resolveExamForPoll(canonicalExam, subject, isAdmin = false) {
    const baseExam = normalizeExamCode(canonicalExam) || 'NEET';
    if (isAdmin && subject) {
        if (/^mathematics$/i.test(subject.trim())) return 'JEE_MAIN';
        if (/^(botany|zoology)$/i.test(subject.trim())) return 'NEET';
    }
    return baseExam;
}

export function buildPollId(exam, subject, chapter, pollNumber, subtopic = null) {
    const e = (normalizeExamCode(exam) || String(exam || 'NEET').trim().toUpperCase())
        .replace(/[^A-Z0-9]+/g, '_');
    const s = String(subject || '').trim().toLowerCase();
    const c = String(chapter || '').trim().toLowerCase();
    const st = subtopic ? String(subtopic).trim().toLowerCase() : '';
    const n = Number(pollNumber) || 1;
    return st ? `${e}::${s}::${c}::${st}::${n}` : `${e}::${s}::${c}::${n}`;
}

export function buildQuestionQuery(userExam, subject) {
    const canonical = normalizeExamCode(userExam);
    const subRegex = new RegExp(`^${subject}$`, 'i');

    if (canonical === 'NEET') {
        return {
            subject: subRegex,
            $or: [
                { exam: /neet/i },
                { targetExams: { $in: [/^neet$/i] } }
            ]
        };
    }

    if (canonical === 'JEE_MAIN') {
        return {
            subject: subRegex,
            $or: [
                { exam: /jee/i },
                { targetExams: { $in: [/^jee/i] } }
            ]
        };
    }

    if (canonical === 'BITSAT') {
        if (/^botany$/i.test(subject)) {
            return {
                $or: [
                    { subject: /^botany$/i },
                    { subject: /^biology$/i, chapter: { $in: ['Plant Physiology', 'Reproduction in Plants', 'Diversity in Living World', 'Cell Structure and Function', 'Ecology and Environment', 'Genetics and Evolution', 'Biology and Human Welfare'] } }
                ]
            };
        }
        if (/^zoology$/i.test(subject)) {
            return {
                $or: [
                    { subject: /^zoology$/i },
                    { subject: /^biology$/i, chapter: { $in: ['Human Physiology', 'Reproduction', 'Diversity in Living World', 'Cell Structure and Function', 'Ecology and Environment', 'Genetics and Evolution', 'Biology and Human Welfare'] } }
                ]
            };
        }

        return {
            subject: subRegex,
            $or: [
                { exam: /bitsat/i },
                { targetExams: { $in: [/^bitsat$/i] } }
            ]
        };
    }

    return { subject: subRegex };
}

export function defaultNormalizeCorrectOption(ans, options = []) {
    if (ans === undefined || ans === null) return 'a';
    if (typeof ans === 'number') {
        if (ans >= 0 && ans <= 3 && Number.isInteger(ans)) return String.fromCharCode(97 + ans);
        if (ans === 4) return 'd';
        return 'a';
    }
    if (typeof ans === 'string') {
        const lower = ans.trim().toLowerCase();
        if (['a', 'b', 'c', 'd'].includes(lower)) return lower;
        const optLetterMatch = lower.match(/^(?:option\s*)?\(?([a-d])\)?\.?$/i);
        if (optLetterMatch) return optLetterMatch[1].toLowerCase();
        if (Array.isArray(options) && options.length > 0) {
            const optIdx = options.findIndex((opt) => {
                const optText = (typeof opt === 'string' ? opt : (opt?.text || opt?.value || '')).trim().toLowerCase();
                if (optText === lower) return true;
                const cleanOpt = optText.replace(/\$/g, '').replace(/\\text\{([^}]+)\}/g, '$1').replace(/\s+/g, '');
                const cleanAns = lower.replace(/\$/g, '').replace(/\\text\{([^}]+)\}/g, '$1').replace(/\s+/g, '');
                return cleanOpt.length > 0 && cleanOpt === cleanAns;
            });
            if (optIdx >= 0 && optIdx < 4) return String.fromCharCode(97 + optIdx);
        }
        if (lower === '0') return 'a';
        if (lower === '1') return 'b';
        if (lower === '2') return 'c';
        if (lower === '3' || lower === '4') return 'd';
        if (lower.length > 0 && ['a', 'b', 'c', 'd'].includes(lower[0])) return lower[0];
    }
    return 'a';
}

let indexesInitialized = false;
let indexInitPromise = null;

export async function ensurePollProgressIndexes(db) {
    if (indexesInitialized) return;
    if (indexInitPromise) return indexInitPromise;

    indexInitPromise = (async () => {
        try {
            const completions = db.collection('pollCompletions');
            const submissions = db.collection('pollSubmissions');

            const missingIdentity = await completions.countDocuments({
                $or: [
                    { studentId: { $exists: false } },
                    { studentId: null },
                    { pollId: { $exists: false } },
                    { pollId: null }
                ]
            });

            if (missingIdentity === 0) {
                await completions.createIndex(
                    { studentId: 1, pollId: 1 },
                    { unique: true, name: 'uniq_student_poll', background: true }
                );
            }

            await Promise.all([
                completions.createIndex(
                    { studentId: 1, exam: 1, subject: 1 },
                    { name: 'idx_student_exam_subject', background: true }
                ),
                completions.createIndex(
                    { userEmail: 1, exam: 1 },
                    { name: 'userEmail_1_exam_1', background: true }
                ),
                submissions.createIndex(
                    { studentId: 1, pollId: 1, submittedAt: -1 },
                    { name: 'idx_sub_student_poll_date', background: true }
                ),
                submissions.createIndex(
                    { studentId: 1, exam: 1, subject: 1, submittedAt: -1 },
                    { name: 'idx_sub_student_exam_subject', background: true }
                ),
                submissions.createIndex(
                    { studentId: 1, pollId: 1, idempotencyKey: 1 },
                    {
                        unique: true,
                        name: 'uniq_sub_idempotency',
                        background: true,
                        partialFilterExpression: { idempotencyKey: { $type: 'string' } }
                    }
                )
            ]);

            if (missingIdentity === 0) {
                indexesInitialized = true;
            }
        } catch (err) {
            console.warn('Poll index initialization notice:', err?.message || err);
        } finally {
            indexInitPromise = null;
        }
    })();

    return indexInitPromise;
}

export function formatProgressRecord(doc) {
    if (!doc) return null;
    const totalMarks = typeof doc.totalMarks === 'number' && doc.totalMarks > 0
        ? doc.totalMarks
        : STANDARD_POLL_MAX_MARKS;
    const hasValidScore = typeof doc.latestScore === 'number' && Number.isFinite(doc.latestScore) && !doc.scoreUnavailable;
    const latestScore = hasValidScore ? doc.latestScore : null;
    const percentage = hasValidScore
        ? (typeof doc.percentage === 'number' && Number.isFinite(doc.percentage)
            ? doc.percentage
            : Number(((latestScore / totalMarks) * 100).toFixed(2)))
        : null;

    return {
        pollId: doc.pollId || buildPollId(doc.exam, doc.subject, doc.chapter, doc.pollNumber),
        studentId: doc.studentId || null,
        exam: doc.exam,
        subject: doc.subject,
        chapter: doc.chapter,
        pollNumber: Number(doc.pollNumber),
        isCompleted: doc.isCompleted !== false,
        latestScore,
        totalMarks,
        percentage,
        scoreUnavailable: !hasValidScore,
        attemptCount: typeof doc.attemptCount === 'number' && doc.attemptCount > 0 ? doc.attemptCount : 1,
        latestAttemptAt: doc.latestAttemptAt || doc.completedAt || null,
        updatedAt: doc.updatedAt || doc.completedAt || null
    };
}

export async function fetchStudentProgressMap(db, user, filterOpts = {}) {
    const studentId = user?._id ? user._id.toString() : null;
    const emailRegex = buildEmailRegex(user?.email);

    const identityClauses = [];
    if (studentId) identityClauses.push({ studentId });
    if (emailRegex) identityClauses.push({ userEmail: emailRegex });

    if (identityClauses.length === 0) {
        return { records: [], byPollId: new Map(), byCompositeKey: new Map(), bySubjectKey: new Map() };
    }

    const query = { $or: identityClauses };
    if (Array.isArray(filterOpts.pollIds) && filterOpts.pollIds.length > 0) {
        query.pollId = { $in: filterOpts.pollIds };
    }
    if (filterOpts.subject) {
        query.subject = new RegExp(`^${escapeRegex(filterOpts.subject.trim())}$`, 'i');
    }

    const rawDocs = await db.collection('pollCompletions').find(query).toArray();
    const records = rawDocs.map(formatProgressRecord).filter(Boolean);

    const byPollId = new Map();
    const byCompositeKey = new Map();
    const bySubjectKey = new Map();

    for (const rec of records) {
        byPollId.set(rec.pollId, rec);
        const composite = `${String(rec.exam || '').toUpperCase()}::${String(rec.subject || '').trim().toLowerCase()}::${String(rec.chapter || '').trim().toLowerCase()}::${rec.pollNumber}`;
        byCompositeKey.set(composite, rec);
        const subKey = `${String(rec.subject || '').trim().toLowerCase()}:${String(rec.chapter || '').trim().toLowerCase()}:${rec.pollNumber}`;
        const prev = bySubjectKey.get(subKey);
        if (!prev || (rec.latestAttemptAt && (!prev.latestAttemptAt || new Date(rec.latestAttemptAt) > new Date(prev.latestAttemptAt)))) {
            bySubjectKey.set(subKey, rec);
        }
    }

    return { records, byPollId, byCompositeKey, bySubjectKey };
}

export function lookupPollProgress(maps, examForPoll, subject, chapter, pollNumber, fallbackExam = null, subtopic = null) {
    const pid = buildPollId(examForPoll, subject, chapter, pollNumber, subtopic);
    if (maps.byPollId.has(pid)) return maps.byPollId.get(pid);

    if (fallbackExam && fallbackExam !== examForPoll) {
        const altPid = buildPollId(fallbackExam, subject, chapter, pollNumber, subtopic);
        if (maps.byPollId.has(altPid)) return maps.byPollId.get(altPid);
    }

    if (subtopic) return null;

    const composite = `${String(examForPoll || '').toUpperCase()}::${String(subject || '').trim().toLowerCase()}::${String(chapter || '').trim().toLowerCase()}::${Number(pollNumber)}`;
    if (maps.byCompositeKey.has(composite)) return maps.byCompositeKey.get(composite);

    const subKey = `${String(subject || '').trim().toLowerCase()}:${String(chapter || '').trim().toLowerCase()}:${Number(pollNumber)}`;
    return maps.bySubjectKey.get(subKey) || null;
}

const subjectMetaMemoryCache = new Map();
const SUBJECT_META_TTL_MS = 5 * 60 * 1000;

export async function getSubjectChaptersMetadata(db, examForQuery, subject) {
    const cacheKey = `v5:${examForQuery}:${subject.toLowerCase()}`;
    let cachedSubjectData = subjectMetaMemoryCache.get(cacheKey);

    if (cachedSubjectData && Date.now() - cachedSubjectData.timestamp <= SUBJECT_META_TTL_MS) {
        return cachedSubjectData.chapters;
    }

    const dbCache = await db.collection('pollMetadataCache').findOne({ _id: cacheKey });
    const dbCacheAge = dbCache?.updatedAt ? (Date.now() - new Date(dbCache.updatedAt).getTime()) : Infinity;
    if (dbCache?.chapters?.length > 0 && dbCacheAge <= SUBJECT_META_TTL_MS) {
        cachedSubjectData = { timestamp: Date.now(), chapters: dbCache.chapters };
        subjectMetaMemoryCache.set(cacheKey, cachedSubjectData);
        return dbCache.chapters;
    }

    const query = buildQuestionQuery(examForQuery, subject);
    const questions = await db.collection('questionBank').find(
        { ...query, chapter: { $exists: true, $nin: ['', null] } },
        {
            projection: {
                chapter: 1,
                subtopic: 1,
                subTopic: 1,
                type: 1,
                questionType: 1,
                difficulty: 1,
                level: 1,
                exam: 1,
                targetExams: 1,
                question: 1,
                text: 1,
                image: 1,
                img: 1,
                difficultyScore: 1,
                difficultyLevel: 1,
                hasDiagram: 1,
                diagramType: 1,
                diagramPriority: 1,
                reasoningComplexity: 1
            }
        }
    ).sort({ _id: 1 }).toArray();

    const byChapter = {};
    for (const q of questions) {
        const ch = (q.chapter || '').trim();
        const st = (q.subtopic || q.subTopic || '').trim();
        if (!ch || !st) continue;
        if (!byChapter[ch]) byChapter[ch] = {};
        if (!byChapter[ch][st]) byChapter[ch][st] = [];
        byChapter[ch][st].push(q);
    }

    const { chapterRank, subtopicRank } = getNcertOrdering(subject);
    const sortedChapterNames = Object.keys(byChapter).sort((a, b) => {
        const ra = chapterRank.get(a.toLowerCase());
        const rb = chapterRank.get(b.toLowerCase());
        if (ra && rb) {
            if (ra.bucket !== rb.bucket) return ra.bucket - rb.bucket;
            if (ra.order !== rb.order) return ra.order - rb.order;
        } else if (ra) {
            return -1;
        } else if (rb) {
            return 1;
        }
        return a.localeCompare(b);
    });
    const chaptersList = sortedChapterNames.map(chapterName => {
        const subMap = byChapter[chapterName];
        const stOrderMap = subtopicRank.get(chapterName.toLowerCase());
        const sortedSubtopics = Object.keys(subMap).sort((a, b) => {
            const ia = stOrderMap?.get(a.toLowerCase());
            const ib = stOrderMap?.get(b.toLowerCase());
            if (ia !== undefined && ib !== undefined) return ia - ib;
            if (ia !== undefined) return -1;
            if (ib !== undefined) return 1;
            return a.localeCompare(b);
        });

        const subtopics = sortedSubtopics.map(subtopicName => {
            const qs = sortSubtopicQuestionsForPolls(subMap[subtopicName]);
            const totalQuestions = qs.length;
            const totalPolls = Math.floor(totalQuestions / STANDARD_POLL_QUESTION_COUNT);

            const polls = [];
            for (let i = 1; i <= totalPolls; i++) {
                const slice = qs.slice((i - 1) * STANDARD_POLL_QUESTION_COUNT, i * STANDARD_POLL_QUESTION_COUNT);
                const isAllAR = slice.length === STANDARD_POLL_QUESTION_COUNT && slice.every(q =>
                    /assertion/i.test(q.type || '') || /assertion/i.test(q.questionType || '')
                );
                const avgScore = slice.reduce((acc, q) => acc + (q.difficultyScore || 2), 0) / (slice.length || 1);
                const computedDiffLabel = getPollDifficultyLabel(avgScore);
                const diagramCount = slice.filter(q => q.hasDiagram).length;

                let colorType = 'default';
                let difficulty = computedDiffLabel;
                if (isAllAR) {
                    colorType = 'yellow';
                    difficulty = 'Assertion–Reasoning';
                } else if (avgScore >= 2.5) {
                    colorType = 'orange';
                    difficulty = computedDiffLabel;
                }

                polls.push({
                    pollNumber: i,
                    startQ: (i - 1) * STANDARD_POLL_QUESTION_COUNT + 1,
                    endQ: i * STANDARD_POLL_QUESTION_COUNT,
                    colorType,
                    difficulty,
                    avgDifficultyScore: Number(avgScore.toFixed(2)),
                    diagramCount,
                    totalQuestions: STANDARD_POLL_QUESTION_COUNT,
                    durationMinutes: 30
                });
            }

            return {
                subtopic: subtopicName,
                totalQuestions,
                totalPolls,
                hasPolls: totalPolls > 0,
                polls
            };
        });

        const totalSubtopics = subtopics.length;
        const totalPolls = subtopics.reduce((acc, st) => acc + st.totalPolls, 0);
        const totalQuestions = subtopics.reduce((acc, st) => acc + st.totalQuestions, 0);

        return {
            chapter: chapterName,
            classLevel: chapterRank.get(chapterName.toLowerCase())?.classLevel || '',
            totalSubtopics,
            totalQuestions,
            totalPolls,
            hasPolls: totalPolls > 0,
            subtopics
        };
    });

    subjectMetaMemoryCache.set(cacheKey, { timestamp: Date.now(), chapters: chaptersList });
    db.collection('pollMetadataCache').updateOne(
        { _id: cacheKey },
        { $set: { chapters: chaptersList, updatedAt: new Date() } },
        { upsert: true }
    ).catch(() => {});

    return chaptersList;
}

export function validatePollSubmissionPayload({ body, authorizedSubjects, idempotencyHeader = null }) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return { valid: false, status: 400, error: 'Invalid submission payload.' };
    }

    if (body.isIncomplete === true || String(body.status || '').toUpperCase() === 'INCOMPLETE') {
        return { valid: false, status: 400, error: 'Incomplete submissions cannot be recorded.' };
    }

    const {
        subject,
        chapter,
        subtopic = null,
        pollNumber,
        answers,
        timeTakenSeconds = 0,
        testAttemptId = null,
        idempotencyKey: bodyIdempotencyKey = null,
        violationCount = 0,
        violations = []
    } = body;

    if (!subject || typeof subject !== 'string' || !subject.trim()) {
        return { valid: false, status: 400, error: 'Subject is required.' };
    }
    if (!chapter || typeof chapter !== 'string' || !chapter.trim()) {
        return { valid: false, status: 400, error: 'Chapter is required.' };
    }

    const parsedPollNumber = Number(pollNumber);
    if (!Number.isInteger(parsedPollNumber) || parsedPollNumber < 1) {
        return { valid: false, status: 400, error: 'Valid positive poll number is required.' };
    }

    if (answers === undefined || answers === null || typeof answers !== 'object' || Array.isArray(answers)) {
        return { valid: false, status: 400, error: 'Submitted answers object is required.' };
    }

    const matchedSubject = authorizedSubjects.find(s => s.toLowerCase() === subject.trim().toLowerCase());
    if (!matchedSubject) {
        return { valid: false, status: 403, error: 'Subject not authorized.' };
    }

    const normalizedAnswers = {};
    const validChoices = new Set(['a', 'b', 'c', 'd']);
    for (const [qId, rawChoice] of Object.entries(answers)) {
        if (!qId || typeof qId !== 'string') {
            return { valid: false, status: 400, error: 'Invalid question identifier in answers.' };
        }
        if (rawChoice === null || rawChoice === undefined || rawChoice === '') continue;
        const cleanChoice = String(rawChoice).trim().toLowerCase();
        if (!validChoices.has(cleanChoice)) {
            return { valid: false, status: 400, error: `Invalid answer choice "${rawChoice}" for question ${qId}.` };
        }
        normalizedAnswers[qId] = cleanChoice;
    }

    const rawIdempotencyKey = idempotencyHeader || bodyIdempotencyKey || testAttemptId || null;
    const idempotencyKey = rawIdempotencyKey && String(rawIdempotencyKey).trim()
        ? String(rawIdempotencyKey).trim()
        : null;

    const cleanTimeTaken = Number.isFinite(Number(timeTakenSeconds)) && Number(timeTakenSeconds) >= 0
        ? Math.floor(Number(timeTakenSeconds))
        : 0;

    return {
        valid: true,
        matchedSubject,
        chapter: chapter.trim(),
        subtopic: subtopic && typeof subtopic === 'string' && subtopic.trim() ? subtopic.trim() : null,
        pollNumber: parsedPollNumber,
        normalizedAnswers,
        timeTakenSeconds: cleanTimeTaken,
        idempotencyKey,
        violationCount: Number(violationCount) || 0,
        violations: Array.isArray(violations) ? violations : []
    };
}

export function evaluatePollAttempt({
    rawQuestions,
    normalizedAnswers,
    timeTakenSeconds = 0,
    skipCount = 0,
    canonicalizeText = s => (s || ''),
    normalizeAnswer = defaultNormalizeCorrectOption
}) {
    if (!Array.isArray(rawQuestions) || rawQuestions.length !== STANDARD_POLL_QUESTION_COUNT) {
        throw new Error('Poll must contain exactly 20 questions for valid evaluation.');
    }

    let attempted = 0;
    let correct = 0;
    let wrong = 0;
    let unattempted = 0;

    const questionsWithAnalysis = rawQuestions.map((q, idx) => {
        const qId = q._id.toString();
        const studentAns = normalizedAnswers[qId] || null;
        const correctOpt = normalizeAnswer(q.correctAnswer ?? q.correctOption ?? q.answer, q.options);

        let result = 'Unattempted';
        let marks = 0;

        if (studentAns) {
            attempted++;
            if (studentAns === correctOpt) {
                correct++;
                marks = MARKS_PER_CORRECT_ANSWER;
                result = 'Correct';
            } else {
                wrong++;
                marks = 0;
                result = 'Wrong';
            }
        } else {
            unattempted++;
        }

        let options = [];
        if (Array.isArray(q.options)) {
            options = q.options.map((opt, oIdx) => ({
                id: String.fromCharCode(97 + oIdx),
                label: String.fromCharCode(65 + oIdx),
                text: canonicalizeText(typeof opt === 'string' ? opt : (opt?.text || opt?.value || ''))
            }));
        } else if (typeof q.options === 'object' && q.options !== null) {
            options = Object.entries(q.options).map(([, val], oIdx) => ({
                id: String.fromCharCode(97 + oIdx),
                label: String.fromCharCode(65 + oIdx),
                text: canonicalizeText(typeof val === 'string' ? val : (val?.text || ''))
            }));
        }

        while (options.length < 4) {
            const id = String.fromCharCode(97 + options.length);
            options.push({ id, label: id.toUpperCase(), text: 'N/A' });
        }

        return {
            id: qId,
            index: idx + 1,
            questionNumber: skipCount + idx + 1,
            text: canonicalizeText(q.question || q.text || ''),
            image: q.image || q.img || '',
            options,
            studentAnswer: studentAns ? studentAns.toUpperCase() : '—',
            correctAnswer: correctOpt.toUpperCase(),
            result,
            marks,
            explanation: canonicalizeText(q.explanation || 'No explanation provided for this question.')
        };
    });

    const marksObtained = correct * MARKS_PER_CORRECT_ANSWER;
    const maxMarks = rawQuestions.length * MARKS_PER_CORRECT_ANSWER;
    const percentage = Number(((marksObtained / maxMarks) * 100).toFixed(2));
    const accuracy = attempted > 0 ? Number(((correct / attempted) * 100).toFixed(2)) : 0;

    const mins = Math.floor(timeTakenSeconds / 60);
    const secs = timeTakenSeconds % 60;
    const timeTakenFormatted = `${mins} min ${secs} sec`;

    return {
        summary: {
            totalQuestions: rawQuestions.length,
            attempted,
            correct,
            wrong,
            unattempted,
            marksObtained,
            maxMarks,
            percentage,
            accuracy,
            timeTakenFormatted,
            timeTakenSeconds
        },
        questionsWithAnalysis
    };
}

export async function recordPollSubmission({
    db,
    user,
    canonicalExam,
    matchedSubject,
    chapter,
    subtopic = null,
    pollNumber,
    isAdmin = false,
    normalizedAnswers,
    timeTakenSeconds = 0,
    idempotencyKey = null,
    violationCount = 0,
    violations = [],
    canonicalizeText = s => (s || ''),
    normalizeAnswer = defaultNormalizeCorrectOption
}) {
    await ensurePollProgressIndexes(db);

    const examForPoll = resolveExamForPoll(canonicalExam, matchedSubject, isAdmin);
    const questionQuery = buildQuestionQuery(examForPoll, matchedSubject);
    const chapterRegex = new RegExp(`^\\s*${escapeRegex(chapter)}\\s*$`, 'i');
    const subtopicClean = subtopic ? String(subtopic).trim() : null;
    const subtopicRegex = subtopicClean ? new RegExp(`^\\s*${escapeRegex(subtopicClean)}\\s*$`, 'i') : null;
    const skipCount = (pollNumber - 1) * STANDARD_POLL_QUESTION_COUNT;

    const fullQuery = { ...questionQuery, chapter: chapterRegex };
    if (subtopicRegex) {
        fullQuery.$and = [
            ...(fullQuery.$and || []),
            { $or: [{ subtopic: subtopicRegex }, { subTopic: subtopicRegex }] }
        ];
    }

    const allSubtopicQuestions = await db.collection('questionBank')
        .find(fullQuery)
        .sort({ _id: 1 })
        .toArray();

    const sortedSubtopicQuestions = sortSubtopicQuestionsForPolls(allSubtopicQuestions);
    const rawQuestions = sortedSubtopicQuestions.slice(skipCount, skipCount + STANDARD_POLL_QUESTION_COUNT);

    if (rawQuestions.length < STANDARD_POLL_QUESTION_COUNT) {
        return {
            ok: false,
            status: 400,
            error: 'Poll is incomplete or questions could not be retrieved.'
        };
    }

    const canonicalChapter = (rawQuestions[0]?.chapter || chapter).trim();
    const canonicalSubtopic = subtopicClean ? (rawQuestions[0]?.subtopic || rawQuestions[0]?.subTopic || subtopicClean).trim() : null;
    const studentId = user._id.toString();
    const normalizedEmail = String(user.email || '').trim().toLowerCase();
    const pollId = buildPollId(examForPoll, matchedSubject, canonicalChapter, pollNumber, canonicalSubtopic);
    const emailRegex = buildEmailRegex(normalizedEmail);

    const completionsCol = db.collection('pollCompletions');
    const submissionsCol = db.collection('pollSubmissions');

    const buildDeduplicatedResponse = async (existingSub) => {
        const evalOut = evaluatePollAttempt({
            rawQuestions,
            normalizedAnswers: existingSub.answers || {},
            timeTakenSeconds: existingSub.timeTakenSeconds ?? timeTakenSeconds,
            skipCount,
            canonicalizeText,
            normalizeAnswer
        });
        const existingProgress = await completionsCol.findOne({ studentId, pollId });
        return {
            ok: true,
            deduplicated: true,
            summary: {
                ...evalOut.summary,
                attemptNumber: existingSub.attemptNumber
            },
            progress: formatProgressRecord(existingProgress || {
                studentId,
                pollId,
                exam: examForPoll,
                subject: matchedSubject,
                chapter: canonicalChapter,
                pollNumber,
                isCompleted: true,
                latestScore: existingSub.score,
                totalMarks: existingSub.totalMarks,
                percentage: existingSub.percentage,
                scoreUnavailable: false,
                attemptCount: existingSub.attemptNumber,
                latestAttemptAt: existingSub.submittedAt
            }),
            questionsWithAnalysis: evalOut.questionsWithAnalysis
        };
    };

    if (idempotencyKey) {
        const existingSub = await submissionsCol.findOne({ studentId, pollId, idempotencyKey });
        if (existingSub) {
            return buildDeduplicatedResponse(existingSub);
        }
    }

    const evaluated = evaluatePollAttempt({
        rawQuestions,
        normalizedAnswers,
        timeTakenSeconds,
        skipCount,
        canonicalizeText,
        normalizeAnswer
    });
    const { summary, questionsWithAnalysis } = evaluated;

    let currentProgress = await completionsCol.findOne({ studentId, pollId });
    if (!currentProgress && emailRegex && !canonicalSubtopic) {
        const legacyDoc = await completionsCol.findOne({
            userEmail: emailRegex,
            subject: new RegExp(`^${escapeRegex(matchedSubject)}$`, 'i'),
            chapter: chapterRegex,
            pollNumber
        });
        if (legacyDoc) {
            await completionsCol.updateOne(
                { _id: legacyDoc._id },
                {
                    $set: {
                        studentId,
                        pollId,
                        userEmail: normalizedEmail,
                        exam: examForPoll,
                        subject: matchedSubject,
                        chapter: canonicalChapter,
                        pollNumber
                    }
                }
            );
            currentProgress = await completionsCol.findOne({ _id: legacyDoc._id });
        }
    }

    const priorSubmissionsCount = await submissionsCol.countDocuments({ studentId, pollId });
    const currentAttemptCount = typeof currentProgress?.attemptCount === 'number'
        ? currentProgress.attemptCount
        : (currentProgress ? 1 : 0);
    const nextAttemptNumber = Math.max(currentAttemptCount, priorSubmissionsCount) + 1;
    const now = new Date();

    const submissionDoc = {
        studentId,
        userEmail: normalizedEmail,
        pollId,
        exam: examForPoll,
        subject: matchedSubject,
        chapter: canonicalChapter,
        ...(canonicalSubtopic ? { subtopic: canonicalSubtopic } : {}),
        pollNumber,
        attemptNumber: nextAttemptNumber,
        score: summary.marksObtained,
        totalMarks: summary.maxMarks,
        percentage: summary.percentage,
        attempted: summary.attempted,
        correct: summary.correct,
        wrong: summary.wrong,
        unattempted: summary.unattempted,
        accuracy: summary.accuracy,
        timeTakenSeconds,
        answers: normalizedAnswers,
        evaluationStatus: 'EVALUATED',
        violationCount,
        violations,
        submittedAt: now,
        createdAt: now,
        ...(idempotencyKey ? { idempotencyKey } : {})
    };

    let insertedSubmissionId = null;
    try {
        const insertRes = await submissionsCol.insertOne(submissionDoc);
        insertedSubmissionId = insertRes.insertedId;
    } catch (err) {
        if (err?.code === 11000 && idempotencyKey) {
            const existingSub = await submissionsCol.findOne({ studentId, pollId, idempotencyKey });
            if (existingSub) {
                return buildDeduplicatedResponse(existingSub);
            }
        }
        throw err;
    }

    try {
        const setFields = {
            studentId,
            userEmail: normalizedEmail,
            pollId,
            exam: examForPoll,
            subject: matchedSubject,
            chapter: canonicalChapter,
            ...(canonicalSubtopic ? { subtopic: canonicalSubtopic } : {}),
            pollNumber,
            isCompleted: true,
            latestScore: summary.marksObtained,
            totalMarks: summary.maxMarks,
            percentage: summary.percentage,
            scoreUnavailable: false,
            latestAttemptAt: now,
            latestSubmissionId: insertedSubmissionId.toString(),
            lastAttemptRequestId: idempotencyKey,
            completedAt: now,
            testAttemptId: idempotencyKey,
            violationCount,
            violations,
            updatedAt: now
        };

        const hasNumericAttemptCount = typeof currentProgress?.attemptCount === 'number';
        const updateOp = hasNumericAttemptCount || !currentProgress
            ? { $set: setFields, $inc: { attemptCount: 1 } }
            : { $set: { ...setFields, attemptCount: nextAttemptNumber } };

        const updatedDoc = await completionsCol.findOneAndUpdate(
            { studentId, pollId },
            updateOp,
            { upsert: true, returnDocument: 'after' }
        );

        const formattedProgress = formatProgressRecord(updatedDoc);

        return {
            ok: true,
            deduplicated: false,
            summary: {
                ...summary,
                attemptNumber: formattedProgress.attemptCount
            },
            progress: formattedProgress,
            questionsWithAnalysis
        };
    } catch (progressErr) {
        if (insertedSubmissionId) {
            await submissionsCol.deleteOne({ _id: insertedSubmissionId }).catch(() => {});
        }
        throw progressErr;
    }
}
