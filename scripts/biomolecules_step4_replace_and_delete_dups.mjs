import dotenv from 'dotenv';
import { MongoClient, ObjectId } from 'mongodb';
import { validateQuestionWarnings } from '../src/lib/warningDetector.js';

dotenv.config({ path: '.env.local' });

const NEW_QUESTIONS = [
  // Carbohydrates (2 slots, Moderate)
  {
    slot: { testId: 'neet-SUBTOPIC-Chemistry-Carbohydrates', position: 4, oldId: '6a9e2180c1092c02aa2d613b' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Biomolecules',
      subtopic: 'Carbohydrates',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Which of the following disaccharides is a non-reducing sugar because its glycosidic linkage involves both anomeric carbons?',
      options: ['Sucrose', 'Maltose', 'Lactose', 'Cellobiose'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'In sucrose, the glycosidic bond is formed between $\\text{C-1}$ of $\\alpha$-D-glucose and $\\text{C-2}$ of $\\beta$-D-fructose. Since both reducing (anomeric) groups are involved in the bond, sucrose is a non-reducing sugar.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'jee-mains-SUBTOPIC-Chemistry-Carbohydrates', position: 13, oldId: '6a9e2180c1092c02aa2d613b' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Biomolecules',
      subtopic: 'Carbohydrates',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Amylose and amylopectin are the two components of starch. How do they differ structurally?',
      options: [
        'Amylose is a linear polymer with $\\alpha$-1,4 linkages, whereas amylopectin is branched with $\\alpha$-1,4 and $\\alpha$-1,6 linkages',
        'Amylose is branched with $\\beta$-1,4 linkages, whereas amylopectin is linear with $\\alpha$-1,4 linkages',
        'Amylose is composed of fructose units, whereas amylopectin is composed of glucose units',
        'Amylose is insoluble in water and gives no color with iodine, whereas amylopectin is water-soluble'
      ],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Amylose is a water-soluble, unbranched chain of $\\alpha$-D-(+)-glucose units held by $\\text{C1}-\\text{C4}$ glycosidic linkages, whereas amylopectin is a branched-chain polymer with $\\text{C1}-\\text{C4}$ chains and $\\text{C1}-\\text{C6}$ branching.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },

  // DNA and RNA structures (3 slots, Difficult)
  {
    slot: { testId: 'neet-SUBTOPIC-Chemistry-structure', position: 12, oldId: '6a9e2180c1092c02aa2d614b' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Biomolecules',
      subtopic: 'DNA and RNA structures',
      difficulty: 'Difficult',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'According to Chargaff’s rules for double-stranded DNA, if cytosine constitutes $18\\%$ of the total nitrogenous bases, what percentage of the bases is adenine?',
      options: ['$32\\%$', '$18\\%$', '$36\\%$', '$64\\%$'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'In double-stranded DNA, $\\text{G} = \\text{C} = 18\\%$, so $\\text{G} + \\text{C} = 36\\%$. The remaining $64\\%$ is divided equally between $\\text{A}$ and $\\text{T}$, giving $\\text{A} = 32\\%$.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'bitsat-BIO-FULL-16', position: 41, oldId: '6a9e2180c1092c02aa2d614b' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Biomolecules',
      subtopic: 'DNA and RNA structures',
      difficulty: 'Difficult',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Which chemical feature makes RNA significantly more susceptible to alkaline hydrolysis than DNA?',
      options: [
        'Presence of a $2\'-\\text{OH}$ group on the ribose sugar in RNA',
        'Presence of uracil instead of thymine in RNA',
        'Absence of $3\',5\'$-phosphodiester linkages in RNA',
        'Higher number of hydrogen bonds between A and U pairs'
      ],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'In alkaline medium, the $2\'-\\text{OH}$ group of ribose in RNA acts as an internal nucleophile that attacks the adjacent phosphodiester bond, leading to rapid cleavage; DNA lacks this $2\'-\\text{OH}$ group.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'BITSAT-BIO-FULL-16', position: 41, oldId: '6a9e2180c1092c02aa2d614b' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Biomolecules',
      subtopic: 'DNA and RNA structures',
      difficulty: 'Difficult',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'In a DNA double helix, how many hydrogen bonds hold a guanine–cytosine ($\\text{G}\\equiv\\text{C}$) base pair together compared to an adenine–thymine ($\\text{A}=\\text{T}$) pair?',
      options: [
        'Three hydrogen bonds for G–C and two hydrogen bonds for A–T',
        'Two hydrogen bonds for G–C and three hydrogen bonds for A–T',
        'Two hydrogen bonds for both G–C and A–T',
        'Three hydrogen bonds for both G–C and A–T'
      ],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'In Watson–Crick base pairing, guanine pairs with cytosine via three hydrogen bonds, whereas adenine pairs with thymine via two hydrogen bonds, making GC-rich DNA thermally more stable.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },

  // Hormones (1 slot, Moderate)
  {
    slot: { testId: 'neet-SUNDAY-2028-Jan-9', position: 55, oldId: '6a9e2180c1092c02aa2d6145' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Biomolecules',
      subtopic: 'Hormones',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Which of the following hormones is chemically classified as a steroid hormone rather than a polypeptide or amino-acid derivative?',
      options: ['Cortisol', 'Insulin', 'Epinephrine', 'Thyroxine'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Cortisol (a glucocorticoid secreted by the adrenal cortex) is a steroid hormone derived from cholesterol. Insulin is a polypeptide, while epinephrine and thyroxine are amino-acid derivatives.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },

  // Monosaccharides (glucose and fructose structures) (4 slots, Difficult)
  {
    slot: { testId: 'neet-SUBTOPIC-Chemistry-structure', position: 4, oldId: '6a9e2180c1092c02aa2d6147' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Biomolecules',
      subtopic: 'Monosaccharides (glucose and fructose structures)',
      difficulty: 'Difficult',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'How do $\\alpha$-D-(+)-glucopyranose and $\\beta$-D-(+)-glucopyranose differ in their cyclic hemiacetal structures?',
      options: [
        'They are anomers differing in configuration at the $\\text{C-1}$ (anomeric) carbon',
        'They are enantiomers with opposite configurations at all chiral carbons',
        'They differ in ring size (furanose versus pyranose)',
        'They are epimers differing in configuration at the $\\text{C-4}$ carbon'
      ],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: '$\\alpha$-D-(+)-glucose and $\\beta$-D-(+)-glucose are cyclic six-membered pyranose hemiacetals that differ only in the spatial orientation of the $-\\text{OH}$ group at $\\text{C-1}$ (the anomeric carbon); hence they are anomers.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'jee-mains-SUBTOPIC-Chemistry-structure', position: 22, oldId: '6a9e2180c1092c02aa2d6147' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Biomolecules',
      subtopic: 'Monosaccharides (glucose and fructose structures)',
      difficulty: 'Difficult',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'When D-(+)-glucose is treated with excess phenylhydrazine ($\\text{C}_6\\text{H}_5\\text{NHNH}_2$), it forms glucosazone. Which two monosaccharides also yield the exact same osazone?',
      options: [
        'D-(+)-Mannose and D-(−)-Fructose',
        'D-(+)-Galactose and D-(−)-Ribose',
        'D-(+)-Galactose and D-(+)-Mannose',
        'L-(−)-Glucose and D-(−)-Fructose'
      ],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Osazone formation involves only $\\text{C-1}$ and $\\text{C-2}$ of the monosaccharide, destroying stereochemical differences at $\\text{C-2}$ and between aldose/ketose at $\\text{C-1}/\\text{C-2}$. Since D-glucose, D-mannose (C-2 epimer), and D-fructose (2-ketohexose) have identical configurations at $\\text{C-3}, \\text{C-4}, \\text{C-5}$, all three give the same osazone.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'bitsat-BIO-FULL-07', position: 56, oldId: '6a9e2180c1092c02aa2d6147' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Biomolecules',
      subtopic: 'Monosaccharides (glucose and fructose structures)',
      difficulty: 'Difficult',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Which chemical reaction of D-(+)-glucose proves that it contains five $-\\text{OH}$ groups?',
      options: [
        'Reaction with acetic anhydride to form glucose pentaacetate',
        'Oxidation with bromine water to form gluconic acid',
        'Reduction with $\\text{HI}$ and red phosphorus to form $n$-hexane',
        'Reaction with $\\text{HCN}$ to form a cyanohydrin'
      ],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Acetylation of glucose with acetic anhydride yields a pentaacetate derivative, confirming the presence of five hydroxyl ($-\\text{OH}$) groups attached to different carbon atoms.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'BITSAT-BIO-FULL-07', position: 56, oldId: '6a9e2180c1092c02aa2d6147' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Biomolecules',
      subtopic: 'Monosaccharides (glucose and fructose structures)',
      difficulty: 'Difficult',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Why does D-(−)-fructose, despite being a ketohexose, give a positive Tollens’ test in alkaline medium?',
      options: [
        'It undergoes base-catalyzed Lobry de Bruyn–Alberda van Ekenstein tautomerization via an enediol intermediate to D-glucose and D-mannose',
        'Ketones directly reduce ammoniacal silver nitrate without tautomerization',
        'Its $\\text{C-6}$ primary alcohol group reduces $\\text{Ag}^+$ to metallic silver',
        'It hydrolyzes in water to form formaldehyde'
      ],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'In alkaline medium (such as Tollens’ or Fehling’s reagent), $\\alpha$-hydroxy ketones like D-fructose tautomerize through an enediol intermediate into an equilibrium mixture containing aldoses (D-glucose and D-mannose), which reduce Tollens’ reagent.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },

  // Nucleic acids (2 slots, Difficult)
  {
    slot: { testId: 'neet-SUBTOPIC-Chemistry-nucleic-acids', position: 44, oldId: '6a9e2180c1092c02aa2d613f' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Biomolecules',
      subtopic: 'Nucleic acids',
      difficulty: 'Difficult',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'In a nucleotide, at which carbon positions of the pentose sugar are the nitrogenous base and the phosphate group attached, respectively?',
      options: [
        'Base at $\\text{C-1\'}$ and phosphate at $\\text{C-5\'}$',
        'Base at $\\text{C-5\'}$ and phosphate at $\\text{C-1\'}$',
        'Base at $\\text{C-3\'}$ and phosphate at $\\text{C-2\'}$',
        'Base at $\\text{C-2\'}$ and phosphate at $\\text{C-3\'}$'
      ],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'In a nucleoside, the nitrogenous base is linked to the $\\text{C-1\'}$ position of the pentose sugar via an $N$-glycosidic bond. Phosphorylation at the $\\text{C-5\'}$ hydroxyl group forms a nucleotide.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'jee-mains-CHAPTER-Chemistry-Biomolecules-12-TEST-3', position: 20, oldId: '6a9e2180c1092c02aa2d613f' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Biomolecules',
      subtopic: 'Nucleic acids',
      difficulty: 'Difficult',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Which set consists exclusively of pyrimidine nitrogenous bases found in nucleic acids?',
      options: [
        'Cytosine, Thymine, and Uracil',
        'Adenine, Guanine, and Cytosine',
        'Adenine, Thymine, and Uracil',
        'Guanine, Cytosine, and Thymine'
      ],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Purines (double-ringed bases) are adenine and guanine, whereas pyrimidines (single-ringed bases) are cytosine, thymine (in DNA), and uracil (in RNA).',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },

  // Primary, secondary, tertiary, and quaternary protein structures (4 slots, Difficult)
  {
    slot: { testId: 'neet-SUBTOPIC-Chemistry-structure', position: 8, oldId: '6a9e2180c1092c02aa2d6149' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Biomolecules',
      subtopic: 'Primary, secondary, tertiary, and quaternary protein structures',
      difficulty: 'Difficult',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'During the denaturation of a globular protein by heat or extreme pH, which level of protein structure remains intact?',
      options: ['Primary structure', 'Secondary structure', 'Tertiary structure', 'Quaternary structure'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Denaturation disrupts hydrogen bonds, disulfide bridges, and hydrophobic interactions, unfolding secondary, tertiary, and quaternary structures, while the covalent peptide bonds of the primary structure remain intact.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'jee-mains-SUBTOPIC-Chemistry-structure', position: 24, oldId: '6a9e2180c1092c02aa2d6149' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Biomolecules',
      subtopic: 'Primary, secondary, tertiary, and quaternary protein structures',
      difficulty: 'Difficult',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Which type of bonding primarily stabilizes the $\\alpha$-helix secondary structure of a polypeptide chain?',
      options: [
        'Intramolecular hydrogen bonding between $-\\text{NH}-$ and $-\\text{C}=\\text{O}$ groups of the backbone',
        'Covalent disulfide linkages between cysteine side chains',
        'Ionic salt bridges between acidic and basic side chains',
        'Intermolecular ester linkages between adjacent polypeptide chains'
      ],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'In an $\\alpha$-helix, the polypeptide backbone twists into a right-handed screw stabilized by regular intramolecular hydrogen bonds between the $-\\text{NH}-$ group of one amino acid residue and the $\\text{C}=\\text{O}$ group of the residue four places earlier.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'bitsat-BIO-FULL-13', position: 32, oldId: '6a9e2180c1092c02aa2d6149' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Biomolecules',
      subtopic: 'Primary, secondary, tertiary, and quaternary protein structures',
      difficulty: 'Difficult',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'What defines the quaternary structure of a protein such as hemoglobin?',
      options: [
        'The spatial arrangement of two or more folded polypeptide subunits with respect to each other',
        'The linear sequence of amino acids joined by peptide bonds',
        'The local folding of a single polypeptide into $\\alpha$-helices and $\\beta$-sheets',
        'The formation of a zwitterion at the isoelectric point'
      ],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Quaternary structure refers to the spatial arrangement and assembly of multiple polypeptide chains (subunits), such as the two $\\alpha$ and two $\\beta$ chains in hemoglobin.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'BITSAT-BIO-FULL-13', position: 32, oldId: '6a9e2180c1092c02aa2d6149' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Biomolecules',
      subtopic: 'Primary, secondary, tertiary, and quaternary protein structures',
      difficulty: 'Difficult',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Which amino acid residue tends to disrupt $\\alpha$-helical secondary structures in proteins because its cyclic side chain lacks an amide $\\text{N}-\\text{H}$ hydrogen for hydrogen bonding?',
      options: ['Proline', 'Alanine', 'Leucine', 'Glutamic acid'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Proline has a rigid five-membered pyrrolidine ring involving its amino nitrogen; when incorporated into a peptide bond, it lacks an amide hydrogen to participate in the $\\alpha$-helix hydrogen-bonding network and introduces a kink.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },

  // Proteins (3 slots, Moderate)
  {
    slot: { testId: 'neet-SUBTOPIC-Chemistry-proteins', position: 4, oldId: '6a9e2180c1092c02aa2d613d' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Biomolecules',
      subtopic: 'Proteins',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Which of the following $\\alpha$-amino acids is optically inactive (achiral)?',
      options: ['Glycine', 'Alanine', 'Valine', 'Serine'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Glycine ($\\text{H}_2\\text{N}-\\text{CH}_2-\\text{COOH}$) has two hydrogen atoms attached to the $\\alpha$-carbon, so it has no chiral center and is optically inactive.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'jee-mains-SUBTOPIC-Chemistry-proteins', position: 13, oldId: '6a9e2180c1092c02aa2d613d' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Biomolecules',
      subtopic: 'Proteins',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'In aqueous solution at its isoelectric point ($\text{pI}$), a neutral $\\alpha$-amino acid exists predominantly as:',
      options: [
        'A dipolar zwitterion with zero net electrical charge',
        'A doubly protonated cation ($+2$ charge)',
        'A completely uncharged non-ionic molecule with $-\\text{NH}_2$ and $-\\text{COOH}$',
        'A carboxylate anion with a free $-\\text{NH}_2$ group'
      ],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'At the isoelectric point, the carboxyl group donates a proton to the amino group, forming a dipolar ion (zwitterion, $\\text{H}_3\\text{N}^+-\\text{CHR}-\\text{COO}^-$) that has zero net charge and does not migrate in an electric field.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'neet-SUNDAY-2028-May-14', position: 55, oldId: '6a9e2180c1092c02aa2d613d' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Biomolecules',
      subtopic: 'Proteins',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Which pair of proteins correctly represents a fibrous protein and a globular protein, respectively?',
      options: [
        'Keratin (fibrous) and Insulin (globular)',
        'Albumin (fibrous) and Myosin (globular)',
        'Insulin (fibrous) and Collagen (globular)',
        'Hemoglobin (fibrous) and Keratin (globular)'
      ],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Keratin (present in hair, wool, silk) and myosin are water-insoluble fibrous proteins, whereas insulin and albumin are water-soluble globular proteins.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },

  // Vitamins (2 slots, Moderate)
  {
    slot: { testId: 'neet-SUBTOPIC-Chemistry-vitamins', position: 44, oldId: '6a9e2180c1092c02aa2d6141' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Biomolecules',
      subtopic: 'Vitamins',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Which of the following vitamins is water-soluble and must be supplied regularly in the diet because it is not stored in the body?',
      options: ['Vitamin C (Ascorbic acid)', 'Vitamin A (Retinol)', 'Vitamin D (Calciferol)', 'Vitamin K'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Vitamins B-complex and C are water-soluble and readily excreted in urine (except $\\text{B}_{12}$), whereas vitamins A, D, E, and K are fat-soluble and stored in liver and adipose tissues.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'jee-mains-SUBTOPIC-Chemistry-vitamins', position: 13, oldId: '6a9e2180c1092c02aa2d6141' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Biomolecules',
      subtopic: 'Vitamins',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Deficiency of Vitamin $\\text{B}_{12}$ (cyanocobalamin) primarily leads to which clinical condition?',
      options: ['Pernicious anaemia', 'Scurvy', 'Rickets', 'Xerophthalmia'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Vitamin $\\text{B}_{12}$ deficiency causes pernicious anaemia (deficient RBC formation). Scurvy is caused by Vitamin C deficiency, rickets by Vitamin D deficiency, and xerophthalmia by Vitamin A deficiency.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  }
];

const DUP_IDS_TO_DELETE = [
  '6a9e2180c1092c02aa2d613b',
  '6a9e2180c1092c02aa2d614b',
  '6a9e2180c1092c02aa2d6143',
  '6a9e2180c1092c02aa2d6145',
  '6a9e2180c1092c02aa2d6147',
  '6a9e2180c1092c02aa2d613f',
  '6a9e2180c1092c02aa2d6149',
  '6a9e2180c1092c02aa2d613d',
  '6a9e2180c1092c02aa2d6141'
];

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const qb = db.collection('questionBank');
  const tp = db.collection('testPapers');
  const tpBak = db.collection('backup_pre_biomolecules_audit_repair_20261202_test_mappings');
  const qBak = db.collection('backup_pre_biomolecules_dup_delete_20261202_questions');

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
