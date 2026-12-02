import 'dotenv/config';
import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';
import validator from '../src/lib/neetTestValidator.js';

dotenv.config({ path: '.env.local' });

const { validateNeetTest } = validator;

const TEST_ID = 'neet-PART-3';
const BACKUP_COLL = 'backup_pre_audit_neet_part_3_20261202_testPapers';
const AUDIT_VERSION = '2026.12.02-neet-part-3-audit';
const REPLACEMENTS_PATH =
  '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch/part3_replacements_clean.json';

const OFFICIAL_SYLLABUS = {
  Physics: ['Gravitation', 'Mechanical Properties of Solids', 'Mechanical Properties of Fluids'],
  Chemistry: ['Thermodynamics', 'Equilibrium'],
  Botany: ['Anatomy of Flowering Plants', 'Cell: The Unit of Life'],
  Zoology: ['Body Fluids and Circulation', 'Excretory Products and their Elimination']
};

const DIRECT_SLOT_REPLACEMENTS = {
  4: { id: '6aa22fc0a7a10367ba65e9d6', reason: 'Defective options/LLM monologue in original gravitation question' },
  24: { id: '6b0e17d43a2109cfea1e5330', reason: 'Out of syllabus (Thermal Properties of Matter)' },
  26: { id: '6aa22fb5a7a10367ba65e987', reason: 'Out of syllabus (Thermal Properties of Matter)' },
  83: { id: '6a98e5b5910bb37b0e5582b8', reason: 'Defective Equilibrium question (Kc = 1/3 not in options)' }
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

  const origObjIds = tp.questions.map((id) => (id instanceof ObjectId ? id : new ObjectId(String(id))));
  const origDocs = await qbColl.find({ _id: { $in: origObjIds } }).toArray();
  const origMap = new Map(origDocs.map((q) => [q._id.toString(), q]));

  const repData = JSON.parse(fs.readFileSync(REPLACEMENTS_PATH, 'utf8'));
  const cellPool = [...repData.Botany]; // 22 Cell: The Unit of Life
  const excPool = [...repData.Zoology]; // 22 Excretory Products

  // Slots 114..135 (22 Botany slots) -> Cell: The Unit of Life
  // Slots 136..151 (16 off-syllabus Breathing) + Slots 175..180 (6 Body Fluids) -> 22 Excretory Products
  const changeLog = [];
  const newIds = origObjIds.map((oid, idx) => {
    const slot = idx + 1;
    const q = origMap.get(oid.toString());
    if (!q) throw new Error(`Missing question doc at slot ${slot}`);

    if (DIRECT_SLOT_REPLACEMENTS[slot]) {
      const rep = DIRECT_SLOT_REPLACEMENTS[slot];
      changeLog.push({
        slot,
        subject: q.subject,
        oldId: oid.toString(),
        oldChapter: q.chapter || q.topic,
        newId: rep.id,
        reason: rep.reason
      });
      return new ObjectId(rep.id);
    }

    if (slot >= 114 && slot <= 135) {
      const rep = cellPool.shift();
      changeLog.push({
        slot,
        subject: 'Botany',
        oldId: oid.toString(),
        oldChapter: q.chapter || q.topic,
        newId: String(rep._id),
        newChapter: rep.chapter || rep.topic,
        reason: 'Rebalance Botany to include Cell: The Unit of Life (Official Part Test 3 Syllabus)'
      });
      return new ObjectId(String(rep._id));
    }

    if ((slot >= 136 && slot <= 151) || (slot >= 175 && slot <= 180)) {
      const rep = excPool.shift();
      changeLog.push({
        slot,
        subject: 'Zoology',
        oldId: oid.toString(),
        oldChapter: q.chapter || q.topic,
        newId: String(rep._id),
        newChapter: rep.chapter || rep.topic,
        reason:
          slot <= 151
            ? 'Out of syllabus (Breathing and Exchange of Gases)'
            : 'Rebalance Zoology to include Excretory Products and their Elimination'
      });
      return new ObjectId(String(rep._id));
    }

    return oid;
  });

  const finalDocs = await qbColl.find({ _id: { $in: newIds } }).toArray();
  const finalMap = new Map(finalDocs.map((q) => [q._id.toString(), q]));
  const orderedQs = newIds.map((id) => finalMap.get(id.toString())).filter(Boolean);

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
        syllabus: OFFICIAL_SYLLABUS,
        difficulty: 'Hard',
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
        replacedCount: changeLog.length,
        changeLog,
        verifiedSyllabus: OFFICIAL_SYLLABUS,
        chapterCounts,
        subjectCounts: check.subjectCounts,
        totalQuestions: orderedQs.length
      }
    },
    { upsert: true }
  );

  console.log('Updated neet-PART-3 successfully. Replaced:', changeLog.length);
  console.log('Subject counts:', check.subjectCounts);
  console.log('Chapter counts:', JSON.stringify(chapterCounts, null, 2));
  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
