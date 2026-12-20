import { promises as fs } from 'fs';
import path from 'path';
import crypto from 'crypto';
import { auth } from '@/lib/auth';
import clientPromise from '@/lib/mongodb';
import { normalizeCanonicalDifficulty } from '@/lib/difficulty';

// Path to custom tests JSON
const dataFilePath = path.join(process.cwd(), 'src/data/tests', 'custom_tests.json');

// ── In-memory cache + in-flight coalescing ──────────────────────────────────
let _cache = null;
let _cacheAt = 0;
const CACHE_TTL_MS = 60_000; // 60 seconds
const _subtopicCache = new Map();
const _inFlightSubtopics = new Map();
let _inFlightJeeSubject = null;
const _responseCache = new Map(); // key -> { body: string, etag: string, at: number }

async function getDynamicSubtopicTests(exam) {
    const now = Date.now();
    const cached = _subtopicCache.get(exam);
    if (cached && (now - cached.at) < CACHE_TTL_MS) {
        return cached.data;
    }

    if (_inFlightSubtopics.has(exam)) {
        return _inFlightSubtopics.get(exam);
    }

    const promise = (async () => {
        // Case-sensitive anchored prefix uses the testId B-tree index range scan
        const prefixRegex = exam === 'neet' ? /^neet-SUBTOPIC/ : /^jee-mains-SUBTOPIC/;
        const isNeet = exam === 'neet';
        const client = await clientPromise;
        const db = client.db();

        const matchStage = {
            testId: prefixRegex,
            isActive: { $ne: false }
        };
        if (isNeet) {
            matchStage.subject = { $in: ['Physics', 'Chemistry', 'Botany', 'Zoology'] };
        }

        const papers = await db.collection('testPapers').aggregate([
            {
                $match: matchStage
            },
            {
                $project: {
                    testId: 1,
                    title: 1,
                    exam: 1,
                    type: 1,
                    subject: 1,
                    chapter: 1,
                    subtopic: 1,
                    subTopic: 1,
                    classGrade: 1,
                    duration: 1,
                    totalMarks: 1,
                    difficulty: 1,
                    questionsCount: { $size: { $ifNull: ['$questions', []] } }
                }
            },
            { $match: { questionsCount: { $gt: 0 } } },
            { $sort: { subject: 1, chapter: 1, questionsCount: -1, title: 1, testId: 1 } }
        ]).toArray();

        const normKeyPart = (s) => s.toLowerCase().replace(/&/g, ' and ').replace(/[,.:;]+/g, ' ').replace(/\s+/g, ' ').trim();
        const seenKeys = new Set();
        const tests = [];
        for (const p of papers) {
            const subtopicName = (p.subtopic || p.subTopic || p.title || '').trim();
            const subjectName = (p.subject || '').trim();
            const chapterName = (p.chapter || '').trim();
            if (!subjectName || !chapterName || !subtopicName) continue;

            const dedupKey = `${subjectName.toLowerCase()}||${normKeyPart(chapterName)}||${normKeyPart(subtopicName)}`;
            if (seenKeys.has(dedupKey)) continue;
            seenKeys.add(dedupKey);

            tests.push({
                id: p.testId,
                testId: p.testId,
                title: p.title || subtopicName,
                type: 'SUBTOPIC',
                subject: subjectName,
                chapter: chapterName,
                subtopic: subtopicName,
                classGrade: p.classGrade || 'All Test',
                year: 2027,
                category: exam,
                duration: p.duration || 60,
                totalMarks: p.totalMarks || (p.questionsCount * 4),
                questionsCount: p.questionsCount || (isNeet ? 45 : 25),
                difficulty: normalizeCanonicalDifficulty(p.difficulty, { fallback: null }),
                description: `Subtopic Practice Test for ${subtopicName} (${chapterName})`
            });
        }

        _subtopicCache.set(exam, { data: tests, at: Date.now() });
        return tests;
    })().finally(() => {
        _inFlightSubtopics.delete(exam);
    });

    _inFlightSubtopics.set(exam, promise);
    return promise;
}

const _jeeSubjectCache = { data: null, at: 0 };

async function getDynamicJeeSubjectTests() {
    const now = Date.now();
    if (_jeeSubjectCache.data && (now - _jeeSubjectCache.at) < CACHE_TTL_MS) {
        return _jeeSubjectCache.data;
    }

    if (_inFlightJeeSubject) {
        return _inFlightJeeSubject;
    }

    _inFlightJeeSubject = (async () => {
        const client = await clientPromise;
        const db = client.db();
        const papers = await db.collection('testPapers').aggregate([
            {
                $match: {
                    exam: { $regex: /jee/i },
                    $or: [{ type: { $regex: /^subject/i } }, { testId: { $regex: /-SUBJECT-/i } }],
                    isActive: { $ne: false }
                }
            },
            {
                $project: {
                    testId: 1,
                    title: 1,
                    subject: 1,
                    classGrade: 1,
                    class: 1,
                    chapters: 1,
                    chapter: 1,
                    duration: 1,
                    totalMarks: 1,
                    difficulty: 1,
                    description: 1,
                    questionsCount: { $size: { $ifNull: ['$questions', []] } }
                }
            },
            { $match: { questionsCount: { $gt: 0 } } },
            { $sort: { subject: 1, testId: 1 } }
        ]).toArray();

        const tests = papers.map(p => {
            const inferredClass = p.testId?.endsWith('-11') ? '11' : (p.testId?.endsWith('-12') ? '12' : (p.classGrade || p.class || 'All Test'));
            const chapters = Array.isArray(p.chapters) && p.chapters.length > 0 ? p.chapters : (p.chapter ? [p.chapter] : []);
            return {
                id: p.testId,
                testId: p.testId,
                title: p.title || p.testId,
                type: 'SUBJECT',
                subject: p.subject,
                classGrade: inferredClass,
                chapters,
                syllabus: p.subject && chapters.length > 0 ? { [p.subject]: chapters } : undefined,
                year: 2027,
                category: 'jee-mains',
                duration: p.duration || 60,
                totalMarks: p.totalMarks || (p.questionsCount * 4),
                questionsCount: p.questionsCount,
                difficulty: p.difficulty ? (String(p.difficulty).trim().toLowerCase() === 'mixed' ? 'Mixed' : normalizeCanonicalDifficulty(p.difficulty, { fallback: null })) : 'Mixed',
                description: p.description || (chapters.length > 0 ? `Chapters: ${chapters.join(', ')}` : 'Subjectwise Practice Test')
            };
        });

        _jeeSubjectCache.data = tests;
        _jeeSubjectCache.at = Date.now();
        return tests;
    })().finally(() => {
        _inFlightJeeSubject = null;
    });

    return _inFlightJeeSubject;
}

const REGULAR_CHAPTER_TEST_3_IDS = [
    'neet-CHAPTER-Zoology-Animal-Kingdom-11-TEST-3',
    'neet-CHAPTER-Botany-Anatomy-of-Flowering-Plants-11-TEST-3',
    'neet-CHAPTER-Botany-Photosynthesis-in-Higher-Plants-11-TEST-3',
    'neet-CHAPTER-Zoology-Neural-Control-and-Coordination-11-TEST-3',
    'neet-CHAPTER-Chemistry-Coordination-Compounds-12-TEST-3'
];

async function getNeetChapterTest3Overrides() {
    const client = await clientPromise;
    const db = client.db();
    const papers = await db.collection('testPapers').aggregate([
        { $match: { testId: { $in: REGULAR_CHAPTER_TEST_3_IDS }, isActive: { $ne: false } } },
        {
            $project: {
                testId: 1,
                subject: 1,
                chapter: 1,
                duration: 1,
                questionsCount: { $size: { $ifNull: ['$questions', []] } }
            }
        }
    ]).toArray();

    const overrides = {};
    for (const p of papers) {
        if (!p.testId || !p.questionsCount) continue;
        const chapterName = p.chapter || p.testId;
        const subjectName = p.subject || '';
        overrides[p.testId] = {
            title: chapterName,
            questionsCount: p.questionsCount,
            totalMarks: p.questionsCount * 4,
            duration: p.duration || 60,
            difficulty: 'Moderate',
            isRegularChapterCard: true,
            description: `Chapter-wise test on ${chapterName}${subjectName ? ` (${subjectName})` : ''}. Comprehensive test with ${p.questionsCount} questions.`
        };
    }
    return overrides;
}

async function getCustomTests() {
    const now = Date.now();
    if (_cache && (now - _cacheAt) < CACHE_TTL_MS) {
        return _cache; // serve from memory
    }
    try {
        const data = await fs.readFile(dataFilePath, 'utf8');
        _cache = JSON.parse(data);
        _cacheAt = now;
        return _cache;
    } catch {
        return {};
    }
}

async function saveCustomTests(data) {
    try {
        const dir = path.dirname(dataFilePath);
        await fs.mkdir(dir, { recursive: true });
        await fs.writeFile(dataFilePath, JSON.stringify(data, null, 2), 'utf8');
        // Invalidate caches after write
        _cache = data;
        _cacheAt = Date.now();
        _subtopicCache.clear();
        _jeeSubjectCache.data = null;
        _jeeSubjectCache.at = 0;
        _responseCache.clear();
    } catch (error) {
        console.error('Error saving custom tests:', error);
        throw error;
    }
}

export async function GET(request) {
    try {
        const { searchParams } = new URL(request.url);
        const includeSubtopics = searchParams.get('includeSubtopics') === '1';
        const exam = (searchParams.get('exam') || '').toLowerCase();
        const cacheKey = includeSubtopics && (exam === 'neet' || exam === 'jee-mains')
            ? `subtopics:${exam}`
            : 'custom:all';

        const now = Date.now();
        let cachedEntry = _responseCache.get(cacheKey);

        if (!cachedEntry || (now - cachedEntry.at) >= CACHE_TTL_MS) {
            const customTests = await getCustomTests();
            let payload = customTests;

            if (includeSubtopics && (exam === 'neet' || exam === 'jee-mains')) {
                const [subtopicTests, subjectTests, chapterOverrides] = await Promise.all([
                    getDynamicSubtopicTests(exam),
                    exam === 'jee-mains' ? getDynamicJeeSubjectTests() : Promise.resolve(undefined),
                    exam === 'neet' ? getNeetChapterTest3Overrides() : Promise.resolve(undefined)
                ]);
                const mergedCustomTests = chapterOverrides
                    ? { ...customTests, ...chapterOverrides }
                    : customTests;
                payload = subjectTests
                    ? { customTests: mergedCustomTests, subtopicTests, subjectTests }
                    : { customTests: mergedCustomTests, subtopicTests };
            }

            const body = JSON.stringify(payload);
            const etag = `"${crypto.createHash('sha1').update(body).digest('hex')}"`;
            cachedEntry = { body, etag, at: Date.now() };
            _responseCache.set(cacheKey, cachedEntry);
        }

        const headers = {
            'Content-Type': 'application/json',
            'Cache-Control': 'public, max-age=30, stale-while-revalidate=300',
            'ETag': cachedEntry.etag
        };

        const ifNoneMatch = request.headers.get('if-none-match');
        if (ifNoneMatch && ifNoneMatch === cachedEntry.etag) {
            return new Response(null, { status: 304, headers });
        }

        return new Response(cachedEntry.body, { status: 200, headers });
    } catch (error) {
        console.error('Error in GET /api/tests:', error);
        return Response.json({ error: 'Failed to load custom tests' }, { status: 500 });
    }
}

export async function POST(request) {
    try {
        const session = await auth();
        if (!session?.user?.isAdmin) {
            return Response.json({ error: 'Unauthorized. Admin access required.' }, { status: 403 });
        }

        const body = await request.json();
        const { test, action } = body;

        if (!test || !test.id) {
            return Response.json({ error: 'Test data with an ID is required' }, { status: 400 });
        }

        const customTests = await getCustomTests();

        if (action === 'SAVE') {
            customTests[test.id] = {
                ...customTests[test.id],
                ...test,
                isCustom: true
            };
        } else if (action === 'DELETE') {
            delete customTests[test.id];
        } else {
            return Response.json({ error: 'Invalid action' }, { status: 400 });
        }

        await saveCustomTests(customTests);
        return Response.json({ success: true, test: customTests[test.id] || null });
    } catch (error) {
        console.error('API Error in /api/tests:', error);
        return Response.json({ error: 'Failed to process request' }, { status: 500 });
    }
}
