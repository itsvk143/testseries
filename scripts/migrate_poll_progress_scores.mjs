import { MongoClient } from 'mongodb';
import dotenv from 'dotenv';
import {
    STANDARD_POLL_MAX_MARKS,
    buildPollId,
    isAdminUser,
    resolveExamForPoll,
    ensurePollProgressIndexes,
    buildEmailRegex
} from '../src/lib/pollCore.mjs';

dotenv.config({ path: '.env.local' });

const BACKUP_COLLECTION = 'backup_pollCompletions_pre_score_tracking_20261130';

export async function runPollProgressMigration(db, { createBackup = true } = {}) {
    const completionsCol = db.collection('pollCompletions');
    const submissionsCol = db.collection('pollSubmissions');
    const usersCol = db.collection('users');

    // 1. Take an immutable pre-migration backup snapshot if it doesn't exist yet
    const existingDocs = await completionsCol.find({}).toArray();
    if (createBackup && existingDocs.length > 0) {
        const existingBackupCols = await db.listCollections({ name: BACKUP_COLLECTION }).toArray();
        if (existingBackupCols.length === 0) {
            await db.collection(BACKUP_COLLECTION).insertMany(
                existingDocs.map(doc => ({ ...doc, _backedUpAt: new Date() }))
            );
            console.log(`[Backup] Created ${BACKUP_COLLECTION} with ${existingDocs.length} records.`);
        } else {
            const backupCount = await db.collection(BACKUP_COLLECTION).countDocuments();
            console.log(`[Backup] ${BACKUP_COLLECTION} already exists (${backupCount} records), preserving original snapshot.`);
        }
    }

    // 2. Build email -> user map
    const users = await usersCol.find({}, { projection: { _id: 1, email: 1, role: 1, isAdmin: 1, exam: 1, examPreparingFor: 1 } }).toArray();
    const userByEmail = new Map();
    for (const u of users) {
        const em = String(u.email || '').trim().toLowerCase();
        if (em) userByEmail.set(em, u);
    }

    // 3. Migrate & enrich each completion document idempotently
    let totalProcessed = 0;
    let recoveredWithScore = 0;
    let markedScoreUnavailable = 0;
    let preservedNewerScore = 0;
    let orphanCount = 0;

    for (const doc of existingDocs) {
        totalProcessed++;
        const normalizedEmail = String(doc.userEmail || '').trim().toLowerCase();
        const user = userByEmail.get(normalizedEmail);
        if (!user) {
            orphanCount++;
            console.warn(`[Warn] Orphan pollCompletion _id=${doc._id} email=${doc.userEmail}`);
            continue;
        }

        const studentId = doc.studentId || user._id.toString();
        const adminFlag = isAdminUser(user);
        const examForPoll = resolveExamForPoll(doc.exam || user.exam || user.examPreparingFor || 'NEET', doc.subject, adminFlag);
        const canonicalChapter = String(doc.chapter || '').trim();
        const pollNumber = Number(doc.pollNumber) || 1;
        const pollId = doc.pollId || buildPollId(examForPoll, doc.subject, canonicalChapter, pollNumber);

        // Look up any valid evaluated submission history for this student + poll
        const emailRegex = buildEmailRegex(normalizedEmail);
        const validSubs = await submissionsCol.find({
            $or: [
                { studentId, pollId },
                ...(emailRegex ? [{ userEmail: emailRegex, exam: examForPoll, subject: doc.subject, chapter: canonicalChapter, pollNumber }] : [])
            ],
            $and: [
                { $or: [{ evaluationStatus: 'EVALUATED' }, { evaluationStatus: { $exists: false } }] },
                { score: { $type: 'number' } }
            ]
        }).sort({ submittedAt: -1 }).toArray();

        const totalMarks = typeof doc.totalMarks === 'number' && doc.totalMarks > 0
            ? doc.totalMarks
            : STANDARD_POLL_MAX_MARKS;

        const now = new Date();
        const updateSet = {
            studentId,
            userEmail: normalizedEmail,
            pollId,
            exam: examForPoll,
            subject: doc.subject,
            chapter: canonicalChapter,
            pollNumber,
            isCompleted: doc.isCompleted !== false,
            totalMarks,
            updatedAt: now
        };

        if (validSubs.length > 0) {
            const latestSub = validSubs[0];
            const latestSubDate = latestSub.submittedAt ? new Date(latestSub.submittedAt) : null;
            const existingLatestDate = doc.latestAttemptAt ? new Date(doc.latestAttemptAt) : null;

            // Do not overwrite newer evaluated progress with older submission records
            if (
                typeof doc.latestScore === 'number' &&
                !doc.scoreUnavailable &&
                existingLatestDate &&
                latestSubDate &&
                existingLatestDate > latestSubDate
            ) {
                preservedNewerScore++;
            } else {
                const subTotalMarks = typeof latestSub.totalMarks === 'number' && latestSub.totalMarks > 0
                    ? latestSub.totalMarks
                    : totalMarks;
                updateSet.latestScore = latestSub.score;
                updateSet.totalMarks = subTotalMarks;
                updateSet.percentage = Number(((latestSub.score / subTotalMarks) * 100).toFixed(2));
                updateSet.scoreUnavailable = false;
                updateSet.latestAttemptAt = latestSubDate || doc.latestAttemptAt || doc.completedAt || null;
                updateSet.latestSubmissionId = latestSub._id.toString();
                updateSet.attemptCount = Math.max(Number(doc.attemptCount || 0), validSubs.length);
                recoveredWithScore++;
            }
        } else if (typeof doc.latestScore === 'number' && !doc.scoreUnavailable) {
            // Already has an evaluated latestScore
            updateSet.percentage = Number(((doc.latestScore / totalMarks) * 100).toFixed(2));
            updateSet.scoreUnavailable = false;
            updateSet.attemptCount = Math.max(Number(doc.attemptCount || 0), 1);
            updateSet.latestAttemptAt = doc.latestAttemptAt || doc.completedAt || null;
            preservedNewerScore++;
        } else {
            // No historical score exists in MongoDB; preserve completion and mark Score Unavailable
            updateSet.latestScore = null;
            updateSet.percentage = null;
            updateSet.scoreUnavailable = true;
            updateSet.attemptCount = Math.max(Number(doc.attemptCount || 0), 1);
            updateSet.latestAttemptAt = doc.latestAttemptAt || doc.completedAt || null;
            markedScoreUnavailable++;
        }

        await completionsCol.updateOne({ _id: doc._id }, { $set: updateSet });
    }

    // 4. Deduplicate any colliding (studentId, pollId) pairs before adding unique index
    const duplicates = await completionsCol.aggregate([
        { $match: { studentId: { $exists: true, $ne: null }, pollId: { $exists: true, $ne: null } } },
        { $group: { _id: { studentId: '$studentId', pollId: '$pollId' }, ids: { $push: '$_id' }, docs: { $push: '$$ROOT' }, count: { $sum: 1 } } },
        { $match: { count: { $gt: 1 } } }
    ]).toArray();

    let duplicatesMerged = 0;
    for (const group of duplicates) {
        // Keep record with most recent attempt/completion and numeric score preference
        const sorted = [...group.docs].sort((a, b) => {
            const aHasScore = typeof a.latestScore === 'number' && !a.scoreUnavailable ? 1 : 0;
            const bHasScore = typeof b.latestScore === 'number' && !b.scoreUnavailable ? 1 : 0;
            if (bHasScore !== aHasScore) return bHasScore - aHasScore;
            const aTime = new Date(a.latestAttemptAt || a.completedAt || 0).getTime();
            const bTime = new Date(b.latestAttemptAt || b.completedAt || 0).getTime();
            return bTime - aTime;
        });

        const keeper = sorted[0];
        const redundantIds = sorted.slice(1).map(d => d._id);
        const totalAttemptSum = sorted.reduce((acc, d) => Math.max(acc, Number(d.attemptCount || 1)), 1);

        await completionsCol.updateOne({ _id: keeper._id }, { $set: { attemptCount: totalAttemptSum } });
        await completionsCol.deleteMany({ _id: { $in: redundantIds } });
        duplicatesMerged += redundantIds.length;
    }

    // 5. Ensure compound unique index (studentId + pollId) and query indexes
    await ensurePollProgressIndexes(db);

    return {
        totalProcessed,
        recoveredWithScore,
        markedScoreUnavailable,
        preservedNewerScore,
        orphanCount,
        duplicatesMerged
    };
}

// Run when executed directly from CLI
const isDirectRun = process.argv[1] && process.argv[1].endsWith('migrate_poll_progress_scores.mjs');
if (isDirectRun) {
    const uri = process.env.MONGODB_URI;
    if (!uri) {
        console.error('MONGODB_URI is required in .env.local');
        process.exit(1);
    }

    const client = new MongoClient(uri);
    try {
        await client.connect();
        const db = client.db('testseries');
        const report = await runPollProgressMigration(db);
        console.log('\n=== Poll Progress Migration Report ===');
        console.log(JSON.stringify(report, null, 2));

        const indexes = await db.collection('pollCompletions').indexes();
        const subIndexes = await db.collection('pollSubmissions').indexes();
        console.log('pollCompletions indexes:', indexes.map(i => ({ name: i.name, key: i.key, unique: !!i.unique })));
        console.log('pollSubmissions indexes:', subIndexes.map(i => ({ name: i.name, key: i.key, unique: !!i.unique })));
    } catch (err) {
        console.error('Migration failed:', err);
        process.exitCode = 1;
    } finally {
        await client.close();
    }
}
