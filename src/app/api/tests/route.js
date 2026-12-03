import { promises as fs } from 'fs';
import path from 'path';
import { auth } from '@/lib/auth';
import clientPromise from '@/lib/mongodb';

// Path to custom tests JSON
const dataFilePath = path.join(process.cwd(), 'src/data/tests', 'custom_tests.json');

// ── In-memory cache (Fix #5) ──────────────────────────────────────────────────
// Avoids reading the file from disk on every test page load.
// Cache is invalidated on every write (SAVE / DELETE).
let _cache = null;
let _cacheAt = 0;
const CACHE_TTL_MS = 60_000; // 60 seconds
const _subtopicCache = new Map();

async function getDynamicSubtopicTests(exam) {
    const now = Date.now();
    const cached = _subtopicCache.get(exam);
    if (cached && (now - cached.at) < CACHE_TTL_MS) {
        return cached.data;
    }

    const prefixRegex = exam === 'neet' ? /^neet-SUBTOPIC/i : /^jee-mains-SUBTOPIC/i;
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
            difficulty: p.difficulty || 'Moderate',
            description: `Subtopic Practice Test for ${subtopicName} (${chapterName})`
        });
    }

    _subtopicCache.set(exam, { data: tests, at: now });
    return tests;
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
        // Invalidate cache after write
        _cache = data;
        _cacheAt = Date.now();
    } catch (error) {
        console.error('Error saving custom tests:', error);
        throw error;
    }
}

export async function GET(request) {
    try {
        const customTests = await getCustomTests();
        const { searchParams } = new URL(request.url);
        const includeSubtopics = searchParams.get('includeSubtopics') === '1';
        const exam = (searchParams.get('exam') || '').toLowerCase();

        if (includeSubtopics && (exam === 'neet' || exam === 'jee-mains')) {
            const subtopicTests = await getDynamicSubtopicTests(exam);
            return Response.json({ customTests, subtopicTests });
        }

        return Response.json(customTests);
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
