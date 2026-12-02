import 'dotenv/config';
import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';
import validator from '../src/lib/neetTestValidator.js';

dotenv.config({ path: '.env.local' });

const { validateNeetTest } = validator;

const TEST_ID = 'neet-PART-4';
const BACKUP_COLL = 'backup_pre_audit_neet_part_4_20261202_testPapers';
const AUDIT_VERSION = '2026.12.02-neet-part-4-audit';
const REPLACEMENTS_PATH =
  '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch/part4_replacements_clean.json';

const OFFICIAL_SYLLABUS = {
  Physics: ['Thermal Properties of Matter', 'Thermodynamics', 'Kinetic Theory'],
  Chemistry: ['Redox Reactions', 'The p-Block Elements'],
  Botany: ['Cell Cycle and Cell Division', 'Photosynthesis in Higher Plants'],
  Zoology: ['Locomotion and Movement', 'Neural Control and Coordination']
};

const ELECTROCHEM_SLOTS = new Set([46, 47, 49, 51, 55, 57, 59, 70]);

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
  const thermalPool = [...repData.Thermal]; // 15
  const redoxPool = [...repData.Redox]; // 14
  const pblockPool = [...repData.PBlock]; // 4
  const photoPool = [...repData.Photosynthesis]; // 22
  const zooPool = [...repData.Locomotion, ...repData.Neural]; // 23 + 22 = 45

  // Choose 15 Kinetic Theory of Gases slots to swap with Thermal Properties of Matter (including slot 12)
  const ktgSlotsToSwap = new Set([12]);
  for (let i = 0; i < origObjIds.length && ktgSlotsToSwap.size < 15; i++) {
    const slot = i + 1;
    const q = origMap.get(origObjIds[i].toString());
    if (q?.subject === 'Physics' && (q.chapter || q.topic) === 'Kinetic Theory of Gases') {
      ktgSlotsToSwap.add(slot);
    }
  }

  // Choose 13 Cell Cycle slots + 9 off-syllabus Botany slots = 22 Photosynthesis replacements
  let cellKept = 0;
  const changeLog = [];

  const newIds = origObjIds.map((oid, idx) => {
    const slot = idx + 1;
    const q = origMap.get(oid.toString());
    if (!q) throw new Error(`Missing question doc at slot ${slot}`);
    const ch = q.chapter || q.topic || '';

    if (q.subject === 'Physics') {
      if (ktgSlotsToSwap.has(slot)) {
        const rep = thermalPool.shift();
        changeLog.push({
          slot,
          subject: 'Physics',
          oldId: oid.toString(),
          oldChapter: ch,
          newId: String(rep._id),
          newChapter: rep.chapter || rep.topic,
          reason: slot === 12 ? 'Artifact/rebalance to Thermal Properties of Matter' : 'Rebalance to include Thermal Properties of Matter'
        });
        return new ObjectId(String(rep._id));
      }
      return oid;
    }

    if (q.subject === 'Chemistry') {
      const isAllowed = ch === 'Redox Reactions and Electrochemistry' || ch === 'P-Block Elements';
      if (!isAllowed || ELECTROCHEM_SLOTS.has(slot)) {
        const rep = redoxPool.length > 0 ? redoxPool.shift() : pblockPool.shift();
        changeLog.push({
          slot,
          subject: 'Chemistry',
          oldId: oid.toString(),
          oldChapter: ch,
          newId: String(rep._id),
          newChapter: rep.chapter || rep.topic,
          reason: ELECTROCHEM_SLOTS.has(slot) ? 'Out of syllabus (Class 12 Electrochemistry)' : `Out of syllabus (${ch})`
        });
        return new ObjectId(String(rep._id));
      }
      return oid;
    }

    if (q.subject === 'Botany') {
      if (ch === 'Cell Cycle and Cell Division' && cellKept < 23) {
        cellKept++;
        return oid;
      }
      const rep = photoPool.shift();
      changeLog.push({
        slot,
        subject: 'Botany',
        oldId: oid.toString(),
        oldChapter: ch,
        newId: String(rep._id),
        newChapter: rep.chapter || rep.topic,
        reason: ch === 'Cell Cycle and Cell Division' ? 'Rebalance Botany to include Photosynthesis in Higher Plants' : `Out of syllabus (${ch})`
      });
      return new ObjectId(String(rep._id));
    }

    if (q.subject === 'Zoology') {
      const rep = zooPool.shift();
      changeLog.push({
        slot,
        subject: 'Zoology',
        oldId: oid.toString(),
        oldChapter: ch,
        newId: String(rep._id),
        newChapter: rep.chapter || rep.topic,
        reason: `Out of Part Test 4 syllabus (${ch})`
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
        difficulty: 'Easy',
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

  console.log('Updated neet-PART-4 successfully. Replaced:', changeLog.length);
  console.log('Subject counts:', check.subjectCounts);
  console.log('Chapter counts:', JSON.stringify(chapterCounts, null, 2));
  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
