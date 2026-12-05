import dotenv from 'dotenv';
import { MongoClient, ObjectId } from 'mongodb';
import { validateQuestionWarnings } from '../src/lib/warningDetector.js';

dotenv.config({ path: '.env.local' });

const NEW_QUESTIONS = [
  // Group 1 (8 slots, Difficult, MCQ, Diazonium salts)
  {
    slot: { testId: 'neet-CHAPTER-Chemistry-Organic-Compounds-Containing-Nitrogen-12', position: 6, oldId: '6a98e630910bb37b0e558512' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Organic Compounds Containing Nitrogen',
      subtopic: 'Diazonium salts',
      difficulty: 'Difficult',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Why are arenediazonium salts significantly more stable in aqueous solution at $273\\text{--}278\\text{ K}$ than alkanediazonium salts?',
      options: [
        'Resonance delocalization of the positive charge over the benzene ring',
        'Stronger inductive electron donation by the phenyl group',
        'Formation of an intermolecular hydrogen-bonded dimer',
        'Absence of a good leaving group in arenediazonium salts'
      ],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'In arenediazonium ions ($\\text{Ar}-\\text{N}_2^+$), the $\\pi$-electrons of the benzene ring delocalize the positive charge onto the ortho and para positions via resonance, stabilizing the ion. Alkanediazonium ions lack such resonance stabilization and rapidly lose $\\text{N}_2$.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'neet-SUBTOPIC-Chemistry-Diazonium-salts', position: 21, oldId: '6a98e630910bb37b0e558512' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Organic Compounds Containing Nitrogen',
      subtopic: 'Diazonium salts',
      difficulty: 'Difficult',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'In the diazotization of aniline with $\\text{NaNO}_2$ and excess $\\text{HCl}$ at $0\\text{--}5^\\circ\\text{C}$, why is excess mineral acid ($\text{HCl}$) essential?',
      options: [
        'To prevent coupling of unreacted aniline with the formed benzenediazonium chloride',
        'To oxidize aniline directly into nitrobenzene',
        'To precipitate sodium chloride out of the reaction mixture',
        'To convert phenol formed in situ back into aniline'
      ],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Excess $\\text{HCl}$ keeps unreacted aniline protonated as anilinium ion ($\\text{C}_6\\text{H}_5\\text{NH}_3^+$) and maintains an acidic medium so that free aniline does not couple with the newly formed benzenediazonium chloride to give $p$-aminoazobenzene.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'jee-mains-SUBTOPIC-Chemistry-Diazonium-salts', position: 25, oldId: '6a98e630910bb37b0e558512' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Organic Compounds Containing Nitrogen',
      subtopic: 'Diazonium salts',
      difficulty: 'Difficult',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Which reagent sequence converts $p$-toluidine into $p$-fluorotoluene via a diazonium salt intermediate?',
      options: [
        '$\\text{NaNO}_2/\\text{HCl}$ ($273\\text{ K}$), followed by $\\text{HBF}_4$ and heating',
        '$\\text{NaNO}_2/\\text{HCl}$ ($273\\text{ K}$), followed by $\\text{CuF}/\\text{HF}$',
        '$\\text{NaNO}_2/\\text{H}_2\\text{SO}_4$, followed by $\\text{KF}$ in ethanol',
        '$\\text{HNO}_3/\\text{H}_2\\text{SO}_4$, followed by $\\text{F}_2/\\text{FeBr}_3$'
      ],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'The Balz–Schiemann reaction converts a primary aromatic amine to an aryl fluoride: diazotization with $\\text{NaNO}_2/\\text{HCl}$ at $273\\text{ K}$ followed by treatment with fluoroboric acid ($\\text{HBF}_4$) precipitates the arenediazonium tetrafluoroborate, which on heating yields $p$-fluorotoluene.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'neet-SUBTOPIC-Diazonium-salts', position: 1, oldId: '6a98e630910bb37b0e558512' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Organic Compounds Containing Nitrogen',
      subtopic: 'Diazonium salts',
      difficulty: 'Difficult',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'When benzenediazonium chloride is treated with hypophosphorous acid ($\\text{H}_3\\text{PO}_2$) in the presence of water, what is the major organic product?',
      options: ['Benzene', 'Phenol', 'Phosphoric acid ester of phenol', 'Diphenyl'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Hypophosphorous acid ($\\text{H}_3\\text{PO}_2$) reduces arenediazonium salts to the corresponding arene (benzene), while itself being oxidized to phosphorous acid ($\\text{H}_3\\text{PO}_3$).',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'neet-SUBJECT-Chemistry-12-MOCK-3', position: 14, oldId: '6a98e630910bb37b0e558512' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Organic Compounds Containing Nitrogen',
      subtopic: 'Diazonium salts',
      difficulty: 'Difficult',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'In the conversion of $2,4,6$-tribromoaniline to $1,3,5$-tribromobenzene, which sequence of reagents is required?',
      options: [
        '$\\text{NaNO}_2/\\text{HCl}$ ($0\\text{--}5^\\circ\\text{C}$), followed by $\\text{H}_3\\text{PO}_2$ or $\\text{CH}_3\\text{CH}_2\\text{OH}$',
        '$\\text{NaNO}_2/\\text{HCl}$ ($0\\text{--}5^\\circ\\text{C}$), followed by warm $\\text{H}_2\\text{O}$',
        '$\\text{Cu}_2\\text{Br}_2/\\text{HBr}$ directly without diazotization',
        '$\\text{LiAlH}_4$ in dry ether followed by $\\text{H}_2\\text{O}$'
      ],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Deamination of $2,4,6$-tribromoaniline is achieved by diazotization with $\\text{NaNO}_2/\\text{HCl}$ at $0\\text{--}5^\\circ\\text{C}$ followed by reduction of the diazonium group using $\\text{H}_3\\text{PO}_2$ or ethanol to yield $1,3,5$-tribromobenzene.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'neet-CHAPTER-Chemistry-Amines-12', position: 6, oldId: '6a98e630910bb37b0e558512' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Organic Compounds Containing Nitrogen',
      subtopic: 'Diazonium salts',
      difficulty: 'Difficult',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Which statement correctly distinguishes the Sandmeyer reaction from the Gattermann reaction?',
      options: [
        'Sandmeyer uses $\\text{Cu}_2\\text{X}_2/\\text{HX}$, whereas Gattermann uses $\\text{Cu}$ powder/$\\text{HX}$',
        'Sandmeyer produces aryl fluorides, whereas Gattermann produces aryl iodides',
        'Sandmeyer proceeds without a diazonium intermediate, whereas Gattermann requires one',
        'Sandmeyer works only with aliphatic amines, whereas Gattermann works with aromatic amines'
      ],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Both reactions replace the $-\\text{N}_2^+$ group of an arenediazonium salt with $-\\text{Cl}$ or $-\\text{Br}$; Sandmeyer uses cuprous halide ($\\text{Cu}_2\\text{X}_2/\\text{HX}$), whereas Gattermann uses copper powder with $\\text{HX}$.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'jee-mains-CHAPTER-Chemistry-Amines-12', position: 21, oldId: '6a98e630910bb37b0e558512' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Organic Compounds Containing Nitrogen',
      subtopic: 'Diazonium salts',
      difficulty: 'Difficult',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'What is the active electrophile generated from $\\text{NaNO}_2$ and $\\text{HCl}$ that attacks aniline during diazotization?',
      options: ['Nitrosonium ion ($\\text{NO}^+$)', 'Nitronium ion ($\\text{NO}_2^+$)', 'Nitrate ion ($\\text{NO}_3^-$)', 'Ammonium ion ($\\text{NH}_4^+$)'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Nitrous acid ($\\text{HNO}_2$) generated in situ from $\\text{NaNO}_2 + \\text{HCl}$ is protonated and loses water to form the nitrosonium ion ($\\text{NO}^+$), which acts as the electrophile attacking the nucleophilic amino nitrogen.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'jee-mains-PART-10', position: 45, oldId: '6a98e630910bb37b0e558512' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Organic Compounds Containing Nitrogen',
      subtopic: 'Diazonium salts',
      difficulty: 'Difficult',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Which compound is obtained when benzenediazonium chloride reacts with $\\text{NaNO}_2$ in the presence of copper powder?',
      options: ['Nitrobenzene', 'Azobenzene', 'Aniline', 'Phenylhydrazine'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Replacing the diazonium group with a nitro group ($-\\text{NO}_2$) is achieved by treating benzenediazonium fluoroborate or chloride with $\\text{NaNO}_2$ in the presence of copper powder, yielding nitrobenzene.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },

  // Group 2 (10 slots, Moderate, MCQ, Diazonium salts)
  {
    slot: { testId: 'neet-SUBTOPIC-Chemistry-Diazonium-salts', position: 11, oldId: '6a98e630910bb37b0e558514' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Organic Compounds Containing Nitrogen',
      subtopic: 'Diazonium salts',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Which reagent directly converts benzenediazonium chloride into iodobenzene without requiring a copper catalyst?',
      options: ['Aqueous $\\text{KI}$', '$\text{Cu}_2\\text{I}_2/\\text{HI}$', '$\\text{I}_2$ in $\\text{CCl}_4$', '$\\text{NaIO}_3$ in $\\text{HCl}$'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Shaking an aqueous solution of benzenediazonium chloride with potassium iodide ($\\text{KI}$) directly replaces $-\\text{N}_2^+$ with $-\\text{I}$ to give iodobenzene without needing any copper salt.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'jee-mains-SUBTOPIC-Chemistry-Diazonium-salts', position: 12, oldId: '6a98e630910bb37b0e558514' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Organic Compounds Containing Nitrogen',
      subtopic: 'Diazonium salts',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'What is the product when benzenediazonium chloride is treated with $\\text{CuCN}/\\text{KCN}$?',
      options: ['Benzonitrile', 'Phenyl isocyanide', 'Benzamide', 'Benzoic acid'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'In the Sandmeyer reaction with $\\text{CuCN}/\\text{KCN}$, the diazonium group ($-\\text{N}_2^+$) is replaced by a cyanide group ($-\\text{CN}$), forming benzonitrile ($\\text{C}_6\\text{H}_5\\text{CN}$).',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'neet-SUBTOPIC-Diazonium-salts', position: 4, oldId: '6a98e630910bb37b0e558514' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Organic Compounds Containing Nitrogen',
      subtopic: 'Diazonium salts',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Which amine reacts with nitrous acid ($\\text{NaNO}_2 + \\text{HCl}$) at $0\\text{--}5^\\circ\\text{C}$ to give a yellow oily $N$-nitrosoamine instead of a diazonium salt?',
      options: ['$N$-Methylaniline', 'Aniline', '$p$-Toluidine', 'Benzylamine'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: '$N$-Methylaniline is a secondary aromatic amine; it reacts with $\\text{HNO}_2$ to form a yellow oily $N$-nitrosoamine ($\\text{C}_6\\text{H}_5\\text{N(NO)CH}_3$) rather than a diazonium salt.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'bitsat-MOCK-4', position: 49, oldId: '6a98e630910bb37b0e558514' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Organic Compounds Containing Nitrogen',
      subtopic: 'Diazonium salts',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'In azo coupling between benzenediazonium chloride and phenol, what pH range is maintained for optimal reaction?',
      options: ['Mildly alkaline ($\text{pH } 9\\text{--}10$)', 'Strongly acidic ($\text{pH } 1\\text{--}2$)', 'Neutral ($\text{pH } 7$)', 'Strongly basic ($\text{pH } 14$)'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Coupling with phenol is carried out in mildly alkaline medium ($\\text{pH } 9\\text{--}10$) so that phenol converts into the more nucleophilic phenoxide ion without converting $\\text{ArN}_2^+$ into unreactive diazotate.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'bitsat-SUBTOPIC-Chemistry-Diazonium-salts', position: 14, oldId: '6a98e630910bb37b0e558514' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Organic Compounds Containing Nitrogen',
      subtopic: 'Diazonium salts',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Which gas is evolved quantitatively when a primary aliphatic amine such as ethylamine reacts with $\\text{HNO}_2$?',
      options: ['$\\text{N}_2$', '$\\text{NO}_2$', '$\\text{NH}_3$', '$\\text{H}_2$'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Primary aliphatic amines form unstable alkanediazonium salts with $\\text{HNO}_2$, which decompose immediately to alcohols with quantitative evolution of nitrogen gas ($\\text{N}_2$).',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'bitsat-BIO-FULL-06', position: 33, oldId: '6a98e630910bb37b0e558514' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Organic Compounds Containing Nitrogen',
      subtopic: 'Diazonium salts',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'When benzenediazonium chloride reacts with $\\text{SnCl}_2/\\text{HCl}$, what reduction product is obtained?',
      options: ['Phenylhydrazine', 'Aniline', 'Benzene', 'Azobenzene'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Mild reduction of benzenediazonium chloride with stannous chloride in hydrochloric acid ($\\text{SnCl}_2/\\text{HCl}$) reduces the $-\\text{N}_2^+$ group to $-\\text{NHNH}_2$, forming phenylhydrazine.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'BITSAT-BIO-FULL-06', position: 33, oldId: '6a98e630910bb37b0e558514' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Organic Compounds Containing Nitrogen',
      subtopic: 'Diazonium salts',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Which compound is formed when benzenediazonium chloride is reduced with $\\text{Zn}/\\text{HCl}$ (strong reducing agent)?',
      options: ['Aniline', 'Phenylhydrazine', 'Azobenzene', 'Nitrobenzene'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Strong reduction of benzenediazonium chloride with $\\text{Zn}/\\text{HCl}$ cleaves the $\\text{N}-\\text{N}$ bond and yields aniline ($\\text{C}_6\\text{H}_5\\text{NH}_2$) along with $\\text{NH}_4\\text{Cl}$.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'neet-CHAPTER-Chemistry-Amines-12-TEST-2', position: 21, oldId: '6a98e630910bb37b0e558514' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Organic Compounds Containing Nitrogen',
      subtopic: 'Diazonium salts',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'In the coupling reaction of benzenediazonium chloride with aniline, what is the optimal pH condition?',
      options: ['Mildly acidic ($\\text{pH } 4\\text{--}5$)', 'Strongly basic ($\\text{pH } 12$)', 'Strongly acidic ($\\text{pH } 0$)', 'Anhydrous ether'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Coupling with aniline is performed in mildly acidic medium ($\\text{pH } 4\\text{--}5$) so that sufficient unprotonated aniline remains nucleophilic while the diazonium ion remains active.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'jee-mains-CHAPTER-Chemistry-Amines-12-TEST-2', position: 11, oldId: '6a98e630910bb37b0e558514' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Organic Compounds Containing Nitrogen',
      subtopic: 'Diazonium salts',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Which substituent on the benzene ring of an arenediazonium salt increases its rate of azo coupling with $N,N$-dimethylaniline?',
      options: ['$-\\text{NO}_2$ at para position', '$-\\text{OCH}_3$ at para position', '$-\\text{CH}_3$ at para position', '$-\\text{NH}_2$ at para position'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'In azo coupling, the arenediazonium ion acts as an electrophile. An electron-withdrawing group like $-\\text{NO}_2$ increases the electrophilicity of the diazonium nitrogen and accelerates the coupling reaction.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'jee-mains-PART-10', position: 43, oldId: '6a98e630910bb37b0e558514' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Organic Compounds Containing Nitrogen',
      subtopic: 'Diazonium salts',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Which of the following amines does NOT form a stable diazonium salt when treated with $\\text{NaNO}_2/\\text{HCl}$ at $273\\text{ K}$?',
      options: ['Benzylamine', 'Aniline', '$m$-Toluidine', '$p$-Nitroaniline'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Benzylamine ($\\text{C}_6\\text{H}_5\\text{CH}_2\\text{NH}_2$) is a primary aliphatic amine (the $-\\text{NH}_2$ is not directly attached to the benzene ring), so its diazonium salt lacks resonance stabilization and decomposes immediately to benzyl alcohol and $\\text{N}_2$.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },

  // Group 3 (6 slots, Moderate, MCQ, Coupling reactions and synthetic uses of diazonium salts)
  {
    slot: { testId: 'neet-SUNDAY-2026-Nov-15', position: 63, oldId: '6a98fadeb89acd4c6047d44c' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Organic Compounds Containing Nitrogen',
      subtopic: 'Coupling reactions and synthetic uses of diazonium salts',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'What is the color and structure of the azo dye formed by coupling benzenediazonium chloride with phenol in mildly alkaline medium?',
      options: [
        'Orange dye, $p$-hydroxyazobenzene',
        'Yellow dye, $p$-aminoazobenzene',
        'Red dye, $o$-hydroxyazobenzene',
        'Blue dye, $m$-hydroxyazobenzene'
      ],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Benzenediazonium chloride couples with phenol at the para position in mildly alkaline medium to form $p$-hydroxyazobenzene, which is an orange azo dye.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'jee-mains-CHAPTER-Chemistry-Organic-Compounds-Containing-Nitrogen-12', position: 18, oldId: '6a98fadeb89acd4c6047d44c' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Organic Compounds Containing Nitrogen',
      subtopic: 'Coupling reactions and synthetic uses of diazonium salts',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'What is the color of the azo dye formed when benzenediazonium chloride couples with aniline in mildly acidic medium?',
      options: [
        'Yellow dye, $p$-aminoazobenzene',
        'Orange dye, $p$-hydroxyazobenzene',
        'Violet dye, $N$-phenylaniline',
        'Colorless, $m$-aminoazobenzene'
      ],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Benzenediazonium chloride couples with aniline at the para position in mildly acidic medium to yield $p$-aminoazobenzene, a yellow azo dye.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'jee-mains-SUBTOPIC-Chemistry-uses', position: 11, oldId: '6a98fadeb89acd4c6047d44c' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Organic Compounds Containing Nitrogen',
      subtopic: 'Coupling reactions and synthetic uses of diazonium salts',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'How can $m$-bromophenol be synthesized in good yield starting from nitrobenzene?',
      options: [
        'Bromination of nitrobenzene $\\rightarrow$ reduction $\\rightarrow$ diazotization $\\rightarrow$ hydrolysis with warm $\\text{H}_2\\text{O}$',
        'Reduction of nitrobenzene $\\rightarrow$ bromination $\\rightarrow$ diazotization $\\rightarrow$ hydrolysis',
        'Hydrolysis of nitrobenzene to phenol $\\rightarrow$ direct bromination with $\\text{Br}_2/\\text{H}_2\\text{O}$',
        'Nitration of bromobenzene $\\rightarrow$ direct fusion with $\\text{NaOH}$ at $298\\text{ K}$'
      ],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Since $-\\text{NO}_2$ is meta-directing, bromination of nitrobenzene gives $m$-bromonitrobenzene. Reduction to $m$-bromoaniline, diazotization, and warming with water replaces $-\\text{N}_2^+$ with $-\\text{OH}$ to yield $m$-bromophenol.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'neet-SUBTOPIC-Coupling-reactions-and-synthetic-uses-of-diazonium-salts', position: 3, oldId: '6a98fadeb89acd4c6047d44c' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Organic Compounds Containing Nitrogen',
      subtopic: 'Coupling reactions and synthetic uses of diazonium salts',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Which position of $\\beta$-naphthol undergoes azo coupling with benzenediazonium chloride in alkaline medium?',
      options: ['C-1 (alpha position adjacent to $-\\text{OH}$)', 'C-3 position', 'C-6 position', 'C-8 position'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'In $\\beta$-naphthol (2-naphthol), the C-1 position is strongly activated by the $-\\text{O}^-$ group and undergoes electrophilic coupling with benzenediazonium chloride to give 1-phenylazo-2-naphthol (a scarlet-red dye).',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'neet-SUBJECT-Chemistry-12-MOCK-5', position: 21, oldId: '6a98fadeb89acd4c6047d44c' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Organic Compounds Containing Nitrogen',
      subtopic: 'Coupling reactions and synthetic uses of diazonium salts',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Why are arenediazonium salts particularly useful for introducing $-\\text{F}$ or $-\\text{I}$ onto a benzene ring?',
      options: [
        'Direct fluorination is too violent and direct iodination is reversible, whereas diazonium substitution proceeds smoothly',
        'Aryl fluorides and iodides cannot exist without a diazonium stabilizer',
        'Arenediazonium salts react only by free-radical addition to benzene',
        'Direct halogenation with $\\text{F}_2$ or $\\text{I}_2$ gives exclusively meta-substituted products'
      ],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Direct fluorination of benzene is uncontrollably exothermic and direct iodination is reversible (requiring an oxidizing agent). Diazonium chemistry (Balz–Schiemann for $-\\text{F}$ and $\\text{KI}$ for $-\\text{I}$) provides clean, regioselective syntheses.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'bitsat-SUBTOPIC-Chemistry-Diazonium-salts', position: 4, oldId: '6a98fadeb89acd4c6047d44c' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Organic Compounds Containing Nitrogen',
      subtopic: 'Diazonium salts',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'When benzenediazonium chloride is warmed with ethanol ($\\text{CH}_3\\text{CH}_2\\text{OH}$), what is the major organic product?',
      options: ['Benzene (with ethanal as byproduct)', 'Ethoxybenzene (phenetole)', 'Chlorobenzene', 'Aniline'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Ethanol reduces benzenediazonium chloride to benzene while itself being oxidized to ethanal ($\\text{CH}_3\\text{CHO}$), with evolution of $\\text{N}_2$ and $\\text{HCl}$.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  }
];

const DUP_IDS_TO_DELETE = [
  '6a98e630910bb37b0e558512',
  '6a98e630910bb37b0e558514',
  '6a98fadeb89acd4c6047d44c'
];

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const qb = db.collection('questionBank');
  const tp = db.collection('testPapers');
  const tpBak = db.collection('backup_pre_nitrogen_audit_repair_20261202_test_mappings');
  const qBak = db.collection('backup_pre_nitrogen_dup_delete_20261202_questions');

  const insertedMappings = [];
  for (const item of NEW_QUESTIONS) {
    const ws = validateQuestionWarnings(item.doc, { testId: item.slot.testId, position: item.slot.position });
    if (ws.length > 0) {
      throw new Error(`New question for ${item.slot.testId} pos ${item.slot.position} has warnings: ${JSON.stringify(ws)}`);
    }

    const now = new Date();
    const res = await qb.insertOne({ ...item.doc, createdAt: now, updatedAt: now });
    const newId = res.insertedId;

    const paper = await tp.findOne({ testId: item.slot.testId });
    if (!paper) throw new Error(`testPaper ${item.slot.testId} not found`);

    if (!(await tpBak.findOne({ origObjectId: paper._id }))) {
      const { _id, ...rest } = paper;
      await tpBak.insertOne({ ...rest, origObjectId: _id, backedUpAt: now });
    }

    const idx = item.slot.position - 1;
    const questionsArr = [...(paper.questions || [])];
    if (String(questionsArr[idx]) !== item.slot.oldId) {
      throw new Error(`Mismatch at ${item.slot.testId} pos ${item.slot.position}: expected ${item.slot.oldId}, found ${questionsArr[idx]}`);
    }
    questionsArr[idx] = newId;

    const updateSet = { questions: questionsArr, updatedAt: now };
    if (Array.isArray(paper.questionIds) && String(paper.questionIds[idx]) === item.slot.oldId) {
      const qIdsArr = [...paper.questionIds];
      qIdsArr[idx] = newId;
      updateSet.questionIds = qIdsArr;
    }

    await tp.updateOne({ _id: paper._id }, { $set: updateSet });
    insertedMappings.push({ ...item.slot, newId: String(newId) });
  }

  const dupVariants = DUP_IDS_TO_DELETE.flatMap((id) => [new ObjectId(id), id]);
  const remTp = await tp.countDocuments({
    $or: [{ questions: { $in: dupVariants } }, { questionIds: { $in: dupVariants } }]
  });
  if (remTp > 0) {
    throw new Error(`Still found ${remTp} testPapers referencing duplicate IDs!`);
  }

  let deletedCount = 0;
  for (const id of DUP_IDS_TO_DELETE) {
    const oid = new ObjectId(id);
    const doc = await qb.findOne({ _id: oid });
    if (doc) {
      if (!(await qBak.findOne({ origObjectId: oid }))) {
        const { _id, ...rest } = doc;
        await qBak.insertOne({ ...rest, origObjectId: _id, backedUpAt: new Date() });
      }
      const del = await qb.deleteOne({ _id: oid });
      deletedCount += del.deletedCount;
    }
  }

  console.log({
    newQuestionsInsertedAndMapped: insertedMappings.length,
    remainingTpRefsToDeletedIds: remTp,
    duplicatesDeleted: deletedCount,
    insertedMappings
  });

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
