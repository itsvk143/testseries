import dotenv from 'dotenv';
import { MongoClient, ObjectId } from 'mongodb';
import { validateQuestionWarnings } from '../src/lib/warningDetector.js';

dotenv.config({ path: '.env.local' });

function inferSubtopic(text) {
  const t = text.toLowerCase();
  if (/de broglie|dual nature|matter wave/.test(t)) return 'Dual nature of matter and de Broglie equation';
  if (/heisenberg|uncertainty/.test(t)) return 'Heisenberg uncertainty principle';
  if (/aufbau|pauli|hund|exclusion|multiplicity/.test(t)) return "Aufbau principle, Pauli exclusion principle, Hund's rule";
  if (/electronic configuration|unpaired electron|valency|ground state configuration|cr\b|cu\b|fe\^?\{?2\+/.test(t)) return 'Electronic configuration';
  if (/quantum number|azimuthal|magnetic quantum|spin quantum|principal quantum|ml|ms|n\s*=.*l\s*=/.test(t)) return 'Quantum numbers';
  if (/orbital|node|radial|angular|shape|dumbbell|spherical|lobes|wave function|schrodinger|psi/.test(t)) return 'Orbital shapes';
  if (/bohr|rydberg|lyman|balmer|paschen|brackett|pfund|spectrum|spectral|radius|velocity.*orbit|13\.6|ionization energy.*hydrogen/.test(t)) return "Bohr's model";
  return 'Quantum mechanical model';
}

const LATEX_FIXES = {
  '6a98fa8bb89acd4c6047d23d': {
    explanation: 'The de Broglie wavelength is given by $\\lambda = \\frac{h}{p}$, where $p$ is the momentum. Thus, wavelength is inversely proportional to momentum.'
  },
  '6a98fa8bb89acd4c6047d240': {
    explanation: "Since $\\lambda = \\frac{h}{p}$, if momentum ($p$) is doubled, the wavelength ($\\lambda$) will be halved, assuming Planck's constant ($h$) remains constant."
  },
  '6a98fa8bb89acd4c6047d23f': {
    explanation: 'The de Broglie equation is $\\lambda = \\frac{h}{mv}$, where $m$ is mass and $v$ is velocity. Therefore, it relates wavelength to mass and velocity (which together define momentum).'
  },
  '6a72f993b0179203eda83ac9': {
    explanation: "The kinetic energy gained by an electron accelerated by a potential $V$ is $\\text{KE} = eV = \\frac{1}{2}mv^2$. The de Broglie wavelength is $\\lambda = \\frac{h}{p} = \\frac{h}{mv}$. Squaring the wavelength, $\\lambda^2 = \\frac{h^2}{m^2v^2} = \\frac{h^2}{2m(\\frac{1}{2}mv^2)} = \\frac{h^2}{2m(eV)}$. Thus, $\\lambda \\propto \\frac{1}{\\sqrt{V}}$ or $\\lambda = \\frac{K}{\\sqrt{V}}$ for some constant $K$. If the potential becomes $4V$, the new wavelength $\\lambda' = \\frac{K}{\\sqrt{4V}} = \\frac{K}{2\\sqrt{V}} = \\frac{1}{2}\\left(\\frac{K}{\\sqrt{V}}\\right) = \\frac{\\lambda}{2}$."
  },
  '6a98e599910bb37b0e558221': {
    question: "The energy of an electron in the $n$th orbit of a hydrogen atom, according to Bohr's model, is given by the formula: $E_n = -\\frac{13.6}{n^2}\\text{ eV}$. What is the energy of an electron in the second orbit ($n=2$)?",
    explanation: 'Substituting $n=2$ into the formula, $E_2 = -\\frac{13.6}{2^2}\\text{ eV} = -\\frac{13.6}{4}\\text{ eV} = -3.4\\text{ eV}$. This represents a less negative, hence higher, energy state than the ground state.'
  },
  '6a72f97bb0179203eda8395e': {
    explanation: "De Broglie wavelength $\\lambda = \\frac{h}{mv}$, where $h$ is Planck's constant, $m$ is electron mass, and $v$ is velocity."
  },
  '6a98fa8bb89acd4c6047d23e': {
    explanation: 'The de Broglie wavelength is $\\lambda = \\frac{h}{mv}$. For the same speed, the particle with the largest mass ($m$) will have the shortest wavelength. An alpha particle has the largest mass among the given options.'
  }
};

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const qb = db.collection('questionBank');

  const docs = await qb.find({
    subject: 'Chemistry',
    chapter: { $regex: /atomic structure|structure of atom/i }
  }).toArray();

  let chapterNorm = 0;
  let diffNorm = 0;
  let activeSet = 0;
  let tagsSet = 0;
  let subtopicSet = 0;
  let latexFixed = 0;
  let docsModified = 0;

  for (const d of docs) {
    const updates = {};
    if (d.chapter !== 'Atomic Structure') {
      updates.chapter = 'Atomic Structure';
      chapterNorm++;
    }
    if (d.difficulty === 'Medium') {
      updates.difficulty = 'Moderate';
      diffNorm++;
    }
    if (d.isActive !== true) {
      updates.isActive = true;
      activeSet++;
    }
    if (!Array.isArray(d.examTags) || d.examTags.length === 0) {
      updates.examTags = ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'];
      tagsSet++;
    }
    if (!d.subtopic || !String(d.subtopic).trim()) {
      updates.subtopic = inferSubtopic(`${d.question || d.questionText || ''} ${d.explanation || ''}`);
      subtopicSet++;
    }
    const idStr = String(d._id);
    if (LATEX_FIXES[idStr]) {
      Object.assign(updates, LATEX_FIXES[idStr]);
      if (LATEX_FIXES[idStr].question && d.questionText && !d.question) {
        updates.questionText = LATEX_FIXES[idStr].question;
        delete updates.question;
      } else if (LATEX_FIXES[idStr].question && d.questionText) {
        updates.questionText = LATEX_FIXES[idStr].question;
      }
      latexFixed++;
    }

    if (Object.keys(updates).length > 0) {
      updates.updatedAt = new Date();
      await qb.updateOne({ _id: d._id }, { $set: updates });
      docsModified++;
    }
  }

  const afterDocs = await qb.find({ subject: 'Chemistry', chapter: 'Atomic Structure' }).toArray();
  let remainingWarnings = 0;
  for (const d of afterDocs) {
    const ws = validateQuestionWarnings(d, { testId: 'atomic-structure-post-repair', position: 0 });
    if (ws.length > 0) remainingWarnings++;
  }

  console.log({
    totalChecked: docs.length,
    docsModified,
    chapterNorm,
    diffNorm,
    activeSet,
    tagsSet,
    subtopicSet,
    latexFixed,
    remainingWarnings
  });

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
