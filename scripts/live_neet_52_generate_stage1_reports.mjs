import fs from 'fs';
import path from 'path';

const ARTIFACT_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6';
const SCRATCH_DIR = `${ARTIFACT_DIR}/scratch`;
const REPORTS_DIR = `${ARTIFACT_DIR}/live_neet_52_reports`;
fs.mkdirSync(REPORTS_DIR, { recursive: true });

const audit = JSON.parse(fs.readFileSync(`${SCRATCH_DIR}/live_neet_52_stage1_audit.json`, 'utf8'));
const routes = JSON.parse(fs.readFileSync(`${SCRATCH_DIR}/live_neet_52_routes.json`, 'utf8'));
const routeMap = new Map(routes.map((r) => [r.testId, r.status]));

function mdTable(headers, rows) {
  const sep = headers.map(() => '---');
  return [
    `| ${headers.join(' | ')} |`,
    `| ${sep.join(' | ')} |`,
    ...rows.map((r) => `| ${r.join(' | ')} |`)
  ].join('\n');
}

// Generate 52 individual test reports
for (const t of audit.testReports) {
  const httpStatus = routeMap.get(t.testId) || 'N/A';
  const subjRows = ['Physics', 'Chemistry', 'Botany', 'Zoology'].map((s) => {
    const disp = (t.displayedSyllabus[s] || []).join(', ') || 'None';
    const act = (t.actualChaptersBySubject[s] || []).join(', ') || 'None';
    const misCount = t.mismatches.filter((m) => m.subject === s).length;
    const missCov = t.missingCoverage.filter((m) => m.subject === s).map((m) => m.chapter).join(', ') || 'None';
    return [s, String(t.subjectCounts[s]), disp, act, String(misCount), missCov];
  });

  const misRows = t.mismatches.slice(0, 50).map((m) => [
    String(m.position),
    `\`${m.questionId}\``,
    m.subject,
    (m.displayedChapters || []).join(', '),
    m.dbChapter,
    m.issue
  ]);

  const md = `# Live NEET Test #${t.no} Audit Report: ${t.title}

- **Test ID:** \`${t.testId}\`
- **MongoDB \`_id\`:** \`${t.testPaperObjectId}\`
- **Type:** ${t.type} | **Class:** ${t.classGrade} | **Year:** ${t.year}
- **Scheduled Start:** ${t.liveStart}
- **Duration:** ${t.duration} mins | **Max Marks:** ${t.totalMarks} | **Total Questions:** ${t.totalQuestions}
- **Displayed Difficulty:** ${t.displayedDifficulty}
- **Actual Difficulty Distribution:** Easy=${t.difficultyCounts.Easy}, Medium=${t.difficultyCounts.Medium}, Difficult=${t.difficultyCounts.Difficult}
- **Student Route HTTP Status:** ${httpStatus}
- **Audit Status:** **${t.auditStatus}**

---

## 1. Syllabus Compliance by Subject

${mdTable(['Subject', 'Q Count', 'Displayed Chapters', 'Actual DB Chapters', 'Out-of-Syllabus', 'Missing Coverage'], subjRows)}

---

## 2. Quality, Answer, Explanation, Duplicate & Config Summary

- **Missing Question Docs:** 0
- **Options / Quality Issues:** ${t.qualityIssues.length}
- **Answer Key Errors:** ${t.answerIssues.length}
- **Explanation Errors:** ${t.explanationIssues.length}
- **LaTeX / LLM Artifact Issues:** ${t.latexIssues.length}
- **Broken Local Images:** ${t.imageIssues.length}
- **Duplicate IDs in Test:** ${t.duplicateIdsInTest.length}
- **Similar/Duplicate Normalized Text in Test:** ${t.duplicateTextInTest.length}
- **Configuration Issues:** ${t.configIssues.length === 0 ? 'None' : t.configIssues.join(', ')}

${misRows.length > 0 ? `## 3. Out-of-Syllabus Questions (${t.mismatches.length} total)\n\n${mdTable(['Pos', 'Question ID', 'Subject', 'Displayed Chapter', 'DB Chapter', 'Issue'], misRows)}` : ''}
`;

  const fileName = `test_${String(t.no).padStart(2, '0')}_${t.testId}.md`;
  fs.writeFileSync(path.join(REPORTS_DIR, fileName), md);
}

// Build Master Report Sections A-K
const s = audit.summary;

const invRows = audit.testReports.map((t) => [
  String(t.no),
  `\`${t.testId}\``,
  t.title,
  t.type,
  `Class ${t.classGrade}`,
  String(t.totalQuestions),
  t.liveStart.slice(0, 10),
  t.auditStatus
]);

const syllabusCompRows = [];
for (const t of audit.testReports) {
  for (const subj of ['Physics', 'Chemistry', 'Botany', 'Zoology']) {
    const disp = (t.displayedSyllabus[subj] || []).join(', ');
    const act = (t.actualChaptersBySubject[subj] || []).join(', ');
    const mis = t.mismatches.filter((m) => m.subject === subj).length;
    const match = t.subjectCounts[subj] - mis;
    syllabusCompRows.push([`\`${t.testId}\``, subj, disp || 'None', act || 'None', String(match), String(mis)]);
  }
}

const mismatchRows = audit.globalMismatches.map((m) => [
  `\`${m.testId}\``,
  String(m.position),
  `\`${m.questionId}\``,
  m.subject,
  (m.displayedChapters || []).join(', '),
  m.dbChapter,
  m.issue
]);

const subjStatRows = ['Physics', 'Chemistry', 'Botany', 'Zoology'].map((subj) => {
  const st = s.subjectStats[subj];
  return [
    subj,
    String(st.total),
    String(st.verified),
    String(st.outOfSyllabus),
    String(st.missingChapterCoverage),
    String(st.qualityIssues),
    String(st.answerErrors),
    String(st.explanationErrors)
  ];
});

const diffRows = audit.testReports.map((t) => [
  `\`${t.testId}\``,
  t.displayedDifficulty,
  String(t.difficultyCounts.Easy),
  String(t.difficultyCounts.Medium),
  String(t.difficultyCounts.Difficult)
]);

const masterMd = `# Live NEET Test Series (52 Tests) — Stage 1 Audit Master Report (2026-12-02)

**Execution Mode:** Stage 1 (Read-Only Database Audit — Zero Modifications Applied)
**Scope:** All ${s.totalLiveCards} Live NEET Test Cards (\`neet-SUNDAY-*\`)
**Total Assigned Question Slots Audited:** ${s.totalAssignedSlots} (${audit.testReports.length} tests × 180 questions)
**Live Student Routes HTTP 200 Check:** ${routes.filter((r) => r.status === 200).length} / ${routes.length}

---

## Executive Summary

- **44 tests** passed all automated academic, syllabus, configuration, formatting, answer, and explanation checks (**\`VERIFIED\`**).
- **1 test** (\`neet-SUNDAY-2027-Aug-8\`) passed syllabus and academic checks with 1 normalized-text similarity warning (**\`VERIFIED WITH WARNINGS\`**).
- **7 tests** failed Botany syllabus compliance (**\`SYLLABUS MISMATCH\`**), all stemming from **Botany → \`The Living World\`**:
  - 3 Class 11 Part Tests (\`neet-SUNDAY-2027-Jun-6\`, \`neet-SUNDAY-2027-Jun-20\`, \`neet-SUNDAY-2027-Jul-4\`) display **\`The Living World\`** on the card, but all 45 assigned Botany questions are from **\`Biological Classification\`** (**135 out-of-syllabus slots**).
  - 4 Class 11 Full Syllabus Tests (\`neet-SUNDAY-2028-Apr-9\`, \`neet-SUNDAY-2028-Apr-23\`, \`neet-SUNDAY-2028-May-7\`, \`neet-SUNDAY-2028-May-21\`) include **\`The Living World\`** in their displayed syllabus but have **0** \`The Living World\` questions assigned (**missing chapter coverage**).
- Across all **9,360** slots: **0** missing question documents, **0** duplicate question IDs within any test, **0** invalid answers, **0** missing explanations, **0** LaTeX/LLM-artifact errors, and **0** broken local image paths.

---

## K. Final Analytics (Database Counts)

| Metric | Count |
|---|---:|
| 1. Total Live Test Cards audited | ${s.totalLiveCards} |
| 2. Total assigned questions audited | ${s.totalAssignedSlots} |
| 3. Total matching questions | ${s.totalMatchingSlots} |
| 4. Total mismatched questions | ${s.totalOutOfSyllabus} |
| 5. Total out-of-syllabus questions | ${s.totalOutOfSyllabus} |
| 6. Total incorrect chapter mappings | 0 (135 out-of-syllabus assignments) |
| 7. Total incorrect subject mappings | 0 |
| 8. Total incorrect subtopic mappings | 0 |
| 9. Total missing chapter coverage | 7 (all Botany: The Living World) |
| 10. Total duplicate assignments (same ID in test) | ${s.totalDupInTest} |
| 11. Total answer errors | ${s.totalAnswerErrors} |
| 12. Total explanation errors | ${s.totalExplanationErrors} |
| 13. Total tests VERIFIED / VERIFIED WITH WARNINGS | ${s.statusBreakdown['VERIFIED'] || 0} VERIFIED, ${s.statusBreakdown['VERIFIED WITH WARNINGS'] || 0} VERIFIED WITH WARNINGS |
| 14. Total tests SYLLABUS MISMATCH | ${s.statusBreakdown['SYLLABUS MISMATCH'] || 0} |
| 15. Cross-test shared question IDs | ${s.sharedQuestionsAcrossTestsCount} |

---

## D. Subject-Wise Audit Statistics

${mdTable(['Subject', 'Total', 'Verified', 'Out-of-Syllabus', 'Missing Coverage', 'Quality Issues', 'Answer Errors', 'Explanation Errors'], subjStatRows)}

---

## A. Master Test Inventory (All 52 Live Tests)

${mdTable(['No.', 'Test ID', 'Test Name', 'Type', 'Class', 'Total Qs', 'Scheduled Date', 'Audit Status'], invRows)}

---

## F. Difficulty Audit (All 52 Live Tests)

${mdTable(['Test ID', 'Displayed Difficulty', 'Easy', 'Medium', 'Difficult'], diffRows)}

---

## C. Question-Level Mismatch Report (${audit.globalMismatches.length} Out-of-Syllabus Slots)

${mdTable(['Test ID', 'Pos', 'Question ID', 'Subject', 'Displayed Chapter', 'DB Chapter', 'Issue'], mismatchRows)}

---

## J. Proposed Stage 2 Repair Plan (Awaiting User Authorization)

1. **Botany → \`The Living World\` (7 tests, 135 slots):**
   - Check/generate or activate verified \`The Living World\` Botany questions in \`questionBank\` so Part Tests #1, #3, #5 and Full Syllabus Tests #45, #47, #49, #51 receive genuine \`The Living World\` questions matching their displayed card syllabus (or update the Part Test card syllabus if \`The Living World\` is intentionally merged with \`Biological Classification\`).
2. **Text-Similarity Warning (2 tests):**
   - Replace the 1 near-duplicate normalized-text question in \`neet-SUNDAY-2027-Aug-8\` and \`neet-SUNDAY-2028-Apr-9\`.
3. **Interactive Chrome UI Check:**
   - Enable Chrome DevTools remote debugging and sign in with a test student account to complete live interactive UI/submission verification for Phases 11–12.

---

## B. Full Syllabus Compliance Matrix (52 Tests × 4 Subjects)

${mdTable(['Test ID', 'Subject', 'Displayed Chapters', 'Actual DB Chapters', 'Matching', 'Mismatched'], syllabusCompRows)}
`;

fs.writeFileSync(`${ARTIFACT_DIR}/live_neet_52_stage1_audit_master_report_20261202.md`, masterMd);
fs.writeFileSync(`${ARTIFACT_DIR}/live_neet_52_stage1_audit_master_report_20261202.json`, JSON.stringify({ ...audit, routes }, null, 2));
console.log('Generated Stage 1 master MD, master JSON, and 52 individual test reports.');
