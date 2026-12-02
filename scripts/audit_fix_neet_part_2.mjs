import 'dotenv/config';
import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';
import validator from '../src/lib/neetTestValidator.js';

dotenv.config({ path: '.env.local' });

const { validateNeetTest } = validator;

const TEST_ID = 'neet-PART-2';
const BACKUP_COLL = 'backup_pre_audit_neet_part_2_20261202_testPapers';
const AUDIT_VERSION = '2026.12.02-neet-part-2-audit';
const REPLACEMENTS_PATH =
  '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch/part2_replacements_clean.json';

const ALLOWED_CHAPTERS = {
  Physics: new Set([
    'laws of motion',
    'work, energy, and power',
    'work, energy and power',
    'rotational motion',
    'system of particles and rotational motion'
  ]),
  Chemistry: new Set([
    'classification of elements and periodicity in properties',
    'classification of elements and periodicity',
    'chemical bonding and molecular structure'
  ]),
  Botany: new Set(['plant kingdom', 'morphology of flowering plants']),
  Zoology: new Set(['biomolecules', 'breathing and exchange of gases'])
};

const OFFICIAL_SYLLABUS = {
  Physics: ['Laws of Motion', 'Work, Energy & Power', 'System of Particles & Rotational Motion'],
  Chemistry: ['Classification of Elements and Periodicity', 'Chemical Bonding and Molecular Structure'],
  Botany: ['Plant Kingdom', 'Morphology of Flowering Plants'],
  Zoology: ['Biomolecules', 'Breathing and Exchange of Gases']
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
  const plantPool = [...repData.PlantKingdom];
  const zooPool = [...repData.Biomolecules, ...repData.Breathing];

  const changeLog = [];
  const newIds = origObjIds.map((oid, idx) => {
    const slot = idx + 1;
    const q = origMap.get(oid.toString());
    if (!q) throw new Error(`Missing question doc at slot ${slot}`);
    const ch = (q.chapter || q.topic || '').toLowerCase().trim();
    if (ALLOWED_CHAPTERS[q.subject]?.has(ch)) {
      return oid;
    }

    let replacement = null;
    if (q.subject === 'Botany') {
      replacement = plantPool.shift();
    } else if (q.subject === 'Zoology') {
      replacement = zooPool.shift();
    }
    if (!replacement) {
      throw new Error(`Ran out of replacements for ${q.subject} at slot ${slot}`);
    }

    changeLog.push({
      slot,
      subject: q.subject,
      oldId: oid.toString(),
      oldChapter: q.chapter || q.topic,
      newId: String(replacement._id),
      newChapter: replacement.chapter || replacement.topic,
      reason: 'Out of NEET Part Test 2 syllabus'
    });
    return new ObjectId(String(replacement._id));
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

  console.log('Updated neet-PART-2 successfully. Replaced:', changeLog.length);
  console.log('Subject counts:', check.subjectCounts);
  console.log('Chapter counts:', JSON.stringify(chapterCounts, null, 2));
  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
