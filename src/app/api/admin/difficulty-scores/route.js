import { ObjectId } from 'mongodb';
import clientPromise from '@/lib/mongodb';
import { auth } from '@/lib/auth';
import { formatQuestionToLegacy } from '@/lib/questionFormatter';
import {
    SCORE_BANDS,
    SCORE_FILTER_KEYS,
    evaluateScoreLabelMatch,
    validateCustomScoreRange,
    buildMongoScoreBandFilter,
    buildMongoCustomScoreFilter,
    resolveScoreSubjectProfile,
} from '@/lib/difficultyScore';
import { getDifficultyScoreCacheVersion } from '@/lib/difficultyScoreCache';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store, private' };
const CACHE_TTL_MS = 60_000;

const CHEMISTRY_ORGANIC_RE = /organic|hydrocarbon|haloalkane|haloarene|alcohol|phenol|ether|aldehyde|ketone|carboxylic|amine|biomolecule|polymer|reactive intermediate|name reaction|isomer|goc|basic principles of organic|purification/i;
const CHEMISTRY_INORGANIC_RE = /periodic|chemical bonding|s-block|p-block|d- and f-block|d-block|f-block|coordination|hydrogen|metallurgy|isolation|qualitative|inorganic|salt analysis/i;
const CHEMISTRY_PHYSICAL_RE = /kinetics|thermodynamic|equilibrium|electrochem|redox|atomic|solution|solid state|surface chemistry|mole|basic concepts|gaseous|states of matter/i;

// Short-lived in-memory caches to keep unified Explorer fast with zero DB writes
let _wholeBankCache = { ts: 0, version: 0, agg: null, facets: null, explorerCounts: null };
let _testMappingCache = { ts: 0, data: null };

function escapeRegex(str) {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildSubjectFilter(subject) {
    if (!subject || subject === 'ALL') return null;
    if (subject === 'Organic Chemistry') {
        return {
            subject: 'Chemistry',
            $or: [
                { chapter: CHEMISTRY_ORGANIC_RE },
                {
                    chapter: { $not: { $regex: `${CHEMISTRY_ORGANIC_RE.source}|${CHEMISTRY_INORGANIC_RE.source}|${CHEMISTRY_PHYSICAL_RE.source}`, $options: 'i' } },
                    $or: [
                        { subtopic: /carbocation|sn1|sn2|aldol|benzene|alkene|alkyne|enantiomer/i },
                        { question: /carbocation|sn1|sn2|aldol|benzene|alkene|alkyne|enantiomer/i },
                    ],
                },
            ],
        };
    }
    if (subject === 'Inorganic Chemistry') {
        return {
            subject: 'Chemistry',
            chapter: { $not: CHEMISTRY_ORGANIC_RE },
            $or: [
                { chapter: CHEMISTRY_INORGANIC_RE },
                {
                    chapter: { $not: CHEMISTRY_PHYSICAL_RE },
                    $or: [
                        { subtopic: /ligand|coordination|crystal field|periodic|oxide|halide/i },
                        { question: /ligand|coordination|crystal field|periodic|oxide|halide/i },
                    ],
                },
            ],
        };
    }
    if (subject === 'Physical Chemistry') {
        return {
            subject: 'Chemistry',
            chapter: { $not: CHEMISTRY_ORGANIC_RE },
            $and: [
                { chapter: { $not: CHEMISTRY_INORGANIC_RE } },
            ],
        };
    }
    return { subject };
}

function buildChapterFilter(chapter, subject) {
    if (!chapter || chapter === 'ALL') return null;
    if (chapter === '__empty__' || chapter === '__uncategorized__') {
        return { chapter: { $in: ['', null] } };
    }
    if (subject === 'Chemistry' && /^redox reactions\s*(?:&|and)\s*electrochemistry$/i.test(chapter.trim())) {
        return { chapter: { $regex: /^(redox reactions(\s*(?:&|and)\s*electrochemistry)?|electrochemistry)$/i } };
    }
    const escaped = escapeRegex(chapter)
        .replace(/\b(in|of)\b/gi, '(in|of)')
        .replace(/(&|\band\b)/gi, '(&|and)');
    return { chapter: { $regex: new RegExp(`^${escaped}$`, 'i') } };
}

function buildSubtopicFilter(subtopic) {
    if (!subtopic || subtopic === 'ALL') return null;
    if (subtopic === '__empty__' || subtopic === '__uncategorized__') {
        return {
            $or: [
                { subTopic: { $in: ['', null] } },
                { subtopic: { $in: ['', null] } },
            ],
        };
    }
    return { $or: [{ subTopic: subtopic }, { subtopic }, { topic: subtopic }] };
}

function buildQuestionTypeFilter(type) {
    if (!type || type === 'ALL') return null;
    const upper = type.toUpperCase();
    if (upper === 'ASSERTION_REASON' || upper.includes('ASSERTION')) {
        return { $or: [{ questionType: { $regex: /assertion/i } }, { type: { $regex: /assertion/i } }] };
    }
    if (upper === 'NUMERICAL') {
        return { $or: [{ questionType: { $regex: /numeric/i } }, { type: { $regex: /numeric/i } }] };
    }
    if (upper === 'MCQ') {
        return {
            questionType: { $not: { $regex: /assertion|numeric/i } },
            type: { $not: { $regex: /assertion|numeric/i } },
        };
    }
    const safeT = escapeRegex(type);
    return { $or: [{ type: { $regex: safeT, $options: 'i' } }, { questionType: { $regex: safeT, $options: 'i' } }] };
}

function buildDifficultyLabelFilter(difficulty) {
    if (!difficulty || difficulty === 'ALL') return null;
    const key = difficulty.trim();
    const upper = key.toUpperCase();
    if (key === 'Easy' || upper === 'EASY') return { difficulty: { $in: ['Easy', 'easy'] } };
    if (key === 'Moderate' || upper === 'MODERATE') return { difficulty: { $in: ['Moderate', 'moderate', 'Medium', 'medium'] } };
    if (key === 'Difficult' || upper === 'DIFFICULT') return { difficulty: { $in: ['Difficult', 'difficult', 'Hard', 'hard'] } };
    if (key === 'Very Difficult' || upper === 'VERY_DIFFICULT') return { difficulty: { $in: ['Very Difficult', 'very difficult', 'Very Hard'] } };
    if (key === 'Extremely Difficult' || upper === 'EXTREMELY_DIFFICULT') return { difficulty: { $in: ['Extremely Difficult', 'extremely difficult', 'Extremely Hard'] } };
    if (upper === 'UNSPECIFIED') {
        return {
            $or: [
                { difficulty: { $exists: false } },
                { difficulty: null },
                { difficulty: '' },
                { difficulty: { $nin: ['Easy', 'easy', 'Moderate', 'moderate', 'Medium', 'medium', 'Difficult', 'difficult', 'Hard', 'hard', 'Very Difficult', 'very difficult', 'Very Hard', 'Extremely Difficult', 'extremely difficult', 'Extremely Hard'] } },
            ],
        };
    }
    return { difficulty: key };
}

function buildMismatchMongoCondition() {
    // Score is valid number in [1, 5] AND stored difficulty label disagrees with canonical expected band
    return {
        difficultyScore: { $type: 'number', $gte: 1.0, $lte: 5.0 },
        $or: [
            { difficultyScore: { $lt: 1.8 }, difficulty: { $nin: ['Easy', 'easy'] } },
            { difficultyScore: { $gte: 1.8, $lt: 2.6 }, difficulty: { $nin: ['Moderate', 'moderate', 'Medium', 'medium'] } },
            { difficultyScore: { $gte: 2.6, $lt: 3.4 }, difficulty: { $nin: ['Difficult', 'difficult', 'Hard', 'hard'] } },
            { difficultyScore: { $gte: 3.4, $lt: 4.2 }, difficulty: { $nin: ['Very Difficult', 'very difficult', 'Very Hard'] } },
            { difficultyScore: { $gte: 4.2, $lte: 5.0 }, difficulty: { $nin: ['Extremely Difficult', 'extremely difficult', 'Extremely Hard'] } },
        ],
    };
}

function buildMismatchExpr() {
    const scoreValid = {
        $and: [
            { $in: [{ $type: '$difficultyScore' }, ['int', 'long', 'double', 'decimal']] },
            { $gte: ['$difficultyScore', 1.0] },
            { $lte: ['$difficultyScore', 5.0] },
        ],
    };
    return {
        $and: [
            scoreValid,
            {
                $or: [
                    { $and: [{ $lt: ['$difficultyScore', 1.8] }, { $not: [{ $in: ['$difficulty', ['Easy', 'easy']] }] }] },
                    { $and: [{ $gte: ['$difficultyScore', 1.8] }, { $lt: ['$difficultyScore', 2.6] }, { $not: [{ $in: ['$difficulty', ['Moderate', 'moderate', 'Medium', 'medium']] }] }] },
                    { $and: [{ $gte: ['$difficultyScore', 2.6] }, { $lt: ['$difficultyScore', 3.4] }, { $not: [{ $in: ['$difficulty', ['Difficult', 'difficult', 'Hard', 'hard']] }] }] },
                    { $and: [{ $gte: ['$difficultyScore', 3.4] }, { $lt: ['$difficultyScore', 4.2] }, { $not: [{ $in: ['$difficulty', ['Very Difficult', 'very difficult', 'Very Hard']] }] }] },
                    { $and: [{ $gte: ['$difficultyScore', 4.2] }, { $lte: ['$difficultyScore', 5.0] }, { $not: [{ $in: ['$difficulty', ['Extremely Difficult', 'extremely difficult', 'Extremely Hard']] }] }] },
                ],
            },
        ],
    };
}

function buildScoreStatusSummaryFromGroup(rows) {
    const bandCounts = Object.fromEntries([
        ...SCORE_BANDS.map((b) => [b.key, 0]),
        ['NOT_SCORED', 0],
        ['INVALID_SCORE', 0],
    ]);
    const labelCounts = {
        Easy: 0,
        Moderate: 0,
        Difficult: 0,
        'Very Difficult': 0,
        'Extremely Difficult': 0,
        otherLabel: 0,
    };
    let total = 0;
    let scored = 0;
    let notScored = 0;
    let invalid = 0;
    let mismatches = 0;

    for (const r of rows) {
        const c = r.count || 0;
        total += c;
        const evalRes = evaluateScoreLabelMatch(r._id.score, r._id.difficulty);
        bandCounts[evalRes.bandKey] = (bandCounts[evalRes.bandKey] || 0) + c;
        if (evalRes.status === 'SCORED') scored += c;
        else if (evalRes.status === 'NOT_SCORED') notScored += c;
        else invalid += c;
        if (evalRes.isMismatch) mismatches += c;

        const lbl = evalRes.normalizedStoredDifficulty;
        if (lbl && Object.prototype.hasOwnProperty.call(labelCounts, lbl)) {
            labelCounts[lbl] += c;
        } else {
            labelCounts.otherLabel += c;
        }
    }

    const scoreDistribution = [
        ...SCORE_BANDS.map((b) => ({ key: b.key, label: b.label, group: b.group, count: bandCounts[b.key] || 0 })),
        { key: 'NOT_SCORED', label: 'Not Scored', group: 'NOT_SCORED', count: notScored },
        { key: 'INVALID_SCORE', label: 'Invalid Score', group: 'INVALID_SCORE', count: invalid },
    ];

    return {
        summary: {
            total,
            scored,
            notScored,
            invalid,
            mismatches,
            ...labelCounts,
        },
        scoreDistribution,
    };
}

function classifyQuestionTypeBucket(typeVal, qTypeVal) {
    const t = String(qTypeVal || typeVal || 'MCQ').toUpperCase();
    if (t.includes('ASSERTION')) return 'ar';
    if (t.includes('NUMERIC')) return 'num';
    return 'mcq';
}

function serializeQuestionItem(doc, idx, testMappingData) {
    const evalRes = evaluateScoreLabelMatch(doc.difficultyScore, doc.difficulty);
    const legacy = formatQuestionToLegacy(doc, idx + 1);
    const idStr = String(doc._id);
    const assignedTests = testMappingData?.qToTests?.get(idStr) || [];

    // Only include scoring metadata fields actually present on the document (zero fabrication)
    const scoringMetadata = {};
    for (const k of ['difficultyLevel', 'reasoningComplexity', 'pollSortRank', 'difficultyAuditedAt', 'difficultyAuditUpdatedAt', 'difficultyVerificationStatus']) {
        if (doc[k] !== undefined && doc[k] !== null) scoringMetadata[k] = doc[k];
    }

    return {
        ...legacy,
        _id: idStr,
        id: idStr,
        subject: doc.subject || legacy.subject || 'Unknown',
        subjectProfile: resolveScoreSubjectProfile(doc),
        chapter: doc.chapter || legacy.chapter || 'Unspecified',
        subtopic: doc.subTopic || doc.subtopic || doc.topic || 'Unspecified',
        subTopic: doc.subTopic || doc.subtopic || doc.topic || '',
        question: doc.question || doc.text || legacy.text || '',
        questionType: doc.questionType || doc.type || 'MCQ',
        status: doc.status || (doc.isActive === false ? 'inactive' : 'Active'),
        difficulty: doc.difficulty ?? null,
        difficultyScore: evalRes.status === 'SCORED' ? evalRes.numericValue : (doc.difficultyScore ?? null),
        scoreDisplay: evalRes.displayText,
        scoreStatus: evalRes.status,
        scorePrecision: evalRes.precision,
        scoreBandKey: evalRes.bandKey,
        expectedClassification: evalRes.expectedClassification,
        classificationMatch: evalRes.classificationMatch,
        isMismatch: evalRes.isMismatch,
        updatedAt: doc.updatedAt || null,
        createdAt: doc.createdAt || null,
        hasDiagram: Boolean(doc.hasDiagram || doc.image || doc.img || doc.diagram),
        assignedTests,
        isAssigned: assignedTests.length > 0,
        scoringMetadata: Object.keys(scoringMetadata).length ? scoringMetadata : null,
    };
}

function buildSortPipelineStages(sortKey) {
    const scoreExists = {
        $and: [
            { $in: [{ $type: '$difficultyScore' }, ['int', 'long', 'double', 'decimal']] },
            { $gte: ['$difficultyScore', 1.0] },
            { $lte: ['$difficultyScore', 5.0] },
        ],
    };
    const isUnscored = {
        $or: [
            { $in: [{ $type: '$difficultyScore' }, ['missing', 'null']] },
            { $eq: ['$difficultyScore', ''] },
        ],
    };
    const diffRank = {
        $switch: {
            branches: [
                { case: { $in: ['$difficulty', ['Easy', 'easy']] }, then: 1 },
                { case: { $in: ['$difficulty', ['Moderate', 'moderate', 'Medium', 'medium']] }, then: 2 },
                { case: { $in: ['$difficulty', ['Difficult', 'difficult', 'Hard', 'hard']] }, then: 3 },
                { case: { $in: ['$difficulty', ['Very Difficult', 'very difficult', 'Very Hard']] }, then: 4 },
                { case: { $in: ['$difficulty', ['Extremely Difficult', 'extremely difficult', 'Extremely Hard']] }, then: 5 },
            ],
            default: 0,
        },
    };

    switch (sortKey) {
        case 'score_desc':
            return [
                { $addFields: { _sortTier: { $cond: [scoreExists, 0, { $cond: [isUnscored, 2, 1] }] }, _sortScore: { $cond: [scoreExists, '$difficultyScore', -1] } } },
                { $sort: { _sortTier: 1, _sortScore: -1, _id: 1 } },
            ];
        case 'difficulty_asc':
            return [
                { $addFields: { _diffRank: diffRank, _diffMissing: { $cond: [{ $eq: [diffRank, 0] }, 1, 0] } } },
                { $sort: { _diffMissing: 1, _diffRank: 1, _id: 1 } },
            ];
        case 'difficulty_desc':
            return [
                { $addFields: { _diffRank: diffRank, _diffMissing: { $cond: [{ $eq: [diffRank, 0] }, 1, 0] } } },
                { $sort: { _diffMissing: 1, _diffRank: -1, _id: 1 } },
            ];
        case 'question_id':
            return [
                { $sort: { _id: 1 } },
            ];
        case 'recently_added':
            return [
                { $sort: { _id: -1 } },
            ];
        case 'mismatches_first':
            return [
                {
                    $addFields: {
                        _mismatchTier: { $cond: [buildMismatchExpr(), 0, 1] },
                        _sortScore: { $cond: [scoreExists, '$difficultyScore', 999] },
                    },
                },
                { $sort: { _mismatchTier: 1, _sortScore: 1, _id: 1 } },
            ];
        case 'unscored_first':
            return [
                { $addFields: { _unscoredTier: { $cond: [isUnscored, 0, { $cond: [scoreExists, 1, 2] }] }, _sortScore: { $cond: [scoreExists, '$difficultyScore', 999] } } },
                { $sort: { _unscoredTier: 1, _sortScore: 1, _id: 1 } },
            ];
        case 'unscored_last':
            return [
                { $addFields: { _unscoredTier: { $cond: [isUnscored, 2, { $cond: [scoreExists, 0, 1] }] }, _sortScore: { $cond: [scoreExists, '$difficultyScore', 999] } } },
                { $sort: { _unscoredTier: 1, _sortScore: 1, _id: 1 } },
            ];
        case 'score_asc':
        default:
            return [
                { $addFields: { _sortTier: { $cond: [scoreExists, 0, { $cond: [isUnscored, 2, 1] }] }, _sortScore: { $cond: [scoreExists, '$difficultyScore', 999] } } },
                { $sort: { _sortTier: 1, _sortScore: 1, _id: 1 } },
            ];
    }
}

async function getTestMappingData(db, forceRefresh = false) {
    const now = Date.now();
    if (!forceRefresh && _testMappingCache.data && now - _testMappingCache.ts < CACHE_TTL_MS) {
        return _testMappingCache.data;
    }

    const matchedTests = await db.collection('testPapers').find(
        {},
        { projection: { testId: 1, title: 1, exam: 1, subject: 1, type: 1, questions: 1 } }
    ).toArray();

    const qToTests = new Map();
    const mappedIdStrings = new Set();
    const mappedIdValues = [];
    const seenRawKeys = new Set();
    const testIdToQIds = new Map();
    const allTestsMeta = [];

    for (const tp of matchedTests) {
        if (!tp.testId) continue;
        const testType = tp.type || (
            tp.testId.includes('PART') ? 'Part Test' :
            (tp.testId.includes('FULL') || tp.testId.includes('MOCK')) ? 'Full Test' :
            tp.testId.includes('CHAPTER') ? 'Chapter Test' :
            tp.testId.includes('SUBTOPIC') ? 'Subtopic Test' :
            tp.testId.includes('PYQ') ? 'PYQ Test' : 'Test Paper'
        );
        const testMeta = {
            testId: tp.testId,
            title: tp.title || tp.testId,
            exam: tp.exam || (tp.testId.startsWith('neet') ? 'NEET' : tp.testId.startsWith('jee') ? 'JEE Main' : 'BITSAT'),
            subject: tp.subject || '',
            type: testType,
        };
        allTestsMeta.push(testMeta);

        if (!Array.isArray(tp.questions) || tp.questions.length === 0) continue;
        const perTestIds = [];
        for (let i = 0; i < tp.questions.length; i++) {
            const qId = tp.questions[i];
            if (qId == null) continue;
            const qStr = String(qId);
            mappedIdStrings.add(qStr);
            perTestIds.push(qId);
            if (typeof qId === 'string' && ObjectId.isValid(qId) && /^[a-f\d]{24}$/i.test(qId)) {
                const objKey = `obj:${qStr}`;
                if (!seenRawKeys.has(objKey)) {
                    seenRawKeys.add(objKey);
                    mappedIdValues.push(new ObjectId(qId));
                }
                const strKey = `str:${qStr}`;
                if (!seenRawKeys.has(strKey)) {
                    seenRawKeys.add(strKey);
                    mappedIdValues.push(qStr);
                }
                perTestIds.push(new ObjectId(qId));
            } else {
                const rawKey = `${typeof qId}:${qStr}`;
                if (!seenRawKeys.has(rawKey)) {
                    seenRawKeys.add(rawKey);
                    mappedIdValues.push(qId);
                }
            }

            if (!qToTests.has(qStr)) qToTests.set(qStr, []);
            qToTests.get(qStr).push({ ...testMeta, position: i + 1 });
        }
        testIdToQIds.set(tp.testId, perTestIds);
    }

    allTestsMeta.sort((a, b) => String(a.title).localeCompare(String(b.title)));
    const data = { qToTests, mappedIdStrings, mappedIdValues, testIdToQIds, allTestsMeta };
    _testMappingCache = { ts: now, data };
    return data;
}

async function getWholeBankCached(col, forceRefresh = false) {
    const now = Date.now();
    const currentVersion = getDifficultyScoreCacheVersion();
    if (!forceRefresh && _wholeBankCache.version === currentVersion && _wholeBankCache.agg && _wholeBankCache.facets && now - _wholeBankCache.ts < CACHE_TTL_MS) {
        return _wholeBankCache;
    }
    const [agg, types, statuses] = await Promise.all([
        col.aggregate([
            { $group: { _id: { score: '$difficultyScore', difficulty: '$difficulty' }, count: { $sum: 1 } } },
        ]).toArray(),
        col.distinct('type'),
        col.distinct('status'),
    ]);
    _wholeBankCache = {
        ts: now,
        version: currentVersion,
        agg,
        facets: { types, statuses },
        explorerCounts: (forceRefresh || _wholeBankCache.version !== currentVersion) ? null : _wholeBankCache.explorerCounts,
    };
    return _wholeBankCache;
}

export async function GET(request) {
    const t0 = Date.now();
    try {
        const session = await auth();
        if (!session?.user?.isAdmin) {
            return Response.json(
                { error: 'Unauthorized. Admin access required.' },
                { status: 403, headers: NO_STORE_HEADERS }
            );
        }

        const { searchParams } = new URL(request.url);
        const forceRefresh = searchParams.get('refreshCache') === '1';
        const client = await clientPromise;
        const db = client.db();
        const col = db.collection('questionBank');

        // Single-question detail view for DIFFICULTY ANALYSIS modal
        const detailId = searchParams.get('id');
        if (detailId) {
            const candidates = [detailId];
            if (ObjectId.isValid(detailId) && /^[a-f\d]{24}$/i.test(detailId)) {
                candidates.push(new ObjectId(detailId));
            }
            const [doc, testMappingData] = await Promise.all([
                col.findOne({ _id: { $in: candidates } }),
                getTestMappingData(db, forceRefresh),
            ]);
            if (!doc) {
                return Response.json({ error: 'Question not found' }, { status: 404, headers: NO_STORE_HEADERS });
            }
            return Response.json(
                { item: serializeQuestionItem(doc, 0, testMappingData), timingsMs: { total: Date.now() - t0 } },
                { headers: NO_STORE_HEADERS }
            );
        }

        // Parse and validate query parameters
        const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
        const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '25', 10) || 25));
        const subject = (searchParams.get('subject') || 'ALL').trim();
        const chapter = (searchParams.get('chapter') || 'ALL').trim();
        const subtopic = (searchParams.get('subtopic') || 'ALL').trim();
        const difficulty = (searchParams.get('difficulty') || 'ALL').trim();
        const status = (searchParams.get('status') || 'ALL').trim();
        const type = (searchParams.get('type') || 'ALL').trim();
        const scoreBand = (searchParams.get('scoreBand') || 'ALL').trim();
        const mappingStatus = (searchParams.get('mappingStatus') || 'ALL').trim().toUpperCase();
        const filterTestId = (searchParams.get('filterTestId') || 'ALL').trim();
        const minScoreRaw = searchParams.get('minScore');
        const maxScoreRaw = searchParams.get('maxScore');
        const mismatchOnly = searchParams.get('mismatchOnly') === 'true';
        const search = (searchParams.get('search') || '').trim();
        const sort = (searchParams.get('sort') || 'score_asc').trim();
        const includeAnalytics = searchParams.get('includeAnalytics') !== 'false';
        const includeExplorerFacets = searchParams.get('includeExplorerFacets') === 'true';

        if (!SCORE_FILTER_KEYS.includes(scoreBand)) {
            return Response.json(
                { error: `Invalid scoreBand "${scoreBand}".` },
                { status: 400, headers: NO_STORE_HEADERS }
            );
        }

        const customRange = validateCustomScoreRange(minScoreRaw, maxScoreRaw);
        if (!customRange.ok) {
            return Response.json({ error: customRange.error }, { status: 400, headers: NO_STORE_HEADERS });
        }

        const testMappingData = await getTestMappingData(db, forceRefresh);

        // Build base academic/status/search/mapping clauses (used for explorer type/mapping/subtopic context)
        const baseClauses = [];
        const subjFilter = buildSubjectFilter(subject);
        if (subjFilter) baseClauses.push(subjFilter);
        const chFilter = buildChapterFilter(chapter, subject);
        if (chFilter) baseClauses.push(chFilter);
        const stFilter = buildSubtopicFilter(subtopic);
        if (stFilter) baseClauses.push(stFilter);
        if (status && status !== 'ALL') {
            if (status === 'inactive') {
                baseClauses.push({ $or: [{ isActive: false }, { status: { $in: ['inactive', 'Archived-Replaced'] } }] });
            } else {
                baseClauses.push({ status });
            }
        }
        if (search) {
            const rx = new RegExp(escapeRegex(search), 'i');
            const searchOr = [{ question: rx }, { text: rx }, { chapter: rx }, { subtopic: rx }, { subTopic: rx }];
            if (ObjectId.isValid(search) && /^[a-f\d]{24}$/i.test(search)) {
                searchOr.push({ _id: new ObjectId(search) });
            }
            searchOr.push({ _id: search });
            baseClauses.push({ $or: searchOr });
        }

        // Full filter clauses (adds type, difficulty, scoreBand, customRange, mismatchOnly, mappingStatus, filterTestId)
        const andClauses = [...baseClauses];
        const typeFilter = buildQuestionTypeFilter(type);
        if (typeFilter) andClauses.push(typeFilter);
        const diffFilter = buildDifficultyLabelFilter(difficulty);
        if (diffFilter) andClauses.push(diffFilter);
        const bandFilter = buildMongoScoreBandFilter(scoreBand);
        if (bandFilter) andClauses.push(bandFilter);
        if (customRange.active) {
            andClauses.push(buildMongoCustomScoreFilter(customRange.min, customRange.max));
        }
        if (mismatchOnly) andClauses.push(buildMismatchMongoCondition());

        if (mappingStatus === 'ASSIGNED') {
            andClauses.push({ _id: { $in: testMappingData.mappedIdValues } });
        } else if (mappingStatus === 'UNASSIGNED') {
            andClauses.push({ _id: { $nin: testMappingData.mappedIdValues } });
        }
        if (filterTestId && filterTestId !== 'ALL') {
            const testQIds = testMappingData.testIdToQIds.get(filterTestId) || [];
            andClauses.push({ _id: { $in: testQIds } });
        }

        const mongoFilter = andClauses.length ? { $and: andClauses } : {};
        const skip = (page - 1) * limit;

        const tQuery = Date.now();
        const promises = [
            col.aggregate([
                { $match: mongoFilter },
                ...buildSortPipelineStages(sort),
                { $skip: skip },
                { $limit: limit },
            ]).toArray(),
            col.aggregate([
                { $match: mongoFilter },
                { $group: { _id: { score: '$difficultyScore', difficulty: '$difficulty' }, count: { $sum: 1 } } },
            ]).toArray(),
            includeAnalytics ? getWholeBankCached(col, forceRefresh) : Promise.resolve(null),
            includeAnalytics
                ? Promise.all([
                    col.distinct('chapter', subjFilter || {}),
                    col.distinct('subTopic', { ...(subjFilter || {}), ...(chFilter || {}) }),
                    col.distinct('subtopic', { ...(subjFilter || {}), ...(chFilter || {}) }),
                ])
                : Promise.resolve(null),
        ];

        const isUnfiltered = andClauses.length === 0;
        const canUseCachedExplorerCounts = includeExplorerFacets && isUnfiltered && !forceRefresh && _wholeBankCache.version === getDifficultyScoreCacheVersion() && _wholeBankCache.explorerCounts && Date.now() - _wholeBankCache.ts < CACHE_TTL_MS;

        // Compute dynamic type / mapping / subtopic / availableTests counts for unified Explorer
        if (includeExplorerFacets) {
            if (canUseCachedExplorerCounts) {
                promises.push(Promise.resolve(null));
                promises.push(Promise.resolve(null));
            } else {
                // Fast projection across currently matched documents for accurate assigned/unassigned/type/subtopic counts
                promises.push(
                    col.find(mongoFilter, { projection: { _id: 1, type: 1, questionType: 1 } }).toArray()
                );
                // Also fetch subtopics for selected subject+chapter without subtopic filter so sidebar stays populated
                const chapterScopeClauses = [];
                if (subjFilter) chapterScopeClauses.push(subjFilter);
                if (chFilter) chapterScopeClauses.push(chFilter);
                if (chapterScopeClauses.length > 0 && chapter !== 'ALL') {
                    promises.push(
                        col.find({ $and: chapterScopeClauses }, { projection: { _id: 1, subTopic: 1, subtopic: 1, topic: 1 } }).toArray()
                    );
                } else {
                    promises.push(Promise.resolve(null));
                }
            }
        }

        const results = await Promise.all(promises);
        const pageDocs = results[0];
        const filteredAgg = results[1];
        const wholeBankCached = results[2];
        const facetsRaw = results[3];
        const explorerMatchedRows = includeExplorerFacets ? results[4] : null;
        const chapterScopeRows = includeExplorerFacets ? results[5] : null;

        const filteredStats = buildScoreStatusSummaryFromGroup(filteredAgg);
        const wholeBankStats = wholeBankCached ? buildScoreStatusSummaryFromGroup(wholeBankCached.agg) : null;
        const totalItems = filteredStats.summary.total;
        const totalPages = Math.max(1, Math.ceil(totalItems / limit));

        let filteredCounts = null;
        if (canUseCachedExplorerCounts) {
            filteredCounts = _wholeBankCache.explorerCounts;
        } else if (includeExplorerFacets && Array.isArray(explorerMatchedRows)) {
            const typeCounts = { total: explorerMatchedRows.length, mcq: 0, num: 0, ar: 0 };
            let assigned = 0;
            let unassigned = 0;
            const testMap = new Map();

            for (const row of explorerMatchedRows) {
                const bucket = classifyQuestionTypeBucket(row.type, row.questionType);
                typeCounts[bucket] += 1;
                const qStr = String(row._id);
                const tests = testMappingData.qToTests.get(qStr);
                if (tests && tests.length > 0) {
                    assigned += 1;
                    if (chapter !== 'ALL' || explorerMatchedRows.length <= 5000) {
                        for (const t of tests) {
                            if (!testMap.has(t.testId)) testMap.set(t.testId, t);
                        }
                    }
                } else {
                    unassigned += 1;
                }
            }

            let subtopics = [];
            if (Array.isArray(chapterScopeRows)) {
                const stCounts = {};
                for (const row of chapterScopeRows) {
                    const st = row.subTopic || row.subtopic || row.topic;
                    if (st && String(st).trim()) {
                        const key = String(st).trim();
                        stCounts[key] = (stCounts[key] || 0) + 1;
                    }
                }
                subtopics = Object.entries(stCounts).sort((a, b) => b[1] - a[1]);
            }

            const availableTests = (chapter !== 'ALL' || explorerMatchedRows.length <= 5000)
                ? [...testMap.values()].sort((a, b) => String(a.title).localeCompare(String(b.title)))
                : testMappingData.allTestsMeta;

            filteredCounts = {
                typeCounts,
                mappingCounts: { assigned, unassigned },
                subtopics,
                availableTests,
                chapterTotal: Array.isArray(chapterScopeRows) ? chapterScopeRows.length : totalItems,
            };

            if (isUnfiltered) {
                _wholeBankCache.explorerCounts = filteredCounts;
            }
        }

        const facets = facetsRaw && wholeBankCached
            ? {
                subjects: [
                    'Physics',
                    'Chemistry',
                    'Physical Chemistry',
                    'Organic Chemistry',
                    'Inorganic Chemistry',
                    'Botany',
                    'Zoology',
                    'Mathematics',
                    'Logical Reasoning',
                    'English Proficiency',
                ],
                chapters: (facetsRaw[0] || []).filter(Boolean).sort((a, b) => String(a).localeCompare(String(b))),
                subtopics: [...new Set([...(facetsRaw[1] || []), ...(facetsRaw[2] || [])].filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b))),
                questionTypes: (wholeBankCached.facets.types || []).filter(Boolean).sort((a, b) => String(a).localeCompare(String(b))),
                statuses: (wholeBankCached.facets.statuses || []).filter(Boolean).sort((a, b) => String(a).localeCompare(String(b))),
            }
            : null;

        return Response.json(
            {
                items: pageDocs.map((doc, idx) => serializeQuestionItem(doc, skip + idx, testMappingData)),
                pagination: { page, limit, totalItems, totalPages },
                filteredSummary: filteredStats.summary,
                filteredDistribution: filteredStats.scoreDistribution,
                ...(filteredCounts ? { filteredCounts } : {}),
                ...(wholeBankStats ? { wholeBankSummary: wholeBankStats.summary, wholeBankDistribution: wholeBankStats.scoreDistribution } : {}),
                ...(facets ? { facets } : {}),
                timingsMs: {
                    query: Date.now() - tQuery,
                    total: Date.now() - t0,
                },
            },
            { headers: NO_STORE_HEADERS }
        );
    } catch (err) {
        console.error('[admin/difficulty-scores] Error:', err);
        return Response.json(
            { error: 'Failed to load difficulty score analytics.' },
            { status: 500, headers: NO_STORE_HEADERS }
        );
    }
}
