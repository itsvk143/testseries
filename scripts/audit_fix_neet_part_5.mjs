import 'dotenv/config';
import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';
import validator from '../src/lib/neetTestValidator.js';

dotenv.config({ path: '.env.local' });

const { validateNeetTest } = validator;

const TEST_ID = 'neet-PART-5';
const BACKUP_COLL = 'backup_pre_audit_neet_part_5_20261202_testPapers';
const AUDIT_VERSION = '2026.12.02-neet-part-5-audit';
const REPLACEMENTS_PATH =
  '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch/part5_replacements_clean.json';

const OFFICIAL_SYLLABUS = {
  Physics: ['Oscillations', 'Waves'],
  Chemistry: ['Organic Chemistry – Some Basic Principles and Techniques', 'Hydrocarbons'],
  Botany: ['Respiration in Plants', 'Plant Growth and Development'],
  Zoology: ['Chemical Coordination and Integration']
};

const PHY_VERIFIED_IDS = [
  '6aa1a5c22fb66b27a92a45ea',
  '6aa1a5d92fb66b27a92a4686',
  '6a98e40b910bb37b0e557fd8',
  '6a98e40b910bb37b0e557fd9'
];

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
  const phyPool = [...PHY_VERIFIED_IDS];
  const botPool = [...repData.Respiration, ...repData.PlantGrowth]; // 19 + 22 = 41
  const zooPool = [...repData.ChemCoord]; // 45

  const changeLog = [];

  const newIds = origObjIds.map((oid, idx) => {
    const slot = idx + 1;
    const q = origMap.get(oid.toString());
    if (!q) throw new Error(`Missing question doc at slot ${slot}`);
    const ch = q.chapter || q.topic || '';

    if (q.subject === 'Physics') {
      const isOff = ch !== 'Oscillations and Waves' && ch !== 'Oscillations' && ch !== 'Waves';
      if (slot === 31 || isOff) {
        const newId = phyPool.shift();
        changeLog.push({
          slot,
          subject: 'Physics',
          oldId: oid.toString(),
          oldChapter: ch,
          newId,
          newChapter: 'Oscillations and Waves',
          reason: slot === 31 ? 'Defective SHM numerical calculation (omega^2=160 vs 1600)' : `Out of syllabus (${ch})`
        });
        return new ObjectId(newId);
      }
      return oid;
    }

    if (q.subject === 'Chemistry') {
      return oid;
    }

    if (q.subject === 'Botany') {
      if (ch === 'Respiration in Plants' || ch === 'Plant Growth and Development') {
        return oid;
      }
      const rep = botPool.shift();
      changeLog.push({
        slot,
        subject: 'Botany',
        oldId: oid.toString(),
        oldChapter: ch,
        newId: String(rep._id),
        newChapter: rep.chapter || rep.topic,
        reason: `Out of Part Test 5 syllabus (${ch})`
      });
      return new ObjectId(String(rep._id));
    }

    if (q.subject === 'Zoology') {
      if (ch === 'Chemical Coordination and Integration') {
        return oid;
      }
      const rep = zooPool.shift();
      changeLog.push({
        slot,
        subject: 'Zoology',
        oldId: oid.toString(),
        oldChapter: ch,
        newId: String(rep._id),
        newChapter: rep.chapter || rep.topic,
        reason: `Out of Part Test 5 syllabus (${ch})`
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
        difficulty: 'Medium',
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

  console.log('Updated neet-PART-5 successfully. Replaced:', changeLog.length);
  console.log('Subject counts:', check.subjectCounts);
  console.log('Chapter counts:', JSON.stringify(chapterCounts, null, 2));
  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
