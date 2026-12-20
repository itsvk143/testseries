import { ObjectId } from 'mongodb';
import clientPromise from '@/lib/mongodb';
import { auth } from '@/lib/auth';
import {
    SCORE_BANDS,
    SCORE_FILTER_KEYS,
    parseScoreStatus,
    evaluateScoreLabelMatch,
    validateCustomScoreRange,
    buildMongoScoreBandFilter,
    buildMongoCustomScoreFilter,
    resolveScoreSubjectProfile,
} from '@/lib/difficultyScore';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store, private' };

const CHEMISTRY_ORGANIC_RE = /organic|hydrocarbon|haloalkane|haloarene|alcohol|phenol|ether|aldehyde|ketone|carboxylic|amine|biomolecule|polymer|reactive intermediate|name reaction|isomer|goc|basic principles of organic|purification/i;
const CHEMISTRY_INORGANIC_RE = /periodic|chemical bonding|s-block|p-block|d- and f-block|d-block|f-block|coordination|hydrogen|metallurgy|isolation|qualitative|inorganic|salt analysis/i;
const CHEMISTRY_PHYSICAL_RE = /kinetics|thermodynamic|equilibrium|electrochem|redox|atomic|solution|solid state|surface chemistry|mole|basic concepts|gaseous|states of matter/i;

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

function buildDifficultyLabelFilter(difficulty) {
    if (!difficulty || difficulty === 'ALL') return null;
    if (difficulty === 'Easy') return { difficulty: { $in: ['Easy', 'easy'] } };
    if (difficulty === 'Moderate') return { difficulty: 'Moderate' };
    if (difficulty === 'Difficult') return { difficulty: 'Difficult' };
    if (difficulty === 'Very Difficult') return { difficulty: 'Very Difficult' };
    if (difficulty === 'Extremely Difficult') return { difficulty: 'Extremely Difficult' };
    return { difficulty };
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

function serializeQuestionItem(doc) {
    const evalRes = evaluateScoreLabelMatch(doc.difficultyScore, doc.difficulty);
    // Only include scoring metadata fields actually present on the document (zero fabrication)
    const scoringMetadata = {};
    for (const k of ['difficultyLevel', 'reasoningComplexity', 'pollSortRank', 'difficultyAuditedAt', 'difficultyAuditUpdatedAt', 'difficultyVerificationStatus']) {
        if (doc[k] !== undefined && doc[k] !== null) scoringMetadata[k] = doc[k];
    }
    return {
        id: String(doc._id),
        subject: doc.subject || 'Unknown',
        subjectProfile: resolveScoreSubjectProfile(doc),
        chapter: doc.chapter || 'Unspecified',
        subtopic: doc.subTopic || doc.subtopic || doc.topic || 'Unspecified',
        question: doc.question || doc.text || '',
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
        hasDiagram: Boolean(doc.hasDiagram || doc.image || doc.img),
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
        const client = await clientPromise;
        const db = client.db();
        const col = db.collection('questionBank');

        // Single-question detail view for DIFFICULTY ANALYSIS panel
        const detailId = searchParams.get('id');
        if (detailId) {
            const candidates = [detailId];
            if (ObjectId.isValid(detailId) && /^[a-f\d]{24}$/i.test(detailId)) {
                candidates.push(new ObjectId(detailId));
            }
            const doc = await col.findOne(
                { _id: { $in: candidates } },
                {
                    projection: {
                        _id: 1, subject: 1, chapter: 1, subtopic: 1, subTopic: 1, topic: 1,
                        question: 1, text: 1, type: 1, questionType: 1, status: 1, isActive: 1,
                        difficulty: 1, difficultyScore: 1, difficultyLevel: 1, reasoningComplexity: 1,
                        pollSortRank: 1, difficultyAuditedAt: 1, difficultyAuditUpdatedAt: 1,
                        difficultyVerificationStatus: 1, updatedAt: 1, hasDiagram: 1, image: 1, img: 1,
                        exam: 1, targetExams: 1,
                    },
                }
            );
            if (!doc) {
                return Response.json({ error: 'Question not found' }, { status: 404, headers: NO_STORE_HEADERS });
            }
            return Response.json(
                { item: serializeQuestionItem(doc), timingsMs: { total: Date.now() - t0 } },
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
        const minScoreRaw = searchParams.get('minScore');
        const maxScoreRaw = searchParams.get('maxScore');
        const mismatchOnly = searchParams.get('mismatchOnly') === 'true';
        const search = (searchParams.get('search') || '').trim();
        const sort = (searchParams.get('sort') || 'score_asc').trim();
        const includeAnalytics = searchParams.get('includeAnalytics') !== 'false';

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

        // Build server-side MongoDB filter clauses
        const andClauses = [];
        const subjFilter = buildSubjectFilter(subject);
        if (subjFilter) andClauses.push(subjFilter);
        if (chapter && chapter !== 'ALL') andClauses.push({ chapter });
        if (subtopic && subtopic !== 'ALL') {
            andClauses.push({ $or: [{ subTopic: subtopic }, { subtopic }, { topic: subtopic }] });
        }
        const diffFilter = buildDifficultyLabelFilter(difficulty);
        if (diffFilter) andClauses.push(diffFilter);
        if (status && status !== 'ALL') {
            if (status === 'inactive') {
                andClauses.push({ $or: [{ isActive: false }, { status: { $in: ['inactive', 'Archived-Replaced'] } }] });
            } else {
                andClauses.push({ status });
            }
        }
        if (type && type !== 'ALL') {
            const safeT = escapeRegex(type);
            andClauses.push({ $or: [{ type: { $regex: safeT, $options: 'i' } }, { questionType: { $regex: safeT, $options: 'i' } }] });
        }
        const bandFilter = buildMongoScoreBandFilter(scoreBand);
        if (bandFilter) andClauses.push(bandFilter);
        if (customRange.active) {
            andClauses.push(buildMongoCustomScoreFilter(customRange.min, customRange.max));
        }
        if (mismatchOnly) andClauses.push(buildMismatchMongoCondition());
        if (search) {
            const rx = new RegExp(escapeRegex(search), 'i');
            const searchOr = [{ question: rx }, { text: rx }, { chapter: rx }, { subtopic: rx }, { subTopic: rx }];
            if (ObjectId.isValid(search) && /^[a-f\d]{24}$/i.test(search)) {
                searchOr.push({ _id: new ObjectId(search) });
            }
            searchOr.push({ _id: search });
            andClauses.push({ $or: searchOr });
        }

        const mongoFilter = andClauses.length ? { $and: andClauses } : {};
        const skip = (page - 1) * limit;

        const tQuery = Date.now();
        const [pageDocs, filteredAgg, wholeBankAgg, facetsRaw] = await Promise.all([
            col.aggregate([
                { $match: mongoFilter },
                ...buildSortPipelineStages(sort),
                { $skip: skip },
                { $limit: limit },
                {
                    $project: {
                        _id: 1, subject: 1, chapter: 1, subtopic: 1, subTopic: 1, topic: 1,
                        question: 1, text: 1, type: 1, questionType: 1, status: 1, isActive: 1,
                        difficulty: 1, difficultyScore: 1, difficultyLevel: 1, reasoningComplexity: 1,
                        pollSortRank: 1, difficultyAuditedAt: 1, difficultyAuditUpdatedAt: 1,
                        difficultyVerificationStatus: 1, updatedAt: 1, hasDiagram: 1, image: 1, img: 1,
                    },
                },
            ]).toArray(),
            col.aggregate([
                { $match: mongoFilter },
                { $group: { _id: { score: '$difficultyScore', difficulty: '$difficulty' }, count: { $sum: 1 } } },
            ]).toArray(),
            includeAnalytics
                ? col.aggregate([
                    { $group: { _id: { score: '$difficultyScore', difficulty: '$difficulty' }, count: { $sum: 1 } } },
                ]).toArray()
                : Promise.resolve(null),
            includeAnalytics
                ? Promise.all([
                    col.distinct('chapter', subjFilter || {}),
                    col.distinct('subTopic', { ...(subjFilter || {}), ...(chapter && chapter !== 'ALL' ? { chapter } : {}) }),
                    col.distinct('subtopic', { ...(subjFilter || {}), ...(chapter && chapter !== 'ALL' ? { chapter } : {}) }),
                    col.distinct('type'),
                    col.distinct('status'),
                ])
                : Promise.resolve(null),
        ]);

        const filteredStats = buildScoreStatusSummaryFromGroup(filteredAgg);
        const wholeBankStats = wholeBankAgg ? buildScoreStatusSummaryFromGroup(wholeBankAgg) : null;
        const totalItems = filteredStats.summary.total;
        const totalPages = Math.max(1, Math.ceil(totalItems / limit));

        const facets = facetsRaw
            ? {
                subjects: [
                    'Physics',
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
                questionTypes: (facetsRaw[3] || []).filter(Boolean).sort((a, b) => String(a).localeCompare(String(b))),
                statuses: (facetsRaw[4] || []).filter(Boolean).sort((a, b) => String(a).localeCompare(String(b))),
            }
            : null;

        return Response.json(
            {
                items: pageDocs.map(serializeQuestionItem),
                pagination: { page, limit, totalItems, totalPages },
                filteredSummary: filteredStats.summary,
                filteredDistribution: filteredStats.scoreDistribution,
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
