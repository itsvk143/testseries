import 'dotenv/config';
import dotenv from 'dotenv';
import { MongoClient, ObjectId } from 'mongodb';
import validator from '../src/lib/neetTestValidator.js';

dotenv.config({ path: '.env.local' });

const { validateNeetTest } = validator;

const TEST_ID = 'neet-PART-6';
const BACKUP_COLL = 'backup_pre_audit_neet_part_6_20261202_testPapers';
const AUDIT_VERSION = '2026.12.02-neet-part-6-audit';

const OFFICIAL_SYLLABUS = {
  Physics: ['Electric Charges & Fields', 'Electrostatic Potential & Capacitance', 'Current Electricity'],
  Chemistry: ['Electrochemistry', 'Thermodynamics', 'Chemical Bonding and Molecular Structure'],
  Botany: ['Anatomy of Flowering Plants'],
  Zoology: ['Neural Control and Coordination']
};

const SLOT_REPLACEMENTS = {
  6: { id: '6a9e27bad22f5162baf18a4d', reason: 'Defective LLM self-contradiction in calculation' },
  21: { id: '6a9e27bad22f5162baf18a53', reason: 'Defective LLM self-contradiction ("Let me re-read the question")' },
  23: { id: '6a9e27bad22f5162baf18a54', reason: 'Defective LLM self-contradiction ("This does not match. Let\'s re-evaluate")' },
  43: { id: '6a9e27bad22f5162baf18a67', reason: 'Defective options/LLM self-contradiction ("Wait, the options do not match")' },
  45: { id: '6a9e27bad22f5162baf18a69', reason: 'Out of syllabus (Physics and Measurement)' },
  180: { id: '6a98eab2910bb37b0e558a53', reason: 'Out of syllabus (Animal Kingdom)' }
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

  const changeLog = [];
  const newIds = origObjIds.map((oid, idx) => {
    const slot = idx + 1;
    const q = origMap.get(oid.toString());
    if (SLOT_REPLACEMENTS[slot]) {
      const rep = SLOT_REPLACEMENTS[slot];
      changeLog.push({
        slot,
        subject: q?.subject,
        oldId: oid.toString(),
        oldChapter: q?.chapter || q?.topic,
        newId: rep.id,
        reason: rep.reason
      });
      return new ObjectId(rep.id);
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

  console.log('Updated neet-PART-6 successfully. Replaced:', changeLog.length);
  console.log('Subject counts:', check.subjectCounts);
  console.log('Chapter counts:', JSON.stringify(chapterCounts, null, 2));
  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
