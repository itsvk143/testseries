import 'dotenv/config';
import dotenv from 'dotenv';
import { MongoClient, ObjectId } from 'mongodb';
import validator from '../src/lib/neetTestValidator.js';

dotenv.config({ path: '.env.local' });

const { validateNeetTest } = validator;

const TEST_ID = 'neet-PART-1';
const BACKUP_COLL = 'backup_pre_audit_neet_part_1_20261202_testPapers';
const AUDIT_VERSION = '2026.12.02-neet-part-1-audit';

// Verified replacements for the 12 off-syllabus slots (3 Physics + 9 Zoology)
const SLOT_REPLACEMENTS = {
  43: '6a72f97cb0179203eda8396d', // Kinematics: v = alpha * sqrt(x)
  44: '6a72f98cb0179203eda83a65', // Kinematics: two stones dropped interval T
  45: '6a72f98cb0179203eda83a66', // Kinematics: v = 3t^2 - 6t + 4 displacement
  171: '6a9903659eed8a8c04bd39e4', // Animal Kingdom: incomplete digestive system
  172: '6a9903659eed8a8c04bd39e6', // Animal Kingdom: Aschelminthes complete digestive system
  173: '6a9903659eed8a8c04bd39ea', // Animal Kingdom: closed circulatory system advantage
  175: '6a9903659eed8a8c04bd39eb', // Animal Kingdom: asymmetrical definition
  176: '6a9903659eed8a8c04bd39ec', // Animal Kingdom: Sycon asymmetrical
  177: '6a9903659eed8a8c04bd39ed', // Animal Kingdom: radial symmetry
  178: '6a9903659eed8a8c04bd39f0', // Animal Kingdom: bilateral symmetry
  179: '6a9903659eed8a8c04bd39f2', // Animal Kingdom: cephalization
  180: '6a9903659eed8a8c04bd39f9' // Animal Kingdom: acoelomates
};

const VERIFIED_SYLLABUS = {
  Physics: ['Units & Measurements', 'Motion in a Straight Line', 'Motion in a Plane'],
  Chemistry: ['Some Basic Concepts of Chemistry', 'Structure of Atom'],
  Botany: ['Biological Classification'],
  Zoology: ['Animal Kingdom', 'Structural Organisation in Animals']
};

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();

  const tpColl = db.collection('testPapers');
  const qbColl = db.collection('questionBank');
  const backupColl = db.collection(BACKUP_COLL);
  const reportColl = db.collection('testAuditReports');

  const tp = await tpColl.findOne({ testId: TEST_ID });
  if (!tp) throw new Error(`${TEST_ID} not found`);

  const existingBackup = await backupColl.findOne({ testId: TEST_ID });
  if (!existingBackup) {
    const { _id, ...rest } = tp;
    await backupColl.insertOne({ ...rest, backedUpAt: new Date(), auditVersion: AUDIT_VERSION });
    console.log(`Backed up ${TEST_ID} to ${BACKUP_COLL}`);
  }

  const newIds = tp.questions.map((id, idx) => {
    const slot = idx + 1;
    if (SLOT_REPLACEMENTS[slot]) {
      return new ObjectId(SLOT_REPLACEMENTS[slot]);
    }
    return id instanceof ObjectId ? id : new ObjectId(String(id));
  });

  const qDocs = await qbColl.find({ _id: { $in: newIds } }).toArray();
  const qMap = new Map(qDocs.map((q) => [q._id.toString(), q]));
  const orderedQs = newIds.map((id) => qMap.get(id.toString())).filter(Boolean);

  const check = validateNeetTest({
    testId: TEST_ID,
    title: tp.title,
    exam: tp.exam || 'NEET',
    questions: orderedQs,
    duration: 180,
    totalMarks: 720
  });

  if (!check.valid) {
    throw new Error(`Post-replacement validation failed: ${JSON.stringify(check.errors)}`);
  }

  await tpColl.updateOne(
    { _id: tp._id },
    {
      $set: {
        questions: newIds,
        syllabus: VERIFIED_SYLLABUS,
        duration: 180,
        totalMarks: 720,
        lastAuditedAt: new Date(),
        auditVersion: AUDIT_VERSION,
        updatedAt: new Date()
      }
    }
  );

  const chapterCounts = {};
  for (const q of orderedQs) {
    chapterCounts[q.subject] = chapterCounts[q.subject] || {};
    const ch = q.chapter || q.topic || 'UNKNOWN';
    chapterCounts[q.subject][ch] = (chapterCounts[q.subject][ch] || 0) + 1;
  }

  await reportColl.updateOne(
    { testId: TEST_ID },
    {
      $set: {
        testId: TEST_ID,
        title: tp.title,
        status: 'VERIFIED',
        auditVersion: AUDIT_VERSION,
        auditedAt: new Date(),
        replacedSlots: SLOT_REPLACEMENTS,
        verifiedSyllabus: VERIFIED_SYLLABUS,
        chapterCounts,
        subjectCounts: check.subjectCounts,
        totalQuestions: orderedQs.length
      }
    },
    { upsert: true }
  );

  console.log('Updated neet-PART-1 successfully.');
  console.log('Subject counts:', check.subjectCounts);
  console.log('Chapter counts:', JSON.stringify(chapterCounts, null, 2));
  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
