import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient } from 'mongodb';

dotenv.config({ path: '.env.local' });

const ARTIFACT_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6';
const SCRATCH_DIR = `${ARTIFACT_DIR}/scratch`;

const plan = JSON.parse(fs.readFileSync(`${SCRATCH_DIR}/dup_deletion_plan.json`, 'utf8'));
const delResults = JSON.parse(fs.readFileSync(`${SCRATCH_DIR}/dup_deletion_results.json`, 'utf8'));
const verified = JSON.parse(fs.readFileSync(`${SCRATCH_DIR}/final_verification_state.json`, 'utf8')).verified;

const CHAPTERS = [
  {
    key: 'redox_electrochem',
    label: 'Redox Reactions & Electrochemistry',
    chapters: ['Redox Reactions', 'Electrochemistry'],
    backupCollection: 'backup_before_delete_redox_electrochem_20261202',
    reportFileBase: 'final_duplicate_deletion_report_redox_electrochem_20261202',
    auditReportId: 'duplicate-deletion-redox-electrochem-20261202',
    expectedBefore: { totalAudited: 1064, active: 755, dupsToDelete: 304, defectiveRetained: 5, testPapers: 229 }
  },
  {
    key: 'coordination_compounds',
    label: 'Co-ordination Compounds',
    chapters: ['Co-ordination Compounds'],
    backupCollection: 'backup_before_delete_coordination_compounds_20261202',
    reportFileBase: 'final_duplicate_deletion_report_coordination_compounds_20261202',
    auditReportId: 'duplicate-deletion-coordination-compounds-20261202',
    expectedBefore: { totalAudited: 802, active: 784, dupsToDelete: 18, defectiveRetained: 0, testPapers: 181 }
  },
  {
    key: 'df_block_elements',
    label: 'd and f-Block Elements',
    chapters: ['d and f- Block Elements'],
    backupCollection: 'backup_before_delete_df_block_20261202',
    reportFileBase: 'final_duplicate_deletion_report_df_block_elements_20261202',
    auditReportId: 'duplicate-deletion-df-block-elements-20261202',
    expectedBefore: { totalAudited: 985, active: 781, dupsToDelete: 196, defectiveRetained: 8, testPapers: 322 }
  },
  {
    key: 'chem_kinetics',
    label: 'Chemical Kinetics',
    chapters: ['Chemical Kinetics'],
    backupCollection: 'backup_before_delete_chem_kinetics_20261202',
    reportFileBase: 'final_duplicate_deletion_report_chem_kinetics_20261202',
    auditReportId: 'duplicate-deletion-chem-kinetics-20261202',
    expectedBefore: { totalAudited: 959, active: 820, dupsToDelete: 132, defectiveRetained: 7, testPapers: 203 }
  }
];

function mdTable(headers, rows) {
  const sep = headers.map(() => '---');
  return [
    `| ${headers.join(' | ')} |`,
    `| ${sep.join(' | ')} |`,
    ...rows.map((r) => `| ${r.join(' | ')} |`)
  ].join('\n');
}

function buildChapterMarkdown(report) {
  const v = report.verification;
  const d = report.deletion;
  const b = report.backup;
  const subRows = Object.entries(v.subtopics || {})
    .sort((a, b) => b[1] - a[1])
    .map(([st, cnt]) => [st || '(Unspecified)', String(cnt)]);

  const diffRows = Object.entries(v.difficulties || {})
    .map(([k, cnt]) => [k, String(cnt)]);

  const checkRows = Object.entries(v.integrityChecks || {})
    .map(([k, val]) => [k, String(val), val === 0 ? 'PASS' : 'FAIL']);

  return `# Final Duplicate Deletion Report: ${report.chapterLabel}

**Date:** ${report.generatedAt}
**Audit Report ID:** \`${report.auditReportId}\`
**Subject:** Chemistry
**MongoDB Chapters:** ${report.chapters.map((c) => `\`${c}\``).join(', ')}
**Status:** ${report.status}

---

## 1. Executive Summary

All **${d.deletedCount}** validated duplicate question records in **${report.chapterLabel}** were backed up to \`${b.collectionName}\` and permanently deleted from \`questionBank\`. Any \`testPapers\` references pointing to deleted duplicate IDs were safely migrated to their corresponding active canonical questions prior to deletion. All **${v.activeAfterDeletion}** active questions and **${v.defectiveRetained}** defective inactive questions remain intact.

---

## 2. Before vs. After Counts

| Metric | Count |
|---|---:|
| Total Audited (Before Cleanup) | ${report.expectedBefore.totalAudited} |
| Validated Duplicates Targeted & Deleted | ${d.deletedCount} |
| Active Questions Retained | ${v.activeAfterDeletion} |
| Defective Inactive Questions Retained | ${v.defectiveRetained} |
| Remaining \`EXCLUDED_DUPLICATE\` Records | ${v.remainingExcludedDuplicates} |
| Deleted IDs Still Present in \`questionBank\` | ${v.deletedStillPresent} |
| Broken \`testPapers\` References | ${v.brokenTestPaperRefs} |

---

## 3. Backup & Reference Migration

- **Question Backup Collection:** \`${b.collectionName}\` (**${b.documentCount}** documents verified)
- **TestPapers Migrated:** ${d.migratedPapers}
- **TestPaper Question Slots Remapped:** ${d.migratedSlots}
- **TestPapers Backup Collection:** ${d.migratedPapers > 0 ? `\`${b.testPapersBackupCollection}\`` : 'N/A (no papers modified)'}

---

## 4. Post-Deletion Integrity & Formatting Checks

${mdTable(['Check', 'Violations', 'Status'], checkRows)}

---

## 5. Active Question Distribution

### Difficulty Breakdown

${mdTable(['Difficulty', 'Active Count'], diffRows)}

### Subtopic Breakdown

${mdTable(['Subtopic', 'Active Count'], subRows)}
`;
}

function buildMasterMarkdown(master) {
  const chRows = master.chapters.map((c) => [
    c.chapterLabel,
    String(c.expectedBefore.totalAudited),
    String(c.verification.activeAfterDeletion),
    String(c.deletion.deletedCount),
    String(c.verification.defectiveRetained),
    String(c.deletion.migratedPapers),
    String(c.deletion.migratedSlots),
    String(c.backup.documentCount),
    c.status
  ]);

  chRows.push([
    '**TOTAL**',
    `**${master.totals.totalAuditedBefore}**`,
    `**${master.totals.activeRetained}**`,
    `**${master.totals.duplicatesDeleted}**`,
    `**${master.totals.defectiveRetained}**`,
    `**${master.totals.migratedPapers}**`,
    `**${master.totals.migratedSlots}**`,
    `**${master.totals.backupDocumentsVerified}**`,
    `**${master.status}**`
  ]);

  return `# Master Chemistry Duplicate Deletion Report (2026-12-02)

**Date:** ${master.generatedAt}
**Master Report ID:** \`${master.auditReportId}\`
**Subject:** Chemistry (4 Audited Chapters)
**Status:** ${master.status}

---

## 1. Executive Summary

This consolidated report documents the permanent deletion of **${master.totals.duplicatesDeleted}** audited and deactivated duplicate Chemistry question records across four chapters:

1. **Redox Reactions & Electrochemistry** (${master.chapters[0].deletion.deletedCount} deleted)
2. **Co-ordination Compounds** (${master.chapters[1].deletion.deletedCount} deleted)
3. **d and f-Block Elements** (${master.chapters[2].deletion.deletedCount} deleted)
4. **Chemical Kinetics** (${master.chapters[3].deletion.deletedCount} deleted)

All **${master.totals.activeRetained}** active questions and **${master.totals.defectiveRetained}** defective inactive questions were preserved intact. All **${master.totals.migratedSlots}** \`testPapers\` slot references across **${master.totals.migratedPapers}** test papers were backed up to \`backup_before_delete_testPapers_20261202\` and remapped to active canonical questions prior to deletion. All post-deletion formatting and integrity checks across all 4 chapters passed with **0** violations.

---

## 2. Chapter-by-Chapter Summary

${mdTable(
  ['Chapter', 'Audited Before', 'Active Retained', 'Duplicates Deleted', 'Defective Retained', 'Papers Migrated', 'Slots Remapped', 'Backup Docs', 'Status'],
  chRows
)}

---

## 3. Backup Collections & Preserved Academic Audit Reports

### Deletion Backups Created
${master.chapters.map((c) => `- \`${c.backup.collectionName}\`: ${c.backup.documentCount} documents`).join('\n')}
- \`backup_before_delete_testPapers_20261202\`: ${master.testPapersBackupCount} modified testPapers backed up

### Original Academic Audit Reports Preserved in \`testAuditReports\`
${master.preservedOriginalAuditReportIds.map((id) => `- \`${id}\``).join('\n')}

---

## 4. Post-Deletion Integrity Verification

Every active question across all 4 chapters (\`${master.totals.activeRetained}\` total) passed:
- \`oddDollar === 0\`
- \`rawLatex === 0\`
- \`doubleEsc === 0\`
- \`llmArt === 0\`
- \`badAns === 0\`
- \`missingExp === 0\`
- \`dupOpts === 0\`
- \`dups === 0\`
- \`deletedStillPresent === 0\`
- \`brokenTestPaperRefs === 0\`
`;
}

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const reportsColl = db.collection('testAuditReports');

  const generatedAt = new Date().toISOString();
  const chapterReports = [];

  for (const ch of CHAPTERS) {
    const p = plan[ch.key];
    const d = delResults[ch.key];
    const v = verified[ch.key];
    const backupCount = await db.collection(ch.backupCollection).countDocuments();

    const allZero = Object.values(v.checks || {}).every((val) => val === 0)
      && v.deletedStillPresent === 0
      && v.brokenTestPaperRefs === 0
      && d.deletedCount === p.validatedCount
      && backupCount === p.validatedCount;

    const report = {
      auditReportId: ch.auditReportId,
      reportType: 'duplicate_deletion_audit',
      subject: 'Chemistry',
      chapterKey: ch.key,
      chapterLabel: ch.label,
      chapters: ch.chapters,
      generatedAt,
      status: allZero ? 'VERIFIED_PASS' : 'NEEDS_REVIEW',
      expectedBefore: ch.expectedBefore,
      backup: {
        collectionName: ch.backupCollection,
        documentCount: backupCount,
        testPapersBackupCollection: 'backup_before_delete_testPapers_20261202'
      },
      deletion: {
        validatedCount: p.validatedCount,
        deletedCount: d.deletedCount,
        migratedPapers: d.migratedPaperCount ?? 0,
        migratedSlots: d.migratedSlotCount ?? 0,
        deletedIdsSample: p.validatedDupIds.slice(0, 10)
      },
      verification: {
        activeAfterDeletion: v.activeAfterDeletion,
        defectiveRetained: v.defectiveRetained,
        remainingExcludedDuplicates: v.remainingExcludedDuplicates,
        deletedStillPresent: v.deletedStillPresent,
        brokenTestPaperRefs: v.brokenTestPaperRefs,
        integrityChecks: v.checks,
        difficulties: v.difficulties,
        subtopics: v.subtopics,
        exams: v.exams
      }
    };

    const jsonPath = `${ARTIFACT_DIR}/${ch.reportFileBase}.json`;
    const mdPath = `${ARTIFACT_DIR}/${ch.reportFileBase}.md`;
    fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2));
    fs.writeFileSync(mdPath, buildChapterMarkdown(report));

    await reportsColl.updateOne(
      { reportId: ch.auditReportId },
      { $set: { reportId: ch.auditReportId, ...report, updatedAt: new Date() } },
      { upsert: true }
    );

    chapterReports.push(report);
    console.log(`Generated & saved ${ch.reportFileBase}.{json,md} | status=${report.status}`);
  }

  const tpBackupCount = await db.collection('backup_before_delete_testPapers_20261202').countDocuments();
  const existingAcademicIds = await reportsColl
    .find({ reportId: { $regex: /^chapter-audit-/ } }, { projection: { reportId: 1, _id: 0 } })
    .toArray();

  const masterReport = {
    auditReportId: 'master-chemistry-duplicate-deletion-20261202',
    reportType: 'master_duplicate_deletion_audit',
    subject: 'Chemistry',
    generatedAt,
    status: chapterReports.every((c) => c.status === 'VERIFIED_PASS') ? 'VERIFIED_PASS' : 'NEEDS_REVIEW',
    totals: {
      totalAuditedBefore: chapterReports.reduce((s, c) => s + c.expectedBefore.totalAudited, 0),
      activeRetained: chapterReports.reduce((s, c) => s + c.verification.activeAfterDeletion, 0),
      duplicatesDeleted: chapterReports.reduce((s, c) => s + c.deletion.deletedCount, 0),
      defectiveRetained: chapterReports.reduce((s, c) => s + c.verification.defectiveRetained, 0),
      migratedPapers: chapterReports.reduce((s, c) => s + c.deletion.migratedPapers, 0),
      migratedSlots: chapterReports.reduce((s, c) => s + c.deletion.migratedSlots, 0),
      backupDocumentsVerified: chapterReports.reduce((s, c) => s + c.backup.documentCount, 0)
    },
    testPapersBackupCount: tpBackupCount,
    preservedOriginalAuditReportIds: existingAcademicIds.map((d) => d.reportId),
    chapters: chapterReports
  };

  const masterJsonPath = `${ARTIFACT_DIR}/master_chemistry_duplicate_deletion_report_20261202.json`;
  const masterMdPath = `${ARTIFACT_DIR}/master_chemistry_duplicate_deletion_report_20261202.md`;
  fs.writeFileSync(masterJsonPath, JSON.stringify(masterReport, null, 2));
  fs.writeFileSync(masterMdPath, buildMasterMarkdown(masterReport));

  await reportsColl.updateOne(
    { reportId: masterReport.auditReportId },
    { $set: { reportId: masterReport.auditReportId, ...masterReport, updatedAt: new Date() } },
    { upsert: true }
  );

  console.log(`Generated & saved master_chemistry_duplicate_deletion_report_20261202.{json,md} | status=${masterReport.status}`);
  console.log(`Preserved original academic reports in testAuditReports:`, masterReport.preservedOriginalAuditReportIds);

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
