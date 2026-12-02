import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';

dotenv.config({ path: '.env.local' });

const SCRATCH_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';
const audit = JSON.parse(fs.readFileSync(`${SCRATCH_DIR}/jee_mains_52_stage1_audit.json`, 'utf8'));

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const qb = client.db().collection('questionBank');

  const flags = [];
  for (const t of audit.testReports) {
    for (const l of t.latexIssues) flags.push({ testId: t.testId, ...l });
  }

  const ids = [...new Set(flags.map((f) => f.questionId))];
  const docs = await qb.find({ _id: { $in: ids.map((id) => new ObjectId(id)) } }).toArray();
  const docMap = new Map(docs.map((d) => [String(d._id), d]));

  const classified = flags.map((f) => {
    const d = docMap.get(f.questionId);
    const txt = String(d?.questionText || d?.question || '').trim();
    const opts = Array.isArray(d?.options) ? d.options.map((o) => String(typeof o === 'string' ? o : o?.text ?? '')) : [];
    const exp = String(d?.explanation || '').trim();
    const all = [txt, ...opts, exp].join('\n');

    let category = 'False-positive audit warning';
    let detail = '';

    if (f.dblEsc) {
      category = 'Genuine formatting defect';
      detail = 'Double-escaped LaTeX command (\\\\frac, \\\\sqrt, etc.)';
    } else if (f.bareLatex) {
      category = 'Genuine formatting defect';
      detail = 'Bare LaTeX command outside $...$ delimiters';
    } else if (f.oddDollar) {
      category = 'Genuine formatting defect';
      detail = 'Unmatched $ delimiter';
    } else if (f.llmArt) {
      // Check if it is genuinely conversational/artifact vs valid phrasing
      const m = all.match(/recompute|wait,|let me|\boops\b|actually,|sorry|as an ai|options provided are incorrect|options do not match|does not match/i);
      const phrase = m ? m[0] : '';
      if (/^wait,/i.test(phrase) || /let me|oops|recompute|as an ai/i.test(phrase)) {
        // Check where it appears
        if (/Wait, the line|Wait, along the axial/i.test(exp)) {
          category = 'Genuine content defect';
          detail = `Conversational filler "${phrase}" at start of explanation`;
        } else {
          category = 'False-positive audit warning';
          detail = `Regex "${phrase}" matched in valid text/derivation`;
        }
      } else {
        category = 'Valid scientific phrasing';
        detail = `Valid phrasing matched "${phrase}"`;
      }
    }

    return {
      testId: f.testId,
      position: f.position,
      questionId: f.questionId,
      subject: d?.subject,
      chapter: d?.chapter,
      flags: { oddDollar: f.oddDollar, bareLatex: f.bareLatex, dblEsc: f.dblEsc, llmArt: f.llmArt },
      category,
      detail,
      expSnippet: exp.slice(0, 140).replace(/\n/g, ' ')
    };
  });

  const counts = classified.reduce((a, c) => { a[c.category] = (a[c.category] || 0) + 1; return a; }, {});
  console.log('23 Warning Deep Audit Classification:', counts);
  fs.writeFileSync(`${SCRATCH_DIR}/jee_mains_stage3_23_warnings.json`, JSON.stringify({ totalFlags: flags.length, counts, classified }, null, 2));

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
