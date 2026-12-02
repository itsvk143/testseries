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

  const flaggedIds = new Set();
  for (const t of audit.testReports) {
    for (const l of t.latexIssues) flaggedIds.add(l.questionId);
  }
  console.log('Unique flagged question IDs:', flaggedIds.size);

  const docs = await qb.find({ _id: { $in: [...flaggedIds].map((id) => new ObjectId(id)) } }).toArray();
  const details = [];

  for (const d of docs) {
    const txt = String(d.questionText || d.question || '').trim();
    const opts = Array.isArray(d.options) ? d.options.map((o) => (typeof o === 'string' ? o : o?.text ?? '')) : [];
    const exp = String(d.explanation || '').trim();
    const all = [txt, ...opts, exp].join(' ');

    const oddDollar = ((all.match(/(?<!\\)\$/g) || []).length) % 2 !== 0;
    const stripped = all.replace(/\$\$[\s\S]*?\$\$/g, '').replace(/\$[^$]*?\$/g, '').replace(/\\\([\s\S]*?\\\)/g, '');
    const bareLatex = /\\(frac|sqrt|times|div|alpha|beta|theta|ce|mathrm|int|lim|begin\{aligned\})/.test(stripped);
    const llmMatches = all.match(/recompute|wait,|let me|\boops\b|actually,|sorry|as an ai|options provided are incorrect|options do not match|does not match/gi) || [];

    details.push({
      _id: String(d._id),
      subject: d.subject,
      chapter: d.chapter,
      oddDollar,
      bareLatex,
      llmMatches,
      sampleText: txt.slice(0, 100),
      sampleExp: exp.slice(0, 120)
    });
  }

  console.log('Odd dollar count:', details.filter((x) => x.oddDollar).length);
  console.log('Bare LaTeX count:', details.filter((x) => x.bareLatex).length);
  console.log('LLM match count:', details.filter((x) => x.llmMatches.length > 0).length);
  console.log('LLM match phrases:', [...new Set(details.flatMap((x) => x.llmMatches.map((m) => m.toLowerCase())))]);
  fs.writeFileSync(`${SCRATCH_DIR}/jee_mains_69_formatting_inspection.json`, JSON.stringify(details, null, 2));

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
