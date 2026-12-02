import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';

dotenv.config({ path: '.env.local' });

const SCRATCH_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const qb = db.collection('questionBank');
  const bak = db.collection('backup_pre_jee_mains_warning_targeted_repair_20261202_questions');

  const updates = [
    {
      id: '6a98e961910bb37b0e5587db',
      reason: 'Wrap bare \\int and algebraic expressions in inline $...$ delimiters',
      $set: {
        explanation: 'The area is found by evaluating the definite integral $\\int_{1}^{3} (3x^2 + 2x - 1)\\,dx$. This evaluates to $[x^3 + x^2 - x]_{1}^{3} = (27 + 9 - 3) - (1 + 1 - 1) = 33 - 1 = 32$.'
      }
    },
    {
      id: '6a98e961910bb37b0e5587e0',
      reason: 'Wrap bare \\int and \\ln expressions in inline $...$ delimiters without nested $',
      $set: {
        explanation: 'The area is found by evaluating the definite integral $\\int_{1}^{e} \\frac{1}{x}\\,dx$. The antiderivative of $1/x$ is $\\ln|x|$. Evaluating gives $[\\ln|x|]_{1}^{e} = \\ln(e) - \\ln(1) = 1 - 0 = 1$.'
      }
    },
    {
      id: '6a98e961910bb37b0e5587df',
      reason: 'Wrap bare \\int_{0}^{1} e^x dx in inline $...$ delimiters',
      $set: {
        explanation: 'The area is given by the integral $\\int_{0}^{1} e^x\\,dx$. The antiderivative of $e^x$ is $e^x$. Evaluating from 0 to 1 gives $[e^x]_{0}^{1} = e^1 - e^0 = e - 1$.'
      }
    },
    {
      id: '6a98ffb83f04f6b32d498502',
      reason: 'Fix P1 answer key (124/1.225 ≈ 101 -> index 2 Option C, was 0) and remove LLM scratchpad tail',
      $set: {
        correctAnswer: 2,
        correctOption: 'c',
        explanation: 'For photon: $\\lambda_{\\text{ph}} = \\frac{hc}{E} = \\frac{12400\\text{ eV}\\cdot\\text{\\AA}}{100\\text{ eV}} = 124\\text{ \\AA}$. For electron: $\\lambda_e = \\sqrt{\\frac{150}{100}}\\text{ \\AA} = \\sqrt{1.5} \\approx 1.225\\text{ \\AA}$. Ratio $= \\frac{124}{1.225} \\approx 101.2 \\approx 101$.'
      }
    },
    {
      id: '6a98ffd03f04f6b32d499788',
      reason: 'Fix P1 answer key (cos 4θ = (1 - 9/16)/(1 + 9/16) = +7/25 -> index 0 Option A, was 1) and clean Wait scratchpad',
      $set: {
        correctAnswer: 0,
        correctOption: 'a',
        explanation: 'Since $\\tan 2\\theta = \\frac{3}{4}$, we have $\\cos 4\\theta = \\frac{1 - \\tan^2 2\\theta}{1 + \\tan^2 2\\theta} = \\frac{1 - 9/16}{1 + 9/16} = \\frac{7/16}{25/16} = \\frac{7}{25}$.'
      }
    }
  ];

  const changeLog = [];
  for (const u of updates) {
    const _id = new ObjectId(u.id);
    const before = await qb.findOne({ _id });
    if (!before) throw new Error(`Missing ${u.id}`);
    const bakDoc = await bak.findOne({ origObjectId: _id });
    if (!bakDoc) throw new Error(`Missing backup for ${u.id}`);

    await qb.updateOne({ _id }, { $set: { ...u.$set, updatedAt: new Date() } });
    const after = await qb.findOne({ _id });

    changeLog.push({
      questionId: u.id,
      reason: u.reason,
      modifiedFields: Object.keys(u.$set),
      before: Object.fromEntries(Object.keys(u.$set).map((k) => [k, before[k]])),
      after: Object.fromEntries(Object.keys(u.$set).map((k) => [k, after[k]]))
    });
    console.log(`Updated ${u.id}: ${Object.keys(u.$set).join(', ')}`);
  }

  fs.writeFileSync(`${SCRATCH_DIR}/jee_mains_warning_targeted_changelog.json`, JSON.stringify(changeLog, null, 2));
  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
