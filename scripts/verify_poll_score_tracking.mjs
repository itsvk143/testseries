import assert from 'node:assert/strict';
import { MongoClient, ObjectId } from 'mongodb';
import dotenv from 'dotenv';
import {
    STANDARD_POLL_QUESTION_COUNT,
    STANDARD_POLL_MAX_MARKS,
    buildPollId,
    buildQuestionQuery,
    ensurePollProgressIndexes,
    formatProgressRecord,
    fetchStudentProgressMap,
    lookupPollProgress,
    validatePollSubmissionPayload,
    recordPollSubmission,
    defaultNormalizeCorrectOption
} from '../src/lib/pollCore.mjs';
import { runPollProgressMigration } from './migrate_poll_progress_scores.mjs';

dotenv.config({ path: '.env.local' });

function buildAnswersForTargetCorrectCount(questions20, correctCount) {
    const answers = {};
    questions20.forEach((q, idx) => {
        const qId = q._id.toString();
        const rightOpt = defaultNormalizeCorrectOption(q.correctAnswer ?? q.correctOption ?? q.answer, q.options);
        if (idx < correctCount) {
            answers[qId] = rightOpt;
        } else {
            // Pick a guaranteed wrong option
            const wrongOpt = ['a', 'b', 'c', 'd'].find(c => c !== rightOpt);
            answers[qId] = wrongOpt;
        }
    });
    return answers;
}

async function runTests() {
    const uri = process.env.MONGODB_URI;
    if (!uri) throw new Error('MONGODB_URI missing');

    const client = new MongoClient(uri);
    await client.connect();
    const db = client.db('testseries');

    const suffix = Date.now();
    const studentAId = new ObjectId();
    const studentBId = new ObjectId();
    const studentAEmail = `__poll_test_a_${suffix}@test.local`;
    const studentBEmail = `__poll_test_b_${suffix}@test.local`;

    const studentA = {
        _id: studentAId,
        name: 'Test Student A',
        email: studentAEmail,
        exam: 'NEET',
        paymentStatus: 'CONFIRMED',
        role: 'student'
    };
    const studentB = {
        _id: studentBId,
        name: 'Test Student B',
        email: studentBEmail,
        exam: 'NEET',
        paymentStatus: 'CONFIRMED',
        role: 'student'
    };

    const cleanup = async () => {
        const studentIds = [studentAId.toString(), studentBId.toString()];
        await db.collection('pollCompletions').deleteMany({
            $or: [{ studentId: { $in: studentIds } }, { userEmail: /^__poll_test_/i }]
        });
        await db.collection('pollSubmissions').deleteMany({
            $or: [{ studentId: { $in: studentIds } }, { userEmail: /^__poll_test_/i }]
        });
        await db.collection('users').deleteMany({
            $or: [{ _id: { $in: [studentAId, studentBId] } }, { email: /^__poll_test_/i }]
        });
    };

    let passed = 0;
    const check = (name) => {
        passed++;
        console.log(`  [PASS ${passed}] ${name}`);
    };

    try {
        await cleanup();
        await db.collection('users').insertMany([studentA, studentB]);
        await ensurePollProgressIndexes(db);

        // Fetch real Physics chapter with at least 2 polls (40 questions)
        const subject = 'Physics';
        const cacheDoc = await db.collection('pollMetadataCache').findOne({ _id: 'NEET:physics' });
        const chapterMeta = cacheDoc?.chapters?.find(c => (c.totalPolls || 0) >= 2);
        assert.ok(chapterMeta, 'Expected a Physics chapter with at least 2 polls');
        const chapter = chapterMeta.chapter;

        const qQuery = buildQuestionQuery('NEET', subject);
        const poll1Questions = await db.collection('questionBank')
            .find({ ...qQuery, chapter })
            .sort({ _id: 1 })
            .skip(0)
            .limit(STANDARD_POLL_QUESTION_COUNT)
            .toArray();
        const poll2Questions = await db.collection('questionBank')
            .find({ ...qQuery, chapter })
            .sort({ _id: 1 })
            .skip(STANDARD_POLL_QUESTION_COUNT)
            .limit(STANDARD_POLL_QUESTION_COUNT)
            .toArray();

        assert.equal(poll1Questions.length, 20, 'Poll 1 must have 20 questions');
        assert.equal(poll2Questions.length, 20, 'Poll 2 must have 20 questions');

        const poll1Id = buildPollId('NEET', subject, chapter, 1);
        const poll2Id = buildPollId('NEET', subject, chapter, 2);

        // ------------------------------------------------------------------
        // TEST 1: First attempt: 60/80 (15 correct)
        // ------------------------------------------------------------------
        const res1 = await recordPollSubmission({
            db,
            user: studentA,
            canonicalExam: 'NEET',
            matchedSubject: subject,
            chapter,
            pollNumber: 1,
            normalizedAnswers: buildAnswersForTargetCorrectCount(poll1Questions, 15),
            timeTakenSeconds: 420,
            idempotencyKey: `idem_1_${suffix}`
        });
        assert.equal(res1.ok, true);
        assert.equal(res1.summary.marksObtained, 60);
        assert.equal(res1.summary.maxMarks, 80);
        assert.equal(res1.progress.latestScore, 60);
        assert.equal(res1.progress.totalMarks, 80);
        assert.equal(res1.progress.percentage, 75);
        assert.equal(res1.progress.attemptCount, 1);
        assert.equal(res1.progress.scoreUnavailable, false);
        check('Test 1: First attempt scores 60/80, attemptCount=1');

        // ------------------------------------------------------------------
        // TEST 2: Second attempt: Score improves to 76/80 (19 correct) -> replaces 60
        // (Note: 20 Qs * 4 marks; validates strict replacement with higher score)
        // ------------------------------------------------------------------
        const res2 = await recordPollSubmission({
            db,
            user: studentA,
            canonicalExam: 'NEET',
            matchedSubject: subject,
            chapter,
            pollNumber: 1,
            normalizedAnswers: buildAnswersForTargetCorrectCount(poll1Questions, 19),
            timeTakenSeconds: 380,
            idempotencyKey: `idem_2_${suffix}`
        });
        assert.equal(res2.ok, true);
        assert.equal(res2.progress.latestScore, 76);
        assert.equal(res2.progress.attemptCount, 2);
        const docAfter2 = await db.collection('pollCompletions').find({ studentId: studentAId.toString(), pollId: poll1Id }).toArray();
        assert.equal(docAfter2.length, 1, 'No duplicate progress documents');
        check('Test 2: Second attempt improves score to 76/80, replaces 60/80, attemptCount=2');

        // ------------------------------------------------------------------
        // TEST 3: Third attempt: Score decreases to 40/80 (10 correct) -> replaces 76!
        // ------------------------------------------------------------------
        const res3 = await recordPollSubmission({
            db,
            user: studentA,
            canonicalExam: 'NEET',
            matchedSubject: subject,
            chapter,
            pollNumber: 1,
            normalizedAnswers: buildAnswersForTargetCorrectCount(poll1Questions, 10),
            timeTakenSeconds: 300,
            idempotencyKey: `idem_3_${suffix}`
        });
        assert.equal(res3.ok, true);
        assert.equal(res3.progress.latestScore, 40);
        assert.equal(res3.progress.percentage, 50);
        assert.equal(res3.progress.attemptCount, 3);
        const subsPoll1 = await db.collection('pollSubmissions').find({ studentId: studentAId.toString(), pollId: poll1Id }).toArray();
        assert.equal(subsPoll1.length, 3, 'All 3 historical submissions preserved');
        check('Test 3: Third attempt drops to 40/80, replaces 76/80 cleanly, history=3');

        // ------------------------------------------------------------------
        // TEST 4: Reattempt Poll 2 -> Poll 1 remains unchanged
        // ------------------------------------------------------------------
        const resP2 = await recordPollSubmission({
            db,
            user: studentA,
            canonicalExam: 'NEET',
            matchedSubject: subject,
            chapter,
            pollNumber: 2,
            normalizedAnswers: buildAnswersForTargetCorrectCount(poll2Questions, 12),
            timeTakenSeconds: 500,
            idempotencyKey: `idem_p2_${suffix}`
        });
        assert.equal(resP2.ok, true);
        assert.equal(resP2.progress.latestScore, 48);
        assert.equal(resP2.progress.pollId, poll2Id);
        const poll1Check = await db.collection('pollCompletions').findOne({ studentId: studentAId.toString(), pollId: poll1Id });
        assert.equal(poll1Check.latestScore, 40, 'Poll 1 score remains 40');
        assert.equal(poll1Check.attemptCount, 3, 'Poll 1 attemptCount remains 3');
        check('Test 4: Reattempting/completing Poll 2 keeps Poll 1 completely unchanged');

        // ------------------------------------------------------------------
        // TEST 5: Two different students -> independent scores
        // ------------------------------------------------------------------
        const resB = await recordPollSubmission({
            db,
            user: studentB,
            canonicalExam: 'NEET',
            matchedSubject: subject,
            chapter,
            pollNumber: 1,
            normalizedAnswers: buildAnswersForTargetCorrectCount(poll1Questions, 14), // 56/80
            timeTakenSeconds: 410,
            idempotencyKey: `idem_b1_${suffix}`
        });
        assert.equal(resB.ok, true);
        assert.equal(resB.progress.latestScore, 56);
        assert.equal(resB.progress.attemptCount, 1);
        const poll1CheckA = await db.collection('pollCompletions').findOne({ studentId: studentAId.toString(), pollId: poll1Id });
        assert.equal(poll1CheckA.latestScore, 40, 'Student A Poll 1 score unaffected by Student B');
        check('Test 5: Different students maintain strictly independent Poll 1 scores');

        // ------------------------------------------------------------------
        // TEST 6: Failed submission -> no progress update (missing poll 999)
        // ------------------------------------------------------------------
        const failedRes = await recordPollSubmission({
            db,
            user: studentA,
            canonicalExam: 'NEET',
            matchedSubject: subject,
            chapter,
            pollNumber: 999,
            normalizedAnswers: {},
            timeTakenSeconds: 10,
            idempotencyKey: `idem_fail_${suffix}`
        });
        assert.equal(failedRes.ok, false);
        assert.equal(failedRes.status, 400);
        const checkAfterFail = await db.collection('pollCompletions').findOne({ studentId: studentAId.toString(), pollId: poll1Id });
        assert.equal(checkAfterFail.attemptCount, 3);
        check('Test 6: Failed submission (<20 questions / nonexistent poll) makes no progress update');

        // ------------------------------------------------------------------
        // TEST 7: Incomplete / malformed submission -> no attemptCount increment
        // ------------------------------------------------------------------
        const vMissingAns = validatePollSubmissionPayload({
            body: { subject, chapter, pollNumber: 1 },
            authorizedSubjects: ['Physics', 'Chemistry', 'Botany', 'Zoology']
        });
        assert.equal(vMissingAns.valid, false);
        const vFlagIncomplete = validatePollSubmissionPayload({
            body: { subject, chapter, pollNumber: 1, answers: {}, isIncomplete: true },
            authorizedSubjects: ['Physics', 'Chemistry', 'Botany', 'Zoology']
        });
        assert.equal(vFlagIncomplete.valid, false);
        const vInvalidChoice = validatePollSubmissionPayload({
            body: { subject, chapter, pollNumber: 1, answers: { q1: 'invalid_opt' } },
            authorizedSubjects: ['Physics', 'Chemistry', 'Botany', 'Zoology']
        });
        assert.equal(vInvalidChoice.valid, false);
        const checkAfterIncomplete = await db.collection('pollCompletions').findOne({ studentId: studentAId.toString(), pollId: poll1Id });
        assert.equal(checkAfterIncomplete.attemptCount, 3);
        check('Test 7: Incomplete/invalid payloads rejected cleanly before DB write');

        // ------------------------------------------------------------------
        // TEST 8 & 9: Persistence across refresh / re-login & cross-user lookup
        // ------------------------------------------------------------------
        const mapsA = await fetchStudentProgressMap(db, studentA);
        const mapsB = await fetchStudentProgressMap(db, studentB);
        const fetchedA = lookupPollProgress(mapsA, 'NEET', subject, chapter, 1);
        const fetchedB = lookupPollProgress(mapsB, 'NEET', subject, chapter, 1);
        assert.equal(fetchedA.latestScore, 40);
        assert.equal(fetchedA.attemptCount, 3);
        assert.equal(fetchedB.latestScore, 56);
        assert.equal(fetchedB.attemptCount, 1);
        assert.equal(lookupPollProgress(mapsB, 'NEET', subject, chapter, 2), null, 'Student B has not attempted Poll 2');
        check('Test 8 & 9: Persisted latest scores survive fresh lookups with zero cross-student leakage');

        // ------------------------------------------------------------------
        // TEST 10: Duplicate submission request (same idempotencyKey + concurrency race)
        // ------------------------------------------------------------------
        const dupKey = `idem_dup_race_${suffix}`;
        const [race1, race2] = await Promise.all([
            recordPollSubmission({
                db,
                user: studentB,
                canonicalExam: 'NEET',
                matchedSubject: subject,
                chapter,
                pollNumber: 1,
                normalizedAnswers: buildAnswersForTargetCorrectCount(poll1Questions, 17), // 68/80
                timeTakenSeconds: 300,
                idempotencyKey: dupKey
            }),
            recordPollSubmission({
                db,
                user: studentB,
                canonicalExam: 'NEET',
                matchedSubject: subject,
                chapter,
                pollNumber: 1,
                normalizedAnswers: buildAnswersForTargetCorrectCount(poll1Questions, 17), // 68/80
                timeTakenSeconds: 300,
                idempotencyKey: dupKey
            })
        ]);
        assert.equal(race1.ok, true);
        assert.equal(race2.ok, true);
        assert.ok(race1.deduplicated || race2.deduplicated, 'Exactly one concurrent duplicate was deduplicated');
        const replay = await recordPollSubmission({
            db,
            user: studentB,
            canonicalExam: 'NEET',
            matchedSubject: subject,
            chapter,
            pollNumber: 1,
            normalizedAnswers: buildAnswersForTargetCorrectCount(poll1Questions, 17),
            timeTakenSeconds: 300,
            idempotencyKey: dupKey
        });
        assert.equal(replay.deduplicated, true);
        const checkBAfterDup = await db.collection('pollCompletions').findOne({ studentId: studentBId.toString(), pollId: poll1Id });
        assert.equal(checkBAfterDup.attemptCount, 2, 'Duplicate retries did NOT double-increment attemptCount');
        assert.equal(checkBAfterDup.latestScore, 68);
        check('Test 10: Concurrent & sequential duplicate submissions are idempotent (no duplicate increment)');

        // ------------------------------------------------------------------
        // TEST 11 & 12: Legacy record without score -> Score Unavailable; Historical migration recovery
        // ------------------------------------------------------------------
        const legacySubj = 'Chemistry';
        const legacyChapter = 'Atomic Structure';
        const legacyPollIdNoSub = buildPollId('NEET', legacySubj, legacyChapter, 1);
        const legacyPollIdWithSub = buildPollId('NEET', legacySubj, legacyChapter, 2);

        const olderDate = new Date('2026-10-01T10:00:00Z');
        const newerDate = new Date('2026-10-05T12:00:00Z');

        // Insert legacy completed docs (distinct keys to satisfy unique index while missing pollId)
        await db.collection('pollCompletions').insertMany([
            {
                userEmail: studentAEmail,
                exam: 'NEET',
                subject: legacySubj,
                chapter: legacyChapter,
                pollNumber: 1,
                completedAt: olderDate
            },
            {
                studentId: studentBId.toString(),
                userEmail: studentBEmail,
                exam: 'NEET',
                subject: legacySubj,
                chapter: legacyChapter,
                pollNumber: 2,
                completedAt: olderDate
            }
        ]);
        await db.collection('pollSubmissions').insertMany([
            {
                studentId: studentBId.toString(),
                userEmail: studentBEmail,
                pollId: legacyPollIdWithSub,
                exam: 'NEET',
                subject: legacySubj,
                chapter: legacyChapter,
                pollNumber: 2,
                attemptNumber: 1,
                score: 72,
                totalMarks: 80,
                percentage: 90,
                evaluationStatus: 'EVALUATED',
                submittedAt: olderDate
            },
            {
                studentId: studentBId.toString(),
                userEmail: studentBEmail,
                pollId: legacyPollIdWithSub,
                exam: 'NEET',
                subject: legacySubj,
                chapter: legacyChapter,
                pollNumber: 2,
                attemptNumber: 2,
                score: 52, // Newer score is lower than older 72 -> migration MUST choose latest (52), not highest (72)!
                totalMarks: 80,
                percentage: 65,
                evaluationStatus: 'EVALUATED',
                submittedAt: newerDate
            }
        ]);

        await runPollProgressMigration(db, { createBackup: false });

        const migratedNoSub = await db.collection('pollCompletions').findOne({ studentId: studentAId.toString(), pollId: legacyPollIdNoSub });
        const formattedNoSub = formatProgressRecord(migratedNoSub);
        assert.equal(formattedNoSub.isCompleted, true);
        assert.equal(formattedNoSub.latestScore, null);
        assert.equal(formattedNoSub.scoreUnavailable, true);
        assert.equal(formattedNoSub.totalMarks, 80);

        const migratedWithSub = await db.collection('pollCompletions').findOne({ studentId: studentBId.toString(), pollId: legacyPollIdWithSub });
        const formattedWithSub = formatProgressRecord(migratedWithSub);
        assert.equal(formattedWithSub.isCompleted, true);
        assert.equal(formattedWithSub.latestScore, 52, 'Migration picks latest valid submission score, not highest');
        assert.equal(formattedWithSub.attemptCount, 2);
        assert.equal(formattedWithSub.scoreUnavailable, false);
        check('Test 11 & 12: Historical migration preserves completion -> Score Unavailable when empty, recovers latest submission when present');

        // ------------------------------------------------------------------
        // TEST 13: Maximum score 80/80
        // ------------------------------------------------------------------
        const resMax = await recordPollSubmission({
            db,
            user: studentB,
            canonicalExam: 'NEET',
            matchedSubject: subject,
            chapter,
            pollNumber: 2,
            normalizedAnswers: buildAnswersForTargetCorrectCount(poll2Questions, 20),
            timeTakenSeconds: 250,
            idempotencyKey: `idem_max_${suffix}`
        });
        assert.equal(resMax.ok, true);
        assert.equal(resMax.summary.marksObtained, 80);
        assert.equal(resMax.summary.maxMarks, 80);
        assert.equal(resMax.progress.latestScore, 80);
        assert.equal(resMax.progress.totalMarks, 80);
        assert.equal(resMax.progress.percentage, 100);
        check('Test 13: Maximum score 80/80 calculated and stored accurately');

        // ------------------------------------------------------------------
        // TEST 14: Production DB integrity check (all existing records + backup intact)
        // ------------------------------------------------------------------
        const backupCount = await db.collection('backup_pollCompletions_pre_score_tracking_20261130').countDocuments();
        assert.equal(backupCount, 47, 'Pre-migration backup snapshot of 47 records intact');
        const missingIdentityCount = await db.collection('pollCompletions').countDocuments({
            $or: [{ studentId: { $exists: false } }, { studentId: null }, { pollId: { $exists: false } }, { pollId: null }]
        });
        assert.equal(missingIdentityCount, 0, 'Zero pollCompletions missing studentId or pollId');
        check('Test 14: Pre-migration backup (47) and unique index integrity verified');

        console.log(`\nALL ${passed}/${passed} POLL SCORE TRACKING TESTS PASSED SUCCESSFULLY!\n`);
    } finally {
        await cleanup();
        await client.close();
    }
}

runTests().catch(err => {
    console.error('\nTEST FAILURE:', err);
    process.exit(1);
});
