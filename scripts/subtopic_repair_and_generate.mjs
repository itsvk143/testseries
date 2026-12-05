import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';

dotenv.config({ path: '.env.local' });

const ARTIFACT_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6';
const JEE_SUBJECTS = new Set(['Physics', 'Chemistry', 'Mathematics']);
const NEET_SUBJECTS = new Set(['Physics', 'Chemistry', 'Botany', 'Zoology']);

function slugify(s) {
  return String(s || '')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function selectBalancedQuestions(docs, targetCount) {
  const easy = docs.filter((d) => String(d.difficulty || '').toUpperCase() === 'EASY');
  const mod = docs.filter((d) => ['MEDIUM', 'MODERATE'].includes(String(d.difficulty || '').toUpperCase()));
  const diff = docs.filter((d) => String(d.difficulty || '').toUpperCase() === 'DIFFICULT');
  const other = docs.filter((d) => !['EASY', 'MEDIUM', 'MODERATE', 'DIFFICULT'].includes(String(d.difficulty || '').toUpperCase()));

  const total = docs.length;
  const pick = [];
  const used = new Set();

  const takeFrom = (arr, n) => {
    for (const d of arr) {
      if (pick.length >= targetCount || n <= 0) break;
      const id = String(d._id);
      if (!used.has(id)) {
        used.add(id);
        pick.push(d._id);
        n--;
      }
    }
  };

  takeFrom(easy, Math.round((easy.length / total) * targetCount));
  takeFrom(mod, Math.round((mod.length / total) * targetCount));
  takeFrom(diff, Math.round((diff.length / total) * targetCount));
  takeFrom([...mod, ...easy, ...diff, ...other], targetCount - pick.length);

  return pick;
}

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const qb = db.collection('questionBank');
  const tp = db.collection('testPapers');
  const bak = db.collection('backup_pre_subtopic_audit_repair_20261203_testPapers');

  // 1. Backup all existing JEE Main & NEET SUBTOPIC testPapers
  const existingAll = await tp.find({ testId: /^(jee-mains|neet)-SUBTOPIC/i }).toArray();
  let backedUp = 0;
  for (const p of existingAll) {
    if (!(await bak.findOne({ origObjectId: p._id }))) {
      const { _id, ...rest } = p;
      await bak.insertOne({ ...rest, origObjectId: _id, backedUpAt: new Date() });
      backedUp++;
    }
  }

  // 2. Repair existing SUBTOPIC testPapers (config isolation + missing chapter/subtopic)
  let jeeRepaired = 0;
  let neetRepaired = 0;
  const existingTestIds = new Set(existingAll.map((p) => p.testId));

  for (const p of existingAll) {
    const isJee = /^jee-mains-SUBTOPIC/i.test(p.testId);
    const maxQ = isJee ? 25 : 45;
    const expectedExam = isJee ? 'JEE Main' : 'NEET';
    const updates = {};

    if (p.exam !== expectedExam) updates.exam = expectedExam;
    if (p.type !== 'SUBTOPIC') updates.type = 'SUBTOPIC';
    if (p.duration !== 60) updates.duration = 60;
    if (p.isActive === false) updates.isActive = true;

    let qArr = Array.isArray(p.questions) ? [...p.questions] : [];
    if (qArr.length > maxQ) {
      qArr = qArr.slice(0, maxQ);
      updates.questions = qArr;
      if (Array.isArray(p.questionIds)) {
        updates.questionIds = p.questionIds.slice(0, maxQ);
      }
    }

    const expectedMarks = qArr.length * 4;
    if (p.totalMarks !== expectedMarks) updates.totalMarks = expectedMarks;

    if (!p.chapter && qArr.length > 0) {
      const sampleQ = await qb.findOne({ _id: new ObjectId(qArr[0]) }, { projection: { chapter: 1, subtopic: 1, subTopic: 1 } });
      if (sampleQ?.chapter) updates.chapter = sampleQ.chapter;
      if (!p.subtopic && (sampleQ?.subtopic || sampleQ?.subTopic)) {
        updates.subtopic = sampleQ.subtopic || sampleQ.subTopic;
        updates.subTopic = updates.subtopic;
      }
    }
    if (!p.subtopic && (p.subTopic || p.title)) {
      updates.subtopic = p.subTopic || p.title;
      updates.subTopic = updates.subtopic;
    }

    if (Object.keys(updates).length > 0) {
      updates.updatedAt = new Date();
      await tp.updateOne({ _id: p._id }, { $set: updates });
      if (isJee) jeeRepaired++;
      else neetRepaired++;
    }
  }

  // 3. Re-index existing SUBTOPIC papers after repair
  const refreshedAll = await tp.find({ testId: /^(jee-mains|neet)-SUBTOPIC/i }).toArray();
  const buildIndex = (prefixRegex) => {
    const byFull = new Set();
    const bySubjSt = new Set();
    for (const p of refreshedAll) {
      if (!prefixRegex.test(p.testId)) continue;
      const sub = (p.subject || '').trim().toLowerCase();
      const ch = (p.chapter || '').trim().toLowerCase();
      const st = (p.subtopic || p.subTopic || p.title || '').trim().toLowerCase();
      byFull.add(`${sub}||${ch}||${st}`);
      bySubjSt.add(`${sub}||${st}`);
    }
    return { byFull, bySubjSt };
  };

  const jeeIdx = buildIndex(/^jee-mains-SUBTOPIC/i);
  const neetIdx = buildIndex(/^neet-SUBTOPIC/i);

  // 4. Load all active questionBank groups
  const qbDocs = await qb.find({
    isActive: { $ne: false },
    subject: { $in: ['Physics', 'Chemistry', 'Mathematics', 'Botany', 'Zoology'] },
    chapter: { $nin: ['', null] }
  }).project({ _id: 1, subject: 1, chapter: 1, subtopic: 1, subTopic: 1, difficulty: 1 }).toArray();

  const groupMap = new Map();
  for (const d of qbDocs) {
    const st = String(d.subtopic || d.subTopic || '').trim();
    if (!st) continue;
    const key = `${d.subject}||${d.chapter}||${st}`;
    if (!groupMap.has(key)) groupMap.set(key, { subject: d.subject, chapter: d.chapter, subtopic: st, docs: [] });
    groupMap.get(key).docs.push(d);
  }

  let jeeCreated = 0;
  let neetCreated = 0;
  const createdIds = [];

  for (const grp of groupMap.values()) {
    const { subject, chapter, subtopic, docs } = grp;
    const kFull = `${subject.toLowerCase()}||${chapter.toLowerCase()}||${subtopic.toLowerCase()}`;
    const kSubjSt = `${subject.toLowerCase()}||${subtopic.toLowerCase()}`;

    if (JEE_SUBJECTS.has(subject) && docs.length >= 25 && !jeeIdx.byFull.has(kFull) && !jeeIdx.bySubjSt.has(kSubjSt)) {
      let testId = `jee-mains-SUBTOPIC-${slugify(subject)}-${slugify(subtopic)}`;
      if (existingTestIds.has(testId)) {
        testId = `jee-mains-SUBTOPIC-${slugify(subject)}-${slugify(chapter)}-${slugify(subtopic)}`;
      }
      if (!existingTestIds.has(testId)) {
        existingTestIds.add(testId);
        const picked = selectBalancedQuestions(docs, 25);
        const now = new Date();
        await tp.insertOne({
          testId,
          title: subtopic,
          exam: 'JEE Main',
          type: 'SUBTOPIC',
          subject,
          chapter,
          subtopic,
          subTopic: subtopic,
          duration: 60,
          totalMarks: picked.length * 4,
          questions: picked,
          isActive: true,
          createdAt: now,
          updatedAt: now
        });
        jeeIdx.byFull.add(kFull);
        jeeIdx.bySubjSt.add(kSubjSt);
        jeeCreated++;
        createdIds.push(testId);
      }
    }

    if (NEET_SUBJECTS.has(subject) && docs.length >= 45 && !neetIdx.byFull.has(kFull) && !neetIdx.bySubjSt.has(kSubjSt)) {
      let testId = `neet-SUBTOPIC-${slugify(subject)}-${slugify(subtopic)}`;
      if (existingTestIds.has(testId)) {
        testId = `neet-SUBTOPIC-${slugify(subject)}-${slugify(chapter)}-${slugify(subtopic)}`;
      }
      if (!existingTestIds.has(testId)) {
        existingTestIds.add(testId);
        const picked = selectBalancedQuestions(docs, 45);
        const now = new Date();
        await tp.insertOne({
          testId,
          title: subtopic,
          exam: 'NEET',
          type: 'SUBTOPIC',
          subject,
          chapter,
          subtopic,
          subTopic: subtopic,
          duration: 60,
          totalMarks: picked.length * 4,
          questions: picked,
          isActive: true,
          createdAt: now,
          updatedAt: now
        });
        neetIdx.byFull.add(kFull);
        neetIdx.bySubjSt.add(kSubjSt);
        neetCreated++;
        createdIds.push(testId);
      }
    }
  }

  const finalJeeCount = await tp.countDocuments({ testId: /^jee-mains-SUBTOPIC/i });
  const finalNeetCount = await tp.countDocuments({ testId: /^neet-SUBTOPIC/i });

  const result = {
    backedUp,
    totalInBackup: await bak.countDocuments(),
    jeeRepaired,
    neetRepaired,
    jeeCreated,
    neetCreated,
    finalJeeCount,
    finalNeetCount
  };
  console.log(result);
  fs.writeFileSync(`${ARTIFACT_DIR}/subtopic_repair_execution_20261203.json`, JSON.stringify({ ...result, createdIds }, null, 2));

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
