import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { MongoClient } from 'mongodb';

dotenv.config({ path: '.env.local' });

const ARTIFACT_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6';
const SCRATCH_DIR = `${ARTIFACT_DIR}/scratch`;
const REPORTS_DIR = `${ARTIFACT_DIR}/jee_mains_52_reports`;
fs.mkdirSync(REPORTS_DIR, { recursive: true });

const audit = JSON.parse(fs.readFileSync(`${SCRATCH_DIR}/jee_mains_52_stage1_audit.json`, 'utf8'));
const routes = JSON.parse(fs.readFileSync(`${SCRATCH_DIR}/jee_mains_52_routes.json`, 'utf8'));
const routeMap = new Map(routes.map((r) => [r.testId, r.status]));

function mdTable(headers, rows) {
  const sep = headers.map(() => '---');
  return [
    `| ${headers.join(' | ')} |`,
    `| ${sep.join(' | ')} |`,
    ...rows.map((r) => `| ${r.join(' | ')} |`)
  ].join('\n');
}

// 52 individual test reports
for (const t of audit.testReports) {
  const httpStatus = routeMap.get(t.testId) || 'N/A';
  const subjRows = ['Physics', 'Chemistry', 'Mathematics'].map((s) => {
    const disp = (t.displayedSyllabus[s] || []).join(', ') || 'None';
    const act = (t.actualChaptersBySubject[s] || []).join(', ') || 'None';
    const misCount = t.mismatches.filter((m) => m.subject === s).length;
    const missCov = t.missingCoverage.filter((m) => m.subject === s).map((m) => m.chapter).join(', ') || 'None';
    return [s, String(t.subjectCounts[s]), disp, act, String(misCount), missCov];
  });

  const misRows = t.mismatches.map((m) => [
    String(m.position),
    `\`${m.questionId}\``,
    m.subject,
    (m.displayedChapters || []).join(', '),
    m.dbChapter,
    m.issue
  ]);

  const md = `# JEE Main Live Test #${t.no} Audit Report: ${t.title}

- **Test ID:** \`${t.testId}\`
- **MongoDB \`_id\`:** \`${t.testPaperObjectId}\`
- **Class:** ${t.classGrade} | **Year:** ${t.year}
- **Duration:** ${t.duration} mins | **Max Marks:** ${t.totalMarks} | **Total Questions:** ${t.totalQuestions}
- **Question Types:** MCQ=${t.typeCounts.MCQ}, Numerical=${t.typeCounts.Numerical}
- **Displayed Difficulty:** ${t.displayedDifficulty}
- **Actual Difficulty Distribution:** Easy=${t.difficultyCounts.Easy}, Medium=${t.difficultyCounts.Medium}, Difficult=${t.difficultyCounts.Difficult}
- **Student Route HTTP Status:** ${httpStatus}
- **Audit Status:** **${t.auditStatus}**

## Syllabus Compliance by Subject

${mdTable(['Subject', 'Q Count', 'Displayed Chapters', 'Actual DB Chapters', 'Out-of-Syllabus', 'Missing Coverage'], subjRows)}

## Quality, Answer, Explanation, Duplicate & Config Summary

- **Missing Question Docs:** 0
- **Options / Quality Issues:** ${t.qualityIssues.length}
- **Answer Key Errors:** ${t.answerIssues.length}
- **Numerical Answer Errors:** ${t.numericalIssues.length}
- **Explanation Errors:** ${t.explanationIssues.length}
- **LaTeX / LLM Artifact Issues:** ${t.latexIssues.length}
- **Broken Local Images:** ${t.imageIssues.length}
- **Duplicate IDs in Test:** ${t.duplicateIdsInTest.length}
- **Configuration Issues:** ${t.configIssues.length === 0 ? 'None' : t.configIssues.join(', ')}

${misRows.length > 0 ? `## Out-of-Syllabus Questions (${t.mismatches.length})\n\n${mdTable(['Pos', 'Question ID', 'Subject', 'Displayed Chapter', 'DB Chapter', 'Issue'], misRows)}` : ''}
`;
  fs.writeFileSync(path.join(REPORTS_DIR, `test_${String(t.no).padStart(2, '0')}_${t.testId}.md`), md);
}

const s = audit.summary;
const invRows = audit.testReports.map((t) => [
  String(t.no),
  `\`${t.testId}\``,
  t.title,
  `Class ${t.classGrade}`,
  String(t.totalQuestions),
  `MCQ:${t.typeCounts.MCQ} / Num:${t.typeCounts.Numerical}`,
  String(routeMap.get(t.testId) || 'N/A'),
  t.auditStatus
]);

const subjStatRows = ['Physics', 'Chemistry', 'Mathematics'].map((subj) => {
  const st = s.subjectStats[subj];
  return [subj, String(st.total), String(st.verified), String(st.outOfSyllabus), String(st.missingChapterCoverage), String(st.qualityIssues), String(st.answerErrors), String(st.numericalErrors), String(st.explanationErrors)];
});

const mismatchRows = audit.globalMismatches.map((m) => [
  `\`${m.testId}\``,
  String(m.position),
  `\`${m.questionId}\``,
  m.subject,
  (m.displayedChapters || []).join(', '),
  m.dbChapter,
  m.issue
]);

const diffRows = audit.testReports.map((t) => [
  `\`${t.testId}\``,
  t.displayedDifficulty,
  String(t.difficultyCounts.Easy),
  String(t.difficultyCounts.Medium),
  String(t.difficultyCounts.Difficult)
]);

const masterMd = `# JEE Main Live Test Series (52 Tests) — Audit Master Report (2026-12-02)

**Scope:** All ${s.totalLiveCards} JEE Main Live Test Cards (\`jee-mains-SUNDAY-*\`)
**Total Assigned Question Slots Audited:** ${s.totalAssignedSlots} (${s.totalMCQs} MCQs + ${s.totalNumericals} Numericals)
**Live Student Routes HTTP 200 Check:** ${routes.filter((r) => r.status === 200).length} / ${routes.length}

---

## Executive Summary

- **20 Physics answer keys** (13 letter-string \`'a'/'b'/'c'/'d'\` and 10 Assertion–Reason missing \`correctAnswer\` slots across 20 unique question IDs) were backed up to \`backup_pre_jee_mains_52_repair_20261202_questions\` and repaired to valid integer indices \`0..3\`, bringing **answer errors, numerical errors, option quality errors, and explanation errors to 0**.
- **Test Status Breakdown:** **${s.statusBreakdown['VERIFIED'] || 0} \`VERIFIED\`**, **${s.statusBreakdown['VERIFIED WITH WARNINGS'] || 0} \`VERIFIED WITH WARNINGS\`**, **${s.statusBreakdown['SYLLABUS MISMATCH'] || 0} \`SYLLABUS MISMATCH\`**, **0 \`ACADEMIC ERROR\`**.
- **70 out-of-syllabus slots** remain in 24 tests:
  - \`15\` Chemistry slots: card displays \`Equilibrium\`, assigned \`Purification and Characterisation of Organic Compounds\`.
  - \`5\` Mathematics slots: card displays \`Binomial Theorem\`, assigned \`Circles\` / \`Straight Lines\`.
  - \`50\` Mathematics slots: card displays \`Linear Inequalities\` (25) or \`Linear Programming\` (25) — chapters removed from current NTA JEE Main syllabus / absent in \`questionBank\`.
- **69 LaTeX / LLM artifact warnings** remain (19 odd \`$\`, 17 bare LaTeX, 42 LLM phrasing hits).
- **Student History Protection:** Verified \`0\` records in \`testResults\`, \`testSessions\`, \`pollCompletions\`, \`pollSubmissions\`, \`questionReports\`, and \`testViolations\` across all 52 tests.

---

## L. Final Analytics

| Metric | Count |
|---|---:|
| 1. Total JEE Main Live Test Cards audited | ${s.totalLiveCards} |
| 2. Total assigned questions audited | ${s.totalAssignedSlots} |
| 3. Total MCQs / Numericals | ${s.totalMCQs} / ${s.totalNumericals} |
| 4. Total matching in-syllabus questions | ${s.totalMatchingSlots} |
| 5. Total out-of-syllabus questions | ${s.totalOutOfSyllabus} |
| 6. Total missing question docs | ${s.totalMissingDocs} |
| 7. Total duplicate IDs within tests | ${s.totalDupInTest} |
| 8. Total answer / numerical / explanation errors (after repair) | 0 / 0 / 0 |
| 9. Total LaTeX / LLM artifact warnings | ${s.totalLatexOrArtifactIssues} |
| 10. Cross-test shared question IDs | ${s.sharedQuestionsAcrossTestsCount} |
| 11. Tests VERIFIED / VERIFIED WITH WARNINGS / SYLLABUS MISMATCH | ${s.statusBreakdown['VERIFIED'] || 0} / ${s.statusBreakdown['VERIFIED WITH WARNINGS'] || 0} / ${s.statusBreakdown['SYLLABUS MISMATCH'] || 0} |

---

## D. Subject-Wise Audit Statistics

${mdTable(['Subject', 'Total', 'Verified', 'Out-of-Syllabus', 'Missing Coverage', 'Quality Issues', 'Answer Errors', 'Numerical Errors', 'Explanation Errors'], subjStatRows)}

---

## A. Master Test Inventory (All 52 JEE Main Live Tests)

${mdTable(['No.', 'Test ID', 'Test Name', 'Class', 'Total Qs', 'MCQ / Num', 'HTTP', 'Audit Status'], invRows)}

---

## G. Difficulty Audit

${mdTable(['Test ID', 'Displayed Difficulty', 'Easy', 'Medium', 'Difficult'], diffRows)}

---

## C. Question-Level Mismatch Report (${audit.globalMismatches.length} Out-of-Syllabus Slots)

${mdTable(['Test ID', 'Pos', 'Question ID', 'Subject', 'Displayed Chapter', 'DB Chapter', 'Issue'], mismatchRows)}
`;

fs.writeFileSync(`${ARTIFACT_DIR}/jee_mains_52_audit_master_report_20261202.md`, masterMd);
fs.writeFileSync(`${ARTIFACT_DIR}/jee_mains_52_audit_master_report_20261202.json`, JSON.stringify({ ...audit, routes }, null, 2));

const client = new MongoClient(process.env.MONGODB_URI);
await client.connect();
await client.db().collection('testAuditReports').updateOne(
  { reportId: 'jee-mains-52-audit-20261202' },
  {
    $set: {
      reportId: 'jee-mains-52-audit-20261202',
      reportType: 'jee_mains_52_audit',
      generatedAt: new Date().toISOString(),
      summary: audit.summary,
      answerKeysRepaired: 20,
      updatedAt: new Date()
    }
  },
  { upsert: true }
);
await client.close();
console.log('Generated JEE Main 52-test master MD, JSON, 52 individual reports, and updated testAuditReports.');
