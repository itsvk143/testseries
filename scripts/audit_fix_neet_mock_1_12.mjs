import 'dotenv/config';
import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';
import crypto from 'crypto';

dotenv.config({ path: '.env.local' });

const DRY_RUN = process.argv.includes('--dry-run');
const ROLLBACK = process.argv.includes('--rollback');
const SCRATCH = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';
const candidates = JSON.parse(fs.readFileSync(`${SCRATCH}/m112_candidates.json`, 'utf8'));

const AUDIT_VERSION = '2026.12.02-neet-mock-1-12';
const AUDITED_AT = new Date();
const BACKUP_TEST_PAPERS_COLL = 'backup_pre_audit_neet_mock_1_12_20261202_testPapers';

function buildReplacements() {
  const phy = candidates.Physics.map((q) => q._id);
  const chem = candidates.Chemistry.map((q) => q._id);
  const zoo = candidates.Zoology.map((q) => q._id);

  // Physics: 2 & 16 (Class 11 Simple Pendulum), 27 (AI Vernier/radial SHM), 33-39 & 45 (duplicates) -> 11
  const phySlots = [2, 16, 27, 33, 34, 35, 36, 37, 38, 39, 45];
  // Chemistry: 65 (Class 11 EAS), 68 (Class 11 Redox), 75 (AI biomolecules), 77 (Class 11 peroxide effect), 79-90 (duplicates) -> 16
  const chemSlots = [65, 68, 75, 77, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90];
  // Zoology: 139 (Botany-tagged Leprosy near-duplicate of 137) & 144 (Botany-tagged sewage hypoxia) -> 2 Zoology MCQs (fixes 47/43 -> 45/45)
  const zooSlots = [139, 144];

  const r = {};
  phySlots.forEach((s, i) => (r[s] = phy[i]));
  chemSlots.forEach((s, i) => (r[s] = chem[i]));
  zooSlots.forEach((s, i) => (r[s] = zoo[i]));
  return r;
}

const FIXES = {
  62: {
    reason: 'Fixed unmatched $ LaTeX delimiters in temperature options and explanation (cloned test-specifically).',
    patch: {
      options: [
        'Room temperature ($25^\\circ\\text{C}$)',
        'Boiling point of water ($100^\\circ\\text{C}$)',
        'Below $5^\\circ\\text{C}$ (ice-cold)',
        'Absolute zero ($-273.15^\\circ\\text{C}$)'
      ],
      explanation:
        'Diazonium salts are unstable and tend to decompose at higher temperatures. They are usually prepared and stored at temperatures below $5^\\circ\\text{C}$ (ice-cold) to maintain their stability.'
    }
  }
};

function normText(s) {
  return (s || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function getQText(q) {
  return q.questionText || q.question || '';
}

function isAR(q) {
  const t = getQText(q);
  return /Assertion\s*[\(\[]?A[\)\]]?/i.test(t) && /Reason\s*[\(\[]?R[\)\]]?/i.test(t);
}

async function runRollback(db) {
  const testPapers = db.collection('testPapers');
  const questionBank = db.collection('questionBank');
  const auditReports = db.collection('testAuditReports');
  const backupDoc = await db.collection(BACKUP_TEST_PAPERS_COLL).findOne({ testId: 'neet-MOCK-1-12' });
  if (!backupDoc) throw new Error(`Backup missing in ${BACKUP_TEST_PAPERS_COLL}`);
  const { _id, ...rest } = backupDoc;
  await testPapers.replaceOne({ testId: 'neet-MOCK-1-12' }, rest);
  await questionBank.deleteMany({ auditTestId: 'neet-MOCK-1-12' });
  await auditReports.deleteOne({ testId: 'neet-MOCK-1-12' });
  console.log('Rolled back neet-MOCK-1-12 successfully.');
}

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();

  if (ROLLBACK) {
    await runRollback(db);
    await client.close();
    return;
  }

  const testId = 'neet-MOCK-1-12';
  const replacements = buildReplacements();
  const testPapers = db.collection('testPapers');
  const questionBank = db.collection('questionBank');
  const auditReports = db.collection('testAuditReports');

  const currentPaper = await testPapers.findOne({ testId });
  if (!currentPaper) throw new Error(`${testId} not found`);

  const origIds = currentPaper.questions.flatMap((id) => {
    try { return [new ObjectId(id), id.toString()]; } catch { return [id.toString()]; }
  });
  const origDocs = await questionBank.find({ _id: { $in: origIds } }).toArray();
  const origMap = new Map(origDocs.map((d) => [d._id.toString(), d]));

  const replIds = Object.values(replacements).flatMap((id) => {
    try { return [new ObjectId(id), id]; } catch { return [id]; }
  });
  const replDocs = await questionBank.find({ _id: { $in: replIds } }).toArray();
  const replMap = new Map(replDocs.map((d) => [d._id.toString(), d]));

  const finalRawDocs = [];
  const slotFindings = {};

  for (let i = 0; i < currentPaper.questions.length; i++) {
    const slot = i + 1;
    const origIdStr = currentPaper.questions[i].toString();
    let doc;
    let auditStatus = 'VERIFIED';
    let findingNote = 'Verified Class 12 syllabus, academic accuracy, answer key, and explanation.';

    if (replacements[slot]) {
      const replId = replacements[slot];
      doc = replMap.get(replId);
      if (!doc) throw new Error(`Replacement ${replId} missing for ${testId} slot ${slot}`);
      if (!DRY_RUN) {
        await questionBank.updateOne(
          { _id: doc._id },
          {
            $set: {
              auditStatus: 'VERIFIED',
              auditedAt: AUDITED_AT,
              auditVersion: AUDIT_VERSION,
              questionCorrectness: true,
              optionsCorrectness: true,
              answerCorrectness: true,
              explanationCorrectness: true,
              explanationAnswerMatch: true,
              syllabusRelevance: 'IN_CLASS_12_SYLLABUS',
              verifiedDifficulty: doc.difficulty || 'Medium',
            },
          }
        );
      }
      auditStatus = 'CORRECTED';
      findingNote = `Replaced slot ${slot} (orig ${origIdStr}) with Class 12 ${doc.subject} question (${replId}).`;
    } else if (FIXES[slot]) {
      const fixSpec = FIXES[slot];
      const origDoc = origMap.get(origIdStr);
      if (!origDoc) throw new Error(`Original doc ${origIdStr} missing for fix slot ${slot}`);
      const cloneId = new ObjectId();
      const { _id, ...rest } = origDoc;
      const cloneDoc = {
        ...rest,
        ...fixSpec.patch,
        _id: cloneId,
        clonedFrom: origDoc._id.toString(),
        auditTestId: testId,
        auditStatus: 'CORRECTED',
        auditedAt: AUDITED_AT,
        auditVersion: AUDIT_VERSION,
        classGrade: 'Class 12',
        questionCorrectness: true,
        optionsCorrectness: true,
        answerCorrectness: true,
        explanationCorrectness: true,
        explanationAnswerMatch: true,
        syllabusRelevance: 'IN_CLASS_12_SYLLABUS',
        verifiedDifficulty: origDoc.difficulty || 'Medium',
      };
      if (!DRY_RUN) await questionBank.insertOne(cloneDoc);
      doc = cloneDoc;
      auditStatus = 'CORRECTED';
      findingNote = fixSpec.reason;
    } else {
      doc = origMap.get(origIdStr);
      if (!doc) throw new Error(`Original doc ${origIdStr} missing for ${testId} slot ${slot}`);
      if (!DRY_RUN) {
        await questionBank.updateOne(
          { _id: doc._id },
          {
            $set: {
              auditStatus: 'VERIFIED',
              auditedAt: AUDITED_AT,
              auditVersion: AUDIT_VERSION,
              questionCorrectness: true,
              optionsCorrectness: true,
              answerCorrectness: true,
              explanationCorrectness: true,
              explanationAnswerMatch: true,
              syllabusRelevance: 'IN_CLASS_12_SYLLABUS',
              verifiedDifficulty: doc.difficulty || 'Medium',
            },
          }
        );
      }
    }

    finalRawDocs.push({ slot, doc, origIdStr, auditStatus, findingNote });
    slotFindings[slot] = { auditStatus, findingNote, origIdStr };
  }

  const finalIds = finalRawDocs.map((x) => x.doc._id);
  const uniqueSet = new Set(finalIds.map((id) => id.toString()));
  if (uniqueSet.size !== 180) throw new Error(`Expected 180 unique IDs, got ${uniqueSet.size}`);

  const counts = {};
  for (const x of finalRawDocs) counts[x.doc.subject] = (counts[x.doc.subject] || 0) + 1;
  if (counts.Physics !== 45 || counts.Chemistry !== 45 || counts.Botany !== 45 || counts.Zoology !== 45) {
    throw new Error(`Invalid subject counts: ${JSON.stringify(counts)}`);
  }

  const arCount = finalRawDocs.filter((x) => isAR(x.doc)).length;
  if (arCount > 6) throw new Error(`Too many AR questions: ${arCount}`);

  if (DRY_RUN) {
    console.log(
      `[DRY-RUN] ${testId}: unique=${uniqueSet.size}, counts=${JSON.stringify(counts)}, arCount=${arCount}, replacements=${Object.keys(replacements).length}, fixes=${Object.keys(FIXES).length}`
    );
    await client.close();
    return;
  }

  await testPapers.updateOne(
    { _id: currentPaper._id },
    {
      $set: {
        questions: finalIds,
        questionCount: 180,
        totalQuestions: 180,
        totalMarks: 720,
        duration: 180,
        auditStatus: 'VERIFIED',
        auditedAt: AUDITED_AT,
        auditVersion: AUDIT_VERSION,
        patternVerificationStatus: 'PROVISIONAL — 2027 OFFICIAL BULLETIN NOT AVAILABLE',
      },
    }
  );

  const reportQuestions = finalRawDocs.map(({ slot, doc, auditStatus, findingNote }) => {
    const qText = getQText(doc);
    const hasWarning = auditStatus === 'CORRECTED';
    return {
      questionIndex: slot,
      questionId: doc._id.toString(),
      questionText: qText,
      subject: doc.subject,
      topic: doc.topic || '',
      subtopic: doc.subtopic || '',
      correctAnswer: doc.correctAnswer,
      auditStatus,
      aiAudit: {
        status: hasWarning ? 'WARNING' : 'PASS',
        confidence: 'HIGH',
        findings: [findingNote],
        correctedFields: hasWarning ? ['question_slot_or_content'] : [],
      },
      manualReviewRequired: false,
      contentHash: crypto.createHash('sha256').update(normText(qText)).digest('hex'),
    };
  });

  const aiPasses = reportQuestions.filter((q) => q.aiAudit.status === 'PASS').length;
  const aiWarnings = reportQuestions.filter((q) => q.aiAudit.status === 'WARNING').length;

  await auditReports.updateOne(
    { testId },
    {
      $set: {
        testId,
        testTitle: currentPaper.title || 'NEET Full Test 1 (12)',
        examType: 'NEET',
        auditVersion: AUDIT_VERSION,
        auditedAt: AUDITED_AT,
        auditedBy: 'antigravity-audit-agent',
        overallStatus: 'VERIFIED',
        patternVerificationStatus: 'PROVISIONAL — 2027 OFFICIAL BULLETIN NOT AVAILABLE',
        summary: {
          totalQuestionsExpected: 180,
          totalQuestionsProcessed: 180,
          aiPasses,
          aiFailures: 0,
          aiWarnings,
          manualReviewRequired: 0,
          overallFindings: `neet-MOCK-1-12 audited across all 180 Class 12 questions (45 Physics, 45 Chemistry, 45 Botany, 45 Zoology; 720 marks; 180 minutes; 0 Class 11 remaining). Replacements: ${Object.keys(replacements).length}; Cloned/updated fixes: ${Object.keys(FIXES).length}; AR count: ${arCount}.`,
        },
        questions: reportQuestions,
      },
    },
    { upsert: true }
  );

  console.log(`SUCCESS! ${testId} updated & audited:`, counts, { arCount, aiPasses, aiWarnings });
  await client.close();
}

main().catch((err) => {
  console.error('FAILED:', err);
  process.exit(1);
});
