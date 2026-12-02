import 'dotenv/config';
import dotenv from 'dotenv';
import fs from 'fs';
import crypto from 'crypto';
import { MongoClient, ObjectId } from 'mongodb';
import validator from '../src/lib/neetTestValidator.js';

const {
  NEET_SUBJECTS,
  NEET_TARGET_PER_SUBJECT,
  NEET_TOTAL_QUESTIONS,
  NEET_TOTAL_MARKS,
  NEET_DURATION_MINUTES,
  getTestClassScope,
  classifyQuestionClass,
  normalizeAnswerIndex,
  getQuestionText,
  validateNeetQuestion,
  validateNeetTest
} = validator;

dotenv.config({ path: '.env.local' });

const DRY_RUN = process.argv.includes('--dry-run');
const BACKUP_COLL = 'backup_pre_global_neet_audit_20261202_testPapers';
const AUDIT_VERSION = '2026.12.02-global-neet-audit-v1';
const SCRATCH_OUT =
  '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch/global_audit_summary.json';

function toObjectIds(ids) {
  return (ids || []).flatMap((id) => {
    try {
      return [new ObjectId(id), id.toString()];
    } catch {
      return [String(id)];
    }
  });
}

function normText(q) {
  return getQuestionText(q).toLowerCase().replace(/\s+/g, ' ').trim();
}

function hashTestSeed(testId) {
  const h = crypto.createHash('md5').update(String(testId)).digest();
  return h.readUInt32BE(0);
}

async function buildCleanPool(db) {
  const allDocs = await db
    .collection('questionBank')
    .find({ subject: { $in: NEET_SUBJECTS } })
    .toArray();

  const pool = {
    Physics: { '11': [], '12': [] },
    Chemistry: { '11': [], '12': [] },
    Botany: { '11': [], '12': [] },
    Zoology: { '11': [], '12': [] }
  };

  for (const q of allDocs) {
    if (q.exam && !/NEET/i.test(q.exam) && !/JEE Main/i.test(q.exam)) continue;
    const res = validateNeetQuestion(q, 'FULL');
    if (!res.valid) continue;
    const cls = classifyQuestionClass(q);
    if (cls !== '11' && cls !== '12') continue;
    pool[q.subject][cls].push(q);
  }

  return pool;
}

function pickFromPool({ poolList, usedIds, usedTexts, startOffset, count }) {
  const picked = [];
  if (!poolList || poolList.length === 0 || count <= 0) return picked;
  const n = poolList.length;
  for (let i = 0; i < n && picked.length < count; i++) {
    const candidate = poolList[(startOffset + i) % n];
    const idStr = candidate._id.toString();
    const txt = normText(candidate);
    if (usedIds.has(idStr) || usedTexts.has(txt)) continue;
    usedIds.add(idStr);
    usedTexts.add(txt);
    picked.push(candidate);
  }
  return picked;
}

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();

  console.log(`Starting Global NEET Audit & Remediation (DRY_RUN=${DRY_RUN})...`);
  const pool = await buildCleanPool(db);
  for (const s of NEET_SUBJECTS) {
    console.log(`Clean pool ${s}: Class 11=${pool[s]['11'].length}, Class 12=${pool[s]['12'].length}`);
  }

  const testPapers = await db
    .collection('testPapers')
    .find({ testId: { $regex: /^neet-(MOCK|CUSTOM|PART|CT|SUNDAY)-/i } })
    .sort({ testId: 1 })
    .toArray();

  console.log(`Discovered ${testPapers.length} eligible NEET tests.`);

  const summary = {
    dryRun: DRY_RUN,
    totalTests: testPapers.length,
    alreadyClean: 0,
    fixedTests: 0,
    failedTests: [],
    totalQuestionsAudited: 0,
    totalReplacedOrRemoved: 0,
    totalClonedNormalized: 0,
    byCategory: {},
    sampleChanges: []
  };

  const backupColl = db.collection(BACKUP_COLL);
  const qbColl = db.collection('questionBank');
  const tpColl = db.collection('testPapers');
  const reportColl = db.collection('testAuditReports');

  for (const tp of testPapers) {
    const { testId, title } = tp;
    const cat = testId.split('-').slice(0, 2).join('-');
    summary.byCategory[cat] = summary.byCategory[cat] || {
      total: 0,
      alreadyClean: 0,
      fixed: 0,
      failed: 0,
      replaced: 0,
      cloned: 0
    };
    summary.byCategory[cat].total++;

    const rawIds = tp.questions || [];
    summary.totalQuestionsAudited += rawIds.length;
    const qDocs = await qbColl.find({ _id: { $in: toObjectIds(rawIds) } }).toArray();
    const qMap = new Map(qDocs.map((q) => [q._id.toString(), q]));
    const orderedQs = rawIds.map((id) => qMap.get(String(id))).filter(Boolean);

    const preCheck = validateNeetTest({
      testId,
      title,
      exam: tp.exam || 'NEET',
      questions: orderedQs,
      duration: tp.duration,
      totalMarks: tp.totalMarks
    });

    if (preCheck.valid) {
      summary.alreadyClean++;
      summary.byCategory[cat].alreadyClean++;
      continue;
    }

    // Back up original testPaper before modifying
    if (!DRY_RUN) {
      const existingBackup = await backupColl.findOne({ testId });
      if (!existingBackup) {
        const { _id, ...rest } = tp;
        await backupColl.insertOne({ ...rest, backedUpAt: new Date(), auditVersion: AUDIT_VERSION });
      }
    }

    const classScope = getTestClassScope(testId, title);
    const keptBySubject = { Physics: [], Chemistry: [], Botany: [], Zoology: [] };
    const usedIds = new Set();
    const usedTexts = new Set();
    let clonedCount = 0;
    let droppedCount = 0;

    for (const q of orderedQs) {
      if (!q || !NEET_SUBJECTS.includes(q.subject)) {
        droppedCount++;
        continue;
      }
      if (keptBySubject[q.subject].length >= NEET_TARGET_PER_SUBJECT) {
        droppedCount++;
        continue;
      }

      const idStr = q._id.toString();
      const txt = normText(q);
      if (usedIds.has(idStr) || usedTexts.has(txt)) {
        droppedCount++;
        continue;
      }

      const qRes = validateNeetQuestion(q, classScope);
      if (qRes.valid) {
        usedIds.add(idStr);
        usedTexts.add(txt);
        keptBySubject[q.subject].push(q);
        continue;
      }

      // If the ONLY error is string answer key (e.g. "b") that normalizes cleanly, clone test-specifically
      if (qRes.errors.length === 1 && qRes.errors[0] === 'invalid_answer_key') {
        const normAns = normalizeAnswerIndex(q);
        if (normAns !== null) {
          if (!DRY_RUN) {
            const { _id, ...qBody } = q;
            const clonedDoc = {
              ...qBody,
              correctAnswer: normAns,
              correctOptionIndex: normAns,
              clonedFrom: q._id,
              auditTestId: testId,
              auditVersion: AUDIT_VERSION,
              updatedAt: new Date()
            };
            const ins = await qbColl.insertOne(clonedDoc);
            clonedDoc._id = ins.insertedId;
            usedIds.add(clonedDoc._id.toString());
            usedTexts.add(txt);
            keptBySubject[q.subject].push(clonedDoc);
          } else {
            const simDoc = { ...q, correctAnswer: normAns, correctOptionIndex: normAns };
            usedIds.add(idStr);
            usedTexts.add(txt);
            keptBySubject[q.subject].push(simDoc);
          }
          clonedCount++;
          continue;
        }
      }

      droppedCount++;
    }

    // Fill deficits per subject
    const seed = hashTestSeed(testId);
    let addedCount = 0;
    for (let sIdx = 0; sIdx < NEET_SUBJECTS.length; sIdx++) {
      const subj = NEET_SUBJECTS[sIdx];
      const deficit = NEET_TARGET_PER_SUBJECT - keptBySubject[subj].length;
      if (deficit <= 0) continue;

      let picked = [];
      if (classScope === '11' || classScope === '12') {
        picked = pickFromPool({
          poolList: pool[subj][classScope],
          usedIds,
          usedTexts,
          startOffset: (seed + sIdx * 37) % Math.max(1, pool[subj][classScope].length),
          count: deficit
        });
      } else {
        // FULL syllabus: balance Class 11 and Class 12 candidates
        const half11 = Math.ceil(deficit / 2);
        const p11 = pickFromPool({
          poolList: pool[subj]['11'],
          usedIds,
          usedTexts,
          startOffset: (seed + sIdx * 37) % Math.max(1, pool[subj]['11'].length),
          count: half11
        });
        const rem = deficit - p11.length;
        const p12 = pickFromPool({
          poolList: pool[subj]['12'],
          usedIds,
          usedTexts,
          startOffset: (seed + sIdx * 53) % Math.max(1, pool[subj]['12'].length),
          count: rem
        });
        picked = [...p11, ...p12];
        if (picked.length < deficit) {
          const extra11 = pickFromPool({
            poolList: pool[subj]['11'],
            usedIds,
            usedTexts,
            startOffset: 0,
            count: deficit - picked.length
          });
          picked = [...picked, ...extra11];
        }
      }

      keptBySubject[subj].push(...picked);
      addedCount += picked.length;
    }

    const finalQuestions = [
      ...keptBySubject.Physics,
      ...keptBySubject.Chemistry,
      ...keptBySubject.Botany,
      ...keptBySubject.Zoology
    ];

    const postCheck = validateNeetTest({
      testId,
      title,
      exam: tp.exam || 'NEET',
      questions: finalQuestions,
      duration: NEET_DURATION_MINUTES,
      totalMarks: NEET_TOTAL_MARKS
    });

    if (!postCheck.valid) {
      summary.failedTests.push({ testId, classScope, errors: postCheck.errors });
      summary.byCategory[cat].failed++;
      continue;
    }

    if (!DRY_RUN) {
      const finalIds = finalQuestions.map((q) => q._id);
      await tpColl.updateOne(
        { _id: tp._id },
        {
          $set: {
            questions: finalIds,
            duration: NEET_DURATION_MINUTES,
            totalMarks: NEET_TOTAL_MARKS,
            lastAuditedAt: new Date(),
            auditVersion: AUDIT_VERSION,
            updatedAt: new Date()
          }
        }
      );

      await reportColl.updateOne(
        { testId },
        {
          $set: {
            testId,
            title,
            classScope,
            status: 'VERIFIED',
            auditVersion: AUDIT_VERSION,
            auditedAt: new Date(),
            preAuditErrors: preCheck.errors,
            preAuditFlaggedCount: preCheck.flaggedQuestions.length,
            replacedOrRemovedCount: droppedCount,
            addedCount,
            clonedNormalizedCount: clonedCount,
            postAuditSubjectCounts: postCheck.subjectCounts,
            postAuditTotalQuestions: finalQuestions.length
          }
        },
        { upsert: true }
      );
    }

    summary.fixedTests++;
    summary.totalReplacedOrRemoved += addedCount;
    summary.totalClonedNormalized += clonedCount;
    summary.byCategory[cat].fixed++;
    summary.byCategory[cat].replaced += addedCount;
    summary.byCategory[cat].cloned += clonedCount;

    if (summary.sampleChanges.length < 15) {
      summary.sampleChanges.push({
        testId,
        classScope,
        preFlagged: preCheck.flaggedQuestions.length,
        preCounts: preCheck.subjectCounts,
        addedCount,
        clonedCount
      });
    }
  }

  fs.writeFileSync(SCRATCH_OUT, JSON.stringify(summary, null, 2));
  console.log('\n=== GLOBAL AUDIT SUMMARY ===');
  console.log(JSON.stringify(summary, null, 2));

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
