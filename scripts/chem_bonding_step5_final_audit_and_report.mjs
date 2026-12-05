import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';
import { validateQuestionWarnings } from '../src/lib/warningDetector.js';

dotenv.config({ path: '.env.local' });

const ARTIFACT_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6';
const SCRATCH_DIR = `${ARTIFACT_DIR}/scratch`;

const repairLog = JSON.parse(fs.readFileSync(`${SCRATCH_DIR}/chem_bonding_repair_log.json`, 'utf8'));
const dupDelLog = JSON.parse(fs.readFileSync(`${SCRATCH_DIR}/chem_bonding_dup_deletion_log.json`, 'utf8'));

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
    chapter: 'Chemical Bonding and Molecular Structure',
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

    const ws = validateQuestionWarnings(d, { testId: 'chem-bonding-final', position: 0 });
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

  // Verify 0 broken refs to deleted duplicate IDs
  const delVariants = dupDelLog.flatMap((x) => [new ObjectId(x.deletedId), x.deletedId]);
  const brokenRefs = await tpColl.countDocuments({
    $or: [{ questions: { $in: delVariants } }, { questionIds: { $in: delVariants } }]
  });

  // Also check live route HTTP 200 on /test-series/neet and /test-series/jee-mains
  let neetHttp = 0, jmHttp = 0;
  try { neetHttp = (await fetch('http://localhost:3000/test-series/neet')).status; } catch {}
  try { jmHttp = (await fetch('http://localhost:3000/test-series/jee-mains')).status; } catch {}

  const finalSummary = {
    totalFetchedInitially: 509,
    reclassifiedToPeriodicity: repairLog.movedToPeriodicity,
    normalizedFromPeriodicTableChapter: repairLog.normalizedToChemBonding,
    duplicatesPermanentlyDeleted: dupDelLog.filter((x) => x.status === 'PERMANENTLY_DELETED').length,
    finalActiveChemBondingCount: docs.length,
    badOpts,
    badAns,
    missingExp,
    remainingWarnings,
    remainingDups,
    brokenTestPaperRefs: brokenRefs,
    diffDist,
    examDist,
    subtopicDist
  };

  console.log('=== CHEMICAL BONDING FINAL AUDIT ===');
  console.log(JSON.stringify(finalSummary, null, 2));

  const dupRows = dupDelLog.map((d) => [
    `Group ${d.group}`,
    `\`${d.retainedId}\``,
    `\`${d.deletedId}\``,
    d.migratedPapers.join(', ') || 'None',
    d.status
  ]);

  const md = `# Chemical Bonding and Molecular Structure — Final Audit, Repair & Duplicate Deletion Report (2026-12-02)

**Subject:** Chemistry
**Chapter:** Chemical Bonding and Molecular Structure
**Final Active Question Count:** **${docs.length}**

---

## A. Overall Statistics

| Metric | Count |
|---|---:|
| Total questions fetched initially | 509 |
| Re-mapped to \`Classification of Elements and Periodicity in Properties\` | ${repairLog.movedToPeriodicity} |
| Normalized from \`Chemical Bonding and the Periodic Table\` | ${repairLog.normalizedToChemBonding} |
| Duplicate groups identified & permanently deleted | ${dupDelLog.length} (${finalSummary.duplicatesPermanentlyDeleted} deleted) |
| **Final Active Chemical Bonding Questions** | **${docs.length}** |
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

## E. Duplicate Deletion Log

${mdTable(['Duplicate Group', 'Retained Question ID', 'Deleted Question ID', 'Migrated TestPapers', 'Status'], dupRows)}

- **Backups:** \`backup_pre_chem_bonding_audit_20261202_questions\` (509 docs), \`backup_pre_chem_bonding_dup_delete_20261202_questions\` (2 docs), \`backup_pre_chem_bonding_dup_delete_20261202_testPapers\` (2 docs).

---

## F. Live Test Verification

- \`/test-series/neet\` HTTP Status: **${neetHttp}** | \`/test-series/jee-mains\` HTTP Status: **${jmHttp}**
- Interactive Chrome UI walkthrough: **NOT TESTED** (\`chrome_devtools\` MCP unavailable in this environment).
`;

  fs.writeFileSync(`${ARTIFACT_DIR}/chem_bonding_final_audit_report_20261202.md`, md);
  fs.writeFileSync(`${ARTIFACT_DIR}/chem_bonding_final_audit_report_20261202.json`, JSON.stringify({ finalSummary, remainingWarningDetails, dupDelLog }, null, 2));

  await db.collection('testAuditReports').updateOne(
    { reportId: 'chapter-audit-chemical-bonding-20261202' },
    {
      $set: {
        reportId: 'chapter-audit-chemical-bonding-20261202',
        reportType: 'chapter_audit',
        subject: 'Chemistry',
        chapter: 'Chemical Bonding and Molecular Structure',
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
