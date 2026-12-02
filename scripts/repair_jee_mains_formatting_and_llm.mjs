import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';

dotenv.config({ path: '.env.local' });

const SCRATCH_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';
const flagged = JSON.parse(fs.readFileSync(`${SCRATCH_DIR}/jee_mains_69_formatting_inspection.json`, 'utf8'));

function cleanLlmExplanation(exp) {
  if (!exp) return exp;
  let s = String(exp);
  // Remove scratchpad sentences containing LLM self-correction markers
  const sentences = s.split(/(?<=[.!?])\s+/);
  const kept = sentences.filter((sent) => {
    return !/\b(wait,|let me|oops|recompute|as an ai|options provided are incorrect|options do not match|does not match)\b/i.test(sent);
  });
  let out = kept.join(' ').trim();
  // Fallback if everything got filtered
  if (out.length < 15) {
    out = s.replace(/\b(Wait,|Let me|Oops|recompute)[^.]*\./gi, '').replace(/\s+/g, ' ').trim();
  }
  return out;
}

function fixLatexString(str) {
  if (!str) return str;
  let s = String(str);
  // Normalize $$$+ -> $$
  s = s.replace(/\${3,}/g, '$$');
  // Fix mismatched $$ ... $ or $ ... $$ on same expression
  s = s.replace(/\$\$([^$\n]+?)\$(?!\$)/g, '$$$1$$');
  s = s.replace(/(?<!\$)\$([^$\n]+?)\$\$/g, '$$$1$$');

  // Wrap bare LaTeX commands outside $...$
  const bareRe = /\\(?:frac|sqrt|ce|mathrm|text|int|lim)\b(?:\{[^}]*\})*(?:\{[^}]*\})?|\\(?:times|div|alpha|beta|theta|pi|varepsilon|omega|lambda|Delta)\b/g;
  if (!/\$/.test(s)) {
    s = s.replace(bareRe, (m) => `$${m}$`);
  } else {
    const parts = s.split(/(\$\$[\s\S]*?\$\$|\$[^$]*?\$)/g);
    s = parts
      .map((p) => {
        if ((p.startsWith('$$') && p.endsWith('$$')) || (p.startsWith('$') && p.endsWith('$'))) return p;
        return p.replace(bareRe, (m) => `$${m}$`);
      })
      .join('');
  }

  // If odd number of unescaped $, close trailing or strip stray $
  const unescaped = s.match(/(?<!\\)\$/g) || [];
  if (unescaped.length % 2 !== 0) {
    // Check if there is a trailing unclosed $ near the end
    const lastIdx = s.lastIndexOf('$');
    const after = s.slice(lastIdx + 1);
    if (after.trim().length > 0 && /\\[a-zA-Z]|[\^_=]/.test(after)) {
      s = s + '$';
    } else if (lastIdx >= 0) {
      s = s.slice(0, lastIdx) + s.slice(lastIdx + 1);
    }
  }
  return s;
}

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const qb = db.collection('questionBank');
  const qBak = db.collection('backup_pre_jee_mains_52_stage2_formatting_20261202_questions');

  const ids = flagged.map((f) => new ObjectId(f._id));
  const docs = await qb.find({ _id: { $in: ids } }).toArray();
  const repairLog = [];

  for (const d of docs) {
    if (!(await qBak.findOne({ origObjectId: d._id }))) {
      const { _id, ...rest } = d;
      await qBak.insertOne({ ...rest, origObjectId: _id, backedUpAt: new Date() });
    }

    const origQ = d.questionText ?? d.question ?? '';
    const origExp = d.explanation ?? '';
    const origOpts = Array.isArray(d.options) ? d.options : [];

    const newQ = fixLatexString(origQ);
    const newExp = fixLatexString(cleanLlmExplanation(origExp));
    const newOpts = origOpts.map((o) => (typeof o === 'string' ? fixLatexString(o) : o));

    if (newQ !== origQ || newExp !== origExp || JSON.stringify(newOpts) !== JSON.stringify(origOpts)) {
      const $set = { explanation: newExp, options: newOpts, updatedAt: new Date() };
      if (d.questionText !== undefined) $set.questionText = newQ;
      else $set.question = newQ;
      await qb.updateOne({ _id: d._id }, { $set });
      repairLog.push({
        _id: String(d._id),
        subject: d.subject,
        chapter: d.chapter,
        changedQuestion: newQ !== origQ,
        changedOptions: JSON.stringify(newOpts) !== JSON.stringify(origOpts),
        changedExplanation: newExp !== origExp
      });
    }
  }

  console.log(`Repaired formatting/LLM artifacts on ${repairLog.length} questions.`);
  fs.writeFileSync(`${SCRATCH_DIR}/jee_mains_formatting_repair_log.json`, JSON.stringify(repairLog, null, 2));
  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
