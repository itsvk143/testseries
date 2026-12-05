import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';
import { validateQuestionWarnings } from '../src/lib/warningDetector.js';

dotenv.config({ path: '.env.local' });

const ARTIFACT_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6';
const SCRATCH_DIR = `${ARTIFACT_DIR}/scratch`;

const repairLog = JSON.parse(fs.readFileSync(`${SCRATCH_DIR}/basic_concepts_repair_log.json`, 'utf8'));
const repAndDel = JSON.parse(fs.readFileSync(`${SCRATCH_DIR}/basic_concepts_replacement_and_deletion.json`, 'utf8'));

function normText(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/^(?:given below are two statements:.*?reason \(r\)\.|in the light of the above statements,.*?below:|directions:.*?follows:)\s*/is, '')
    .replace(/\\text\{([^}]*)\}/g, '$1')
    .replace(/\\mathrm\{([^}]*)\}/g, '$1')
    .replace(/\\ce\{([^}]*)\}/g, '$1')
    .replace(/[^a-z0-9]/g, '');
}

function mdTable(headers, rows) {
  const sep = headers.map(() => '---');
  return [
    `| ${headers.join(' | ')} |`,
    `| ${sep.join(' | ')} |`,
    ...rows.map((r) => `| ${r.join(' | ')} |`)
  ].join('\n');
}

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const qb = db.collection('questionBank');
  const tpColl = db.collection('testPapers');

  const docs = await qb.find({
    subject: 'Chemistry',
    chapter: 'Some Basic Concepts in Chemistry',
    isActive: true
  }).toArray();

  let badOpts = 0, badAns = 0, missingExp = 0, remainingWarnings = 0, remainingDups = 0;
  const seen = new Set();
  const diffDist = { Easy: 0, Moderate: 0, Difficult: 0 };
  const examDist = { NEET: 0, JEE_MAIN: 0, JEE_ADVANCED: 0, BITSAT: 0 };
  const subtopicDist = {};
  const remainingWarningDetails = [];

  for (const d of docs) {
    const opts = Array.isArray(d.options) ? d.options.map((o) => String(typeof o === 'string' ? o : o?.text ?? '').trim()) : [];
    const ans = d.correctAnswer ?? d.correctOptionIndex;
    const exp = String(d.explanation || '').trim();

    if (opts.length !== 4 || opts.some((o) => !o) || new Set(opts).size < 4) badOpts++;
    if (!Number.isInteger(ans) || ans < 0 || ans > 3) badAns++;
    if (exp.length < 10) missingExp++;

    const ws = validateQuestionWarnings(d, { testId: 'basic-concepts-final', position: 0 });
    if (ws.length > 0) {
      remainingWarnings++;
      remainingWarningDetails.push({ _id: String(d._id), warnings: ws });
    }

    const nt = normText(d.questionText || d.question || '');
    if (nt.length > 15) {
      if (seen.has(nt)) remainingDups++;
      else seen.add(nt);
    }

    diffDist[d.difficulty] = (diffDist[d.difficulty] || 0) + 1;
    subtopicDist[d.subtopic] = (subtopicDist[d.subtopic] || 0) + 1;
    for (const tag of (d.examTags || [])) {
      if (examDist[tag] !== undefined) examDist[tag]++;
    }
  }

  // Verify 0 broken refs to deleted duplicate IDs and verify 3 replaced test slots
  const delVariants = repAndDel.deletionLog.flatMap((x) => [new ObjectId(x.delId), x.delId]);
  const brokenRefs = await tpColl.countDocuments({
    $or: [{ questions: { $in: delVariants } }, { questionIds: { $in: delVariants } }]
  });

  const testVerify = [];
  for (const r of repAndDel.replacementMapping) {
    const tp = await tpColl.findOne({ testId: r.testId });
    const actualId = String(tp?.questions?.[r.position - 1]);
    const uniqueInTest = new Set((tp?.questions || []).map(String)).size === (tp?.questions || []).length;
    testVerify.push({ testId: r.testId, position: r.position, expectedNewId: r.newReplacementId, actualId, uniqueInTest, count: tp?.questions?.length });
  }

  // Check HTTP 200 on the 3 affected test routes
  const routeChecks = [];
  for (const r of repAndDel.replacementMapping) {
    const slug = r.testId.startsWith('neet') ? 'neet' : 'jee-mains';
    try {
      const res = await fetch(`http://localhost:3000/test-series/${slug}/${encodeURIComponent(r.testId)}`);
      routeChecks.push({ testId: r.testId, status: res.status });
    } catch {
      routeChecks.push({ testId: r.testId, status: 0 });
    }
  }

  const finalSummary = {
    totalFetchedInitially: 519,
    newReplacementsInserted: repAndDel.replacementMapping.length,
    duplicatesPermanentlyDeleted: repAndDel.deletionLog.filter((x) => x.status === 'PERMANENTLY_DELETED').length,
    finalActiveCount: docs.length,
    badOpts,
    badAns,
    missingExp,
    remainingWarnings,
    remainingDups,
    brokenTestPaperRefs: brokenRefs,
    diffDist,
    examDist,
    subtopicDist,
    testVerify,
    routeChecks
  };

  console.log('=== SOME BASIC CONCEPTS FINAL AUDIT ===');
  console.log(JSON.stringify(finalSummary, null, 2));

  const dupRows = repAndDel.deletionLog.map((d) => [
    `\`${d.retainedId}\``,
    `\`${d.delId}\``,
    'Confirmed exact/normalized duplicate (test mappings replaced with new questions first)',
    d.status
  ]);

  const repRows = repAndDel.replacementMapping.map((r) => [
    `\`${r.originalDuplicateId}\``,
    `\`${r.testId}\``,
    r.testName,
    `\`${r.newReplacementId}\``,
    String(r.position),
    r.difficulty,
    r.mappingStatus
  ]);

  const md = `# Some Basic Concepts in Chemistry — Final Audit, Replacement & Duplicate Deletion Report (2026-12-02)

**Subject:** Chemistry
**Chapter:** Some Basic Concepts in Chemistry
**Final Active Question Count:** **${docs.length}** (519 initial + 3 new replacements − 2 permanently deleted duplicates)

---

## A. Overall Statistics

| Metric | Count |
|---|---:|
| Total questions fetched initially | 519 |
| Brand-new replacement questions generated & inserted | ${repAndDel.replacementMapping.length} |
| Duplicate groups identified & permanently deleted | 2 (${finalSummary.duplicatesPermanentlyDeleted} deleted) |
| **Final Active Question Count** | **${docs.length}** |
| Difficulty classifications normalized | ${repairLog.difficultyNormalized} |
| LaTeX / delimiter repairs applied | ${repairLog.latexFixed} |
| Post-repair invalid options / answers / missing explanations | ${badOpts} / ${badAns} / ${missingExp} |
| Post-repair remaining \`validateQuestionWarnings\` flags | ${remainingWarnings} |
| Post-repair remaining duplicates | ${remainingDups} |
| Broken \`testPapers\` references | ${brokenRefs} |

---

## B. Examination Distribution

| Examination | Relevant Questions |
|---|---:|
| NEET | ${examDist.NEET} |
| JEE Main | ${examDist.JEE_MAIN} |
| JEE Advanced | ${examDist.JEE_ADVANCED} |
| BITSAT | ${examDist.BITSAT} |

---

## C. Difficulty Distribution

| Difficulty | Final Count |
|---|---:|
| Easy | ${diffDist.Easy} |
| Moderate | ${diffDist.Moderate} |
| Difficult | ${diffDist.Difficult} |

---

## D. Subtopic Distribution

${mdTable(['Subtopic', 'Active Count'], Object.entries(subtopicDist).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, String(v)]))}

---

## E. Test Replacement Mapping Report (Section 9)

${mdTable(['Original Duplicate ID', 'Test ID', 'Test Name', 'New Replacement ID', 'Position', 'Difficulty', 'Mapping Status'], repRows)}

---

## F. Duplicate Detection & Permanent Deletion Log

${mdTable(['Retained ID', 'Deleted ID', 'Reason', 'Status'], dupRows)}

- **Backups:** \`backup_pre_basic_concepts_audit_20261202_questions\` (519 docs), \`backup_pre_basic_concepts_dup_delete_20261202_questions\` (2 docs), \`backup_pre_basic_concepts_dup_delete_20261202_testPapers\` (3 docs).

---

## G. Live Test Verification

- Affected test routes HTTP Status: ${routeChecks.map((r) => `\`${r.testId}\` -> **${r.status}**`).join(', ')}
- Interactive Chrome UI walkthrough: **NOT TESTED** (\`chrome_devtools\` MCP unavailable in this environment).
`;

  fs.writeFileSync(`${ARTIFACT_DIR}/basic_concepts_final_audit_report_20261202.md`, md);
  fs.writeFileSync(`${ARTIFACT_DIR}/basic_concepts_final_audit_report_20261202.json`, JSON.stringify({ finalSummary, remainingWarningDetails, repAndDel }, null, 2));

  await db.collection('testAuditReports').updateOne(
    { reportId: 'chapter-audit-basic-concepts-20261202' },
    {
      $set: {
        reportId: 'chapter-audit-basic-concepts-20261202',
        reportType: 'chapter_audit',
        subject: 'Chemistry',
        chapter: 'Some Basic Concepts in Chemistry',
        generatedAt: new Date().toISOString(),
        finalSummary,
        updatedAt: new Date()
      }
    },
    { upsert: true }
  );

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
