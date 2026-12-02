import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient } from 'mongodb';
import { validateQuestionWarnings } from '../src/lib/warningDetector.js';

dotenv.config({ path: '.env.local' });

const SCRATCH_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';

const AR_OPTS = [
  'Both Assertion (A) and Reason (R) are true, and Reason (R) is the correct explanation of Assertion (A).',
  'Both Assertion (A) and Reason (R) are true, but Reason (R) is not the correct explanation of Assertion (A).',
  'Assertion (A) is true, but Reason (R) is false.',
  'Assertion (A) is false, but Reason (R) is true.'
];

export const NEW_21_QUESTIONS = [
  // #1 Jul-19 pos 64: Math | Sets, Relations, and Functions | Difficult | single_choice
  {
    slotNo: 1, testId: 'jee-mains-SUNDAY-2026-Jul-19', pos: 64, oldId: '6a98ffc93f04f6b32d499236',
    subject: 'Mathematics', chapter: 'Sets, Relations, and Functions', subtopic: 'Sets, subsets, power set, and Venn diagrams',
    difficulty: 'Difficult', type: 'single_choice',
    question: 'Let $S = \\{1, 2, 3, \\dots, 120\\}$. How many integers in $S$ are divisible by $4$ or $6$, but NOT divisible by $5$?',
    options: ['$32$', '$36$', '$40$', '$44$'],
    correctAnswer: 0,
    explanation: 'Multiples of $4$ in $S$: $|A| = \\lfloor 120/4 \\rfloor = 30$. Multiples of $6$: $|B| = \\lfloor 120/6 \\rfloor = 20$. Multiples of $\\text{lcm}(4,6)=12$: $|A \\cap B| = \\lfloor 120/12 \\rfloor = 10$. Thus $|A \\cup B| = 30 + 20 - 10 = 40$. Subtracting those also divisible by $5$: multiples of $20$ ($6$), multiples of $30$ ($4$), minus multiples of $60$ ($2$) gives $6 + 4 - 2 = 8$. Hence the required count is $40 - 8 = 32$.'
  },
  // #2 Aug-2 pos 70: Math | Trigonometric Identities | Difficult | MCQ
  {
    slotNo: 2, testId: 'jee-mains-SUNDAY-2026-Aug-2', pos: 70, oldId: '6aa234e7b013bbea9b1e66d9',
    subject: 'Mathematics', chapter: 'Trigonometric Identities', subtopic: 'Trigonometric equations and general solutions',
    difficulty: 'Difficult', type: 'MCQ',
    question: 'The number of solutions of the equation $\\cos 3x + \\cos x - 2\\cos 2x = 0$ in the closed interval $[0, 2\\pi]$ is:',
    options: ['$4$', '$5$', '$6$', '$7$'],
    correctAnswer: 2,
    explanation: 'Using $\\cos 3x + \\cos x = 2\\cos 2x \\cos x$, the equation factors as $2\\cos 2x(\\cos x - 1) = 0$. Either $\\cos x = 1 \\implies x = 0, 2\\pi$ ($2$ solutions), or $\\cos 2x = 0 \\implies 2x = \\frac{\\pi}{2}, \\frac{3\\pi}{2}, \\frac{5\\pi}{2}, \\frac{7\\pi}{2} \\implies x = \\frac{\\pi}{4}, \\frac{3\\pi}{4}, \\frac{5\\pi}{4}, \\frac{7\\pi}{4}$ ($4$ solutions). Total solutions $= 2 + 4 = 6$.'
  },
  // #3 Aug-16 pos 61: Math | Complex Numbers | Difficult | single_choice
  {
    slotNo: 3, testId: 'jee-mains-SUNDAY-2026-Aug-16', pos: 61, oldId: '6a98ffca3f04f6b32d49931e',
    subject: 'Mathematics', chapter: 'Complex Numbers', subtopic: 'Euler\'s form and rotation of complex numbers',
    difficulty: 'Difficult', type: 'single_choice',
    question: 'If $z = \\frac{1 + i\\sqrt{3}}{\\sqrt{3} + i}$, then the value of $z^{12} + z^{-12}$ is:',
    options: ['$0$', '$1$', '$2$', '$-2$'],
    correctAnswer: 2,
    explanation: 'Write numerator and denominator in polar form: $1 + i\\sqrt{3} = 2e^{i\\pi/3}$ and $\\sqrt{3} + i = 2e^{i\\pi/6}$. Therefore $z = e^{i(\\pi/3 - \\pi/6)} = e^{i\\pi/6}$. Raising to the $12$-th power gives $z^{12} = e^{i 2\\pi} = 1$, and $z^{-12} = e^{-i 2\\pi} = 1$. Thus $z^{12} + z^{-12} = 1 + 1 = 2$.'
  },
  // #4 Sep-20 pos 61: Math | Areas | Difficult | MCQ
  {
    slotNo: 4, testId: 'jee-mains-SUNDAY-2026-Sep-20', pos: 61, oldId: '6a98e97f910bb37b0e5587fb',
    subject: 'Mathematics', chapter: 'Areas', subtopic: 'Area between two curves',
    difficulty: 'Difficult', type: 'MCQ',
    question: 'The area of the region enclosed between the parabolas $y = x^2$ and $y = 2x - x^2$ (in square units) is:',
    options: ['$\\frac{1}{6}$', '$\\frac{1}{3}$', '$\\frac{2}{3}$', '$\\frac{4}{3}$'],
    correctAnswer: 1,
    explanation: 'Points of intersection satisfy $x^2 = 2x - x^2 \\implies 2x(x - 1) = 0 \\implies x = 0, 1$. On $[0, 1]$, $2x - x^2 \\ge x^2$. Thus Area $= \\int_{0}^{1} [(2x - x^2) - x^2]\\,dx = \\int_{0}^{1} (2x - 2x^2)\\,dx = \\left[x^2 - \\frac{2x^3}{3}\\right]_{0}^{1} = 1 - \\frac{2}{3} = \\frac{1}{3}$.'
  },
  // #5 Sep-20 pos 62: Math | Areas | Difficult | MCQ
  {
    slotNo: 5, testId: 'jee-mains-SUNDAY-2026-Sep-20', pos: 62, oldId: '6a98e961910bb37b0e5587db',
    subject: 'Mathematics', chapter: 'Areas', subtopic: 'Area under a curve',
    difficulty: 'Difficult', type: 'MCQ',
    question: 'The area bounded by the curve $y = |x - 2|$, the $x$-axis, and the vertical lines $x = 0$ and $x = 5$ (in square units) is:',
    options: ['$6.5$', '$7.5$', '$8.5$', '$9.0$'],
    correctAnswer: 0,
    explanation: 'Split the integral at $x = 2$: $\\int_{0}^{5} |x - 2|\\,dx = \\int_{0}^{2} (2 - x)\\,dx + \\int_{2}^{5} (x - 2)\\,dx$. These represent two right triangles with bases $2$ and $3$ and heights $2$ and $3$ respectively. Total area $= \\frac{1}{2}(2)(2) + \\frac{1}{2}(3)(3) = 2 + 4.5 = 6.5$.'
  },
  // #6 Sep-20 pos 63: Math | Areas | Difficult | MCQ
  {
    slotNo: 6, testId: 'jee-mains-SUNDAY-2026-Sep-20', pos: 63, oldId: '6a98e961910bb37b0e5587e0',
    subject: 'Mathematics', chapter: 'Areas', subtopic: 'Area under a curve',
    difficulty: 'Difficult', type: 'MCQ',
    question: 'The area of the region bounded by the curve $y = \\sin 2x$, the $x$-axis, and the ordinates $x = 0$ and $x = \\frac{\\pi}{2}$ (in square units) is:',
    options: ['$\\frac{1}{2}$', '$1$', '$2$', '$\\pi$'],
    correctAnswer: 1,
    explanation: 'On $[0, \\frac{\\pi}{2}]$, $2x \\in [0, \\pi]$, so $\\sin 2x \\ge 0$. Thus Area $= \\int_{0}^{\\pi/2} \\sin 2x\\,dx = \\left[-\\frac{\\cos 2x}{2}\\right]_{0}^{\\pi/2} = -\\frac{\\cos \\pi - \\cos 0}{2} = -\\frac{-1 - 1}{2} = 1$.'
  },
  // #7 Sep-20 pos 66: Math | Areas | Difficult | MCQ
  {
    slotNo: 7, testId: 'jee-mains-SUNDAY-2026-Sep-20', pos: 66, oldId: '6a98e961910bb37b0e5587df',
    subject: 'Mathematics', chapter: 'Areas', subtopic: 'Area under a curve',
    difficulty: 'Difficult', type: 'MCQ',
    question: 'The area of the region bounded by the parabola $y^2 = 4x$ and the line $x = 4$ (in square units) is:',
    options: ['$\\frac{16}{3}$', '$\\frac{32}{3}$', '$\\frac{64}{3}$', '$32$'],
    correctAnswer: 2,
    explanation: 'By symmetry about the $x$-axis, Area $= 2\\int_{0}^{4} \\sqrt{4x}\\,dx = 4\\int_{0}^{4} x^{1/2}\\,dx = 4\\left[\\frac{2}{3}x^{3/2}\\right]_{0}^{4} = \\frac{8}{3}(4^{3/2}) = \\frac{8}{3}(8) = \\frac{64}{3}$.'
  },
  // #8 Sep-27 pos 69: Math | Permutations & Combinations | Difficult | single_choice
  {
    slotNo: 8, testId: 'jee-mains-SUNDAY-2026-Sep-27', pos: 69, oldId: '6a98ffcd3f04f6b32d4994f3',
    subject: 'Mathematics', chapter: 'Permutations & Combinations', subtopic: 'Permutations of objects not all distinct',
    difficulty: 'Difficult', type: 'single_choice',
    question: 'How many distinct $7$-letter arrangements can be formed using all the letters of the word $\\text{ARRANGE}$ such that the two $\\text{R}$\'s are never together?',
    options: ['$600$', '$900$', '$1260$', '$360$'],
    correctAnswer: 1,
    explanation: 'Total letters in $\\text{ARRANGE}$: $7$ letters with $\\text{A}$ ($2$), $\\text{R}$ ($2$), and $\\text{N, G, E}$ ($1$ each). Total unconstrained arrangements $= \\frac{7!}{2!\\,2!} = \\frac{5040}{4} = 1260$. Treating the two $\\text{R}$\'s as a single block gives $6$ units with $2$ $\\text{A}$\'s, yielding $\\frac{6!}{2!} = 360$ arrangements where the $\\text{R}$\'s are together. Thus arrangements with $\\text{R}$\'s separated $= 1260 - 360 = 900$.'
  },
  // #9 Nov-15 pos 59: Math | 3D Geometry | Easy | MCQ
  {
    slotNo: 9, testId: 'jee-mains-SUNDAY-2026-Nov-15', pos: 59, oldId: '6a98ffd73f04f6b32d499c5a',
    subject: 'Mathematics', chapter: '3D Geometry', subtopic: 'Lines and planes in 3D',
    difficulty: 'Easy', type: 'MCQ',
    question: 'The coordinates of the point where the line $\\frac{x - 1}{2} = \\frac{y + 1}{3} = \\frac{z - 2}{1}$ intersects the plane $x + y + z = 8$ are:',
    options: ['$(3, 2, 3)$', '$(1, -1, 2)$', '$(5, 5, 4)$', '$(2, 1, 5)$'],
    correctAnswer: 0,
    explanation: 'Any point on the line is $(2t + 1, 3t - 1, t + 2)$. Substituting into the plane equation gives $(2t + 1) + (3t - 1) + (t + 2) = 8 \\implies 6t + 2 = 8 \\implies t = 1$. Hence the intersection point is $(3, 2, 3)$.'
  },
  // #10 Dec-6 pos 73: Math | Straight Lines | Easy | numerical
  {
    slotNo: 10, testId: 'jee-mains-SUNDAY-2026-Dec-6', pos: 73, oldId: '6a98ffce3f04f6b32d499636',
    subject: 'Mathematics', chapter: 'Straight Lines', subtopic: 'Family of lines and angular bisectors',
    difficulty: 'Easy', type: 'numerical',
    question: 'For all real values of $k$, the family of lines $(2 + k)x + (1 - 2k)y - (7 + k) = 0$ passes through a fixed point $(x_0, y_0)$. Find the value of $x_0 + y_0$.',
    options: [],
    correctAnswer: 4,
    explanation: 'Group the terms in $k$: $(2x + y - 7) + k(x - 2y - 1) = 0$. The fixed point satisfies $2x + y = 7$ and $x - 2y = 1$. Multiplying the first by $2$ and adding gives $5x = 15 \\implies x_0 = 3$, and then $y_0 = 7 - 2(3) = 1$. Thus $x_0 + y_0 = 3 + 1 = 4$.'
  },
  // #11 Dec-6 pos 75: Math | Straight Lines | Easy | single_choice
  {
    slotNo: 11, testId: 'jee-mains-SUNDAY-2026-Dec-6', pos: 75, oldId: '6a98ffce3f04f6b32d499607',
    subject: 'Mathematics', chapter: 'Straight Lines', subtopic: 'Concurrent lines',
    difficulty: 'Easy', type: 'single_choice',
    question: 'If the three lines $x - y = 1$, $2x + y = 5$, and $ax + 3y = 11$ are concurrent, then the value of $a$ is:',
    options: ['$2$', '$3$', '$4$', '$5$'],
    correctAnswer: 2,
    explanation: 'Solving $x - y = 1$ and $2x + y = 5$ by addition gives $3x = 6 \\implies x = 2$, and $y = 2 - 1 = 1$. Since the third line passes through $(2, 1)$, we have $a(2) + 3(1) = 11 \\implies 2a = 8 \\implies a = 4$.'
  },
  // #12 Dec-13 pos 12: Physics | Electrostatics | Difficult | MCQ
  {
    slotNo: 12, testId: 'jee-mains-SUNDAY-2026-Dec-13', pos: 12, oldId: '6a98e46c910bb37b0e558007',
    subject: 'Physics', chapter: 'Electrostatics', subtopic: 'Gauss\'s law and electric field',
    difficulty: 'Difficult', type: 'MCQ',
    question: 'A solid non-conducting sphere of radius $R$ carries a non-uniform volume charge density $\\rho(r) = \\rho_0 \\frac{r}{R}$, where $\\rho_0$ is a positive constant and $r$ is the distance from the centre. The magnitude of the electric field at a point $r = \\frac{R}{2}$ inside the sphere is:',
    options: ['$\\frac{\\rho_0 R}{16\\varepsilon_0}$', '$\\frac{\\rho_0 R}{8\\varepsilon_0}$', '$\\frac{\\rho_0 R}{4\\varepsilon_0}$', '$\\frac{\\rho_0 R}{12\\varepsilon_0}$'],
    correctAnswer: 0,
    explanation: 'By Gauss\'s law, $E(r)\\cdot 4\\pi r^2 = \\frac{q_{\\text{enc}}}{\\varepsilon_0}$. Here $q_{\\text{enc}} = \\int_{0}^{r} \\rho_0 \\frac{r\'}{R} (4\\pi r\'^2\\,dr\') = \\frac{\\pi \\rho_0 r^4}{R}$. Thus $E(r) = \\frac{\\rho_0 r^2}{4\\varepsilon_0 R}$. At $r = \\frac{R}{2}$, $E = \\frac{\\rho_0 (R/2)^2}{4\\varepsilon_0 R} = \\frac{\\rho_0 R}{16\\varepsilon_0}$.'
  },
  // #13 Jan-17 pos 68: Math | 3D Geometry | Difficult | MCQ
  {
    slotNo: 13, testId: 'jee-mains-SUNDAY-2027-Jan-17', pos: 68, oldId: '6aa234f4b013bbea9b1e67cf',
    subject: 'Mathematics', chapter: '3D Geometry', subtopic: 'Shortest distance between two skew lines',
    difficulty: 'Difficult', type: 'MCQ',
    question: 'The shortest distance between the skew lines $\\vec{r} = (\\hat{i} + 2\\hat{j} + 3\\hat{k}) + \\lambda(\\hat{i} - 3\\hat{j} + 2\\hat{k})$ and $\\vec{r} = (4\\hat{i} + 5\\hat{j} + 6\\hat{k}) + \\mu(2\\hat{i} + 3\\hat{j} + \\hat{k})$ is:',
    options: ['$\\frac{3}{\\sqrt{19}}$', '$\\frac{6}{\\sqrt{19}}$', '$\\frac{9}{\\sqrt{19}}$', '$\\frac{12}{\\sqrt{19}}$'],
    correctAnswer: 0,
    explanation: 'Here $\\vec{a}_2 - \\vec{a}_1 = 3\\hat{i} + 3\\hat{j} + 3\\hat{k}$, $\\vec{b}_1 = (1, -3, 2)$, and $\\vec{b}_2 = (2, 3, 1)$. Then $\\vec{b}_1 \\times \\vec{b}_2 = (-9, 3, 9) = 3(-3, 1, 3)$, whose magnitude is $3\\sqrt{9 + 1 + 9} = 3\\sqrt{19}$. Now $|(\\vec{a}_2 - \\vec{a}_1) \\cdot (\\vec{b}_1 \\times \\vec{b}_2)| = |3(-9) + 3(3) + 3(9)| = 9$. Hence shortest distance $= \\frac{9}{3\\sqrt{19}} = \\frac{3}{\\sqrt{19}}$.'
  },
  // #14 Jan-24 pos 19: Physics | Electrostatics | Difficult | MCQ
  {
    slotNo: 14, testId: 'jee-mains-SUNDAY-2027-Jan-24', pos: 19, oldId: '6a98e46c910bb37b0e558007',
    subject: 'Physics', chapter: 'Electrostatics', subtopic: 'Electric potential and capacitance',
    difficulty: 'Difficult', type: 'MCQ',
    question: 'Two concentric thin spherical conducting shells of radii $a$ and $b$ ($b > a$) carry charges $Q$ and $-2Q$ respectively. The potential difference $V_a - V_b$ between the inner and outer shells is:',
    options: ['$\\frac{Q}{4\\pi\\varepsilon_0}\\left(\\frac{1}{a} - \\frac{1}{b}\\right)$', '$\\frac{2Q}{4\\pi\\varepsilon_0}\\left(\\frac{1}{a} - \\frac{1}{b}\\right)$', '$-\\frac{Q}{4\\pi\\varepsilon_0}\\left(\\frac{1}{a} - \\frac{1}{b}\\right)$', '$\\frac{Q}{4\\pi\\varepsilon_0 b}$'],
    correctAnswer: 0,
    explanation: 'The potential on the inner shell is $V_a = \\frac{1}{4\\pi\\varepsilon_0}\\left(\\frac{Q}{a} - \\frac{2Q}{b}\\right)$, and on the outer shell is $V_b = \\frac{1}{4\\pi\\varepsilon_0}\\left(\\frac{Q}{b} - \\frac{2Q}{b}\\right) = -\\frac{Q}{4\\pi\\varepsilon_0 b}$. Subtracting gives $V_a - V_b = \\frac{Q}{4\\pi\\varepsilon_0}\\left(\\frac{1}{a} - \\frac{1}{b}\\right)$.'
  },
  // #15 Jan-31 pos 58: Math | 3D Geometry | Medium | MCQ
  {
    slotNo: 15, testId: 'jee-mains-SUNDAY-2027-Jan-31', pos: 58, oldId: '6a98ffd73f04f6b32d499c39',
    subject: 'Mathematics', chapter: '3D Geometry', subtopic: 'Direction cosines and direction ratios',
    difficulty: 'Medium', type: 'MCQ',
    question: 'A line makes equal acute angles $\\alpha$ with the positive coordinate axes. If the projection of a line segment of length $6\\sqrt{3}$ along this line onto the $x$-axis is $p$, then $p$ equals:',
    options: ['$3$', '$6$', '$3\\sqrt{3}$', '$6\\sqrt{3}$'],
    correctAnswer: 1,
    explanation: 'Since the line makes equal angles $\\alpha$ with the three axes, $3\\cos^2\\alpha = 1 \\implies \\cos\\alpha = \\frac{1}{\\sqrt{3}}$ (acute angle). The projection on the $x$-axis is $p = L\\cos\\alpha = 6\\sqrt{3} \\times \\frac{1}{\\sqrt{3}} = 6$.'
  },
  // #16 Jan-31 pos 71: Math | 3D Geometry | Medium | ASSERTION_REASON
  {
    slotNo: 16, testId: 'jee-mains-SUNDAY-2027-Jan-31', pos: 71, oldId: '6a9e27b8d22f5162baf187e3',
    subject: 'Mathematics', chapter: '3D Geometry', subtopic: 'Perpendicularity and angles in 3D',
    difficulty: 'Medium', type: 'ASSERTION_REASON',
    question: 'Given below are two statements: one is labelled as Assertion (A) and the other is labelled as Reason (R).\nAssertion (A): The lines $\\frac{x - 1}{2} = \\frac{y - 2}{-3} = \\frac{z + 1}{4}$ and $\\frac{x + 2}{3} = \\frac{y - 1}{2} = \\frac{z - 3}{0}$ are perpendicular to each other.\nReason (R): Two lines with direction ratios $(a_1, b_1, c_1)$ and $(a_2, b_2, c_2)$ are perpendicular if and only if $a_1a_2 + b_1b_2 + c_1c_2 = 0$.\nIn the light of the above statements, choose the most appropriate answer from the options given below:',
    options: AR_OPTS,
    correctAnswer: 0,
    explanation: 'The direction ratios are $(2, -3, 4)$ and $(3, 2, 0)$. Their dot product is $2(3) + (-3)(2) + 4(0) = 6 - 6 + 0 = 0$, so the lines are perpendicular. Both Assertion (A) and Reason (R) are true, and Reason (R) is the correct explanation of Assertion (A).'
  },
  // #17 Feb-7 pos 15: Physics | Electrostatics | Difficult | MCQ
  {
    slotNo: 17, testId: 'jee-mains-SUNDAY-2027-Feb-7', pos: 15, oldId: '6a98e46c910bb37b0e558007',
    subject: 'Physics', chapter: 'Electrostatics', subtopic: 'Electric dipole in uniform field',
    difficulty: 'Difficult', type: 'MCQ',
    question: 'An electric dipole of dipole moment $p$ is placed in a uniform electric field $E$ at an angle of $60^\\circ$ with the field. The work done by an external agent in slowly rotating the dipole from $\\theta_1 = 60^\\circ$ to $\\theta_2 = 180^\\circ$ is:',
    options: ['$\\frac{1}{2}pE$', '$pE$', '$\\frac{3}{2}pE$', '$2pE$'],
    correctAnswer: 2,
    explanation: 'The potential energy of a dipole in a uniform electric field is $U(\\theta) = -pE\\cos\\theta$. Work done by the external agent is $W = U(180^\\circ) - U(60^\\circ) = (-pE\\cos 180^\\circ) - (-pE\\cos 60^\\circ) = pE - \\left(-\\frac{1}{2}pE\\right) = \\frac{3}{2}pE$.'
  },
  // #18 Feb-21 pos 15: Physics | Electrostatics | Difficult | MCQ
  {
    slotNo: 18, testId: 'jee-mains-SUNDAY-2027-Feb-21', pos: 15, oldId: '6a98e46c910bb37b0e558007',
    subject: 'Physics', chapter: 'Electrostatics', subtopic: 'Electrostatic potential energy of system of charges',
    difficulty: 'Difficult', type: 'MCQ',
    question: 'Three point charges $+q$, $+q$, and $-2q$ are placed at the vertices of an equilateral triangle of side $a$. The total electrostatic potential energy of the system is:',
    options: ['$-\\frac{3q^2}{4\\pi\\varepsilon_0 a}$', '$\\frac{3q^2}{4\\pi\\varepsilon_0 a}$', '$-\\frac{q^2}{4\\pi\\varepsilon_0 a}$', '$0$'],
    correctAnswer: 0,
    explanation: 'Summing over all three pairs: $U = \\frac{1}{4\\pi\\varepsilon_0 a}[(+q)(+q) + (+q)(-2q) + (+q)(-2q)] = \\frac{q^2}{4\\pi\\varepsilon_0 a}(1 - 2 - 2) = -\\frac{3q^2}{4\\pi\\varepsilon_0 a}$.'
  },
  // #19 Apr-11 pos 71: Math | Trigonometric Identities | Easy | MCQ
  {
    slotNo: 19, testId: 'jee-mains-SUNDAY-2027-Apr-11', pos: 71, oldId: '6a98ffd03f04f6b32d499788',
    subject: 'Mathematics', chapter: 'Trigonometric Identities', subtopic: 'Multiple and sub-multiple angles',
    difficulty: 'Easy', type: 'MCQ',
    question: 'If $\\sin\\theta + \\cos\\theta = \\frac{1}{2}$, then the value of $\\sin 2\\theta$ is:',
    options: ['$-\\frac{3}{4}$', '$\\frac{3}{4}$', '$-\\frac{1}{4}$', '$\\frac{1}{4}$'],
    correctAnswer: 0,
    explanation: 'Squaring both sides of $\\sin\\theta + \\cos\\theta = \\frac{1}{2}$ gives $\\sin^2\\theta + \\cos^2\\theta + 2\\sin\\theta\\cos\\theta = \\frac{1}{4} \\implies 1 + \\sin 2\\theta = \\frac{1}{4} \\implies \\sin 2\\theta = -\\frac{3}{4}$.'
  },
  // #20 May-16 pos 43: Chemistry | Solutions | Difficult | MCQ
  {
    slotNo: 20, testId: 'jee-mains-SUNDAY-2027-May-16', pos: 43, oldId: '6a98faa9b89acd4c6047d2d2',
    subject: 'Chemistry', chapter: 'Solutions', subtopic: 'Colligative properties and van \'t Hoff factor',
    difficulty: 'Difficult', type: 'MCQ',
    question: 'A $0.2\\text{ molal}$ aqueous solution of a weak monobasic acid $\\text{HA}$ freezes at $-0.465\\,^\\circ\\text{C}$. Given $K_f(\\text{H}_2\\text{O}) = 1.86\\text{ K}\\cdot\\text{kg}\\cdot\\text{mol}^{-1}$, the percentage dissociation of the acid is:',
    options: ['$15\\%$', '$25\\%$', '$35\\%$', '$50\\%$'],
    correctAnswer: 1,
    explanation: 'Depression in freezing point $\\Delta T_f = i K_f m \\implies 0.465 = i \\times 1.86 \\times 0.2 \\implies i = \\frac{0.465}{0.372} = 1.25$. For a weak monobasic acid $\\text{HA} \\rightleftharpoons \\text{H}^+ + \\text{A}^-$, $i = 1 + \\alpha \\implies \\alpha = 1.25 - 1 = 0.25$, or $25\\%$.'
  },
  // #21 May-23 pos 42: Chemistry | Atomic Structure | Difficult | MCQ
  {
    slotNo: 21, testId: 'jee-mains-SUNDAY-2027-May-23', pos: 42, oldId: '6a98ffb83f04f6b32d498502',
    subject: 'Chemistry', chapter: 'Atomic Structure', subtopic: 'de Broglie wavelength and photoelectric effect',
    difficulty: 'Difficult', type: 'MCQ',
    question: 'An electron in a hydrogen atom transitions from the $n = 4$ state to the $n = 2$ state. The wavenumber of the emitted photon (in terms of Rydberg constant $R_H$) is:',
    options: ['$\\frac{3R_H}{16}$', '$\\frac{5R_H}{16}$', '$\\frac{3R_H}{4}$', '$\\frac{15R_H}{16}$'],
    correctAnswer: 0,
    explanation: 'By the Rydberg formula for hydrogen ($Z = 1$), $\\bar{\\nu} = R_H \\left(\\frac{1}{n_1^2} - \\frac{1}{n_2^2}\\right) = R_H \\left(\\frac{1}{2^2} - \\frac{1}{4^2}\\right) = R_H \\left(\\frac{1}{4} - \\frac{1}{16}\\right) = \\frac{3R_H}{16}$.'
  }
];

function normText(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

async function main() {
  if (NEW_21_QUESTIONS.length !== 21) throw new Error(`Expected 21 questions, got ${NEW_21_QUESTIONS.length}`);

  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const existing = await db.collection('questionBank').find({
    subject: { $in: ['Physics', 'Chemistry', 'Mathematics'] },
    isActive: { $ne: false }
  }).project({ question: 1, questionText: 1 }).toArray();
  const existingNorms = new Set(existing.map((d) => normText(d.questionText || d.question)));

  const seenNorms = new Set();
  const verified = [];

  for (const item of NEW_21_QUESTIONS) {
    const nt = normText(item.question);
    if (seenNorms.has(nt)) throw new Error(`Internal duplicate at slot #${item.slotNo}`);
    if (existingNorms.has(nt)) throw new Error(`DB duplicate at slot #${item.slotNo}`);
    seenNorms.add(nt);

    const isNum = item.type === 'numerical';
    if (!isNum) {
      if (!Array.isArray(item.options) || item.options.length !== 4) throw new Error(`Bad options at #${item.slotNo}`);
      if (new Set(item.options.map((o) => o.trim())).size < 4) throw new Error(`Dup options at #${item.slotNo}`);
      if (!Number.isInteger(item.correctAnswer) || item.correctAnswer < 0 || item.correctAnswer > 3) throw new Error(`Bad ans at #${item.slotNo}`);
    } else {
      if (typeof item.correctAnswer !== 'number' || Number.isNaN(item.correctAnswer)) throw new Error(`Bad num ans at #${item.slotNo}`);
    }

    const warnings = validateQuestionWarnings(item, { testId: item.testId, position: item.pos });
    if (warnings.length > 0) throw new Error(`Detector warnings at #${item.slotNo}: ${JSON.stringify(warnings)}`);

    verified.push({
      ...item,
      commercialId: `JEE-MAIN-REP-20261202-${String(item.slotNo).padStart(2, '0')}`,
      examType: 'jee-mains',
      exam: 'JEE Main',
      isActive: true,
      status: 'published',
      source: 'Self-Verified JEE Main 2026-12-02 Replacement',
      ...(isNum ? { numericalAnswer: item.correctAnswer } : { correctOption: ['a', 'b', 'c', 'd'][item.correctAnswer] })
    });
  }

  console.log(`Verified all ${verified.length}/21 brand-new questions with 0 warnings and 0 duplicates.`);
  fs.writeFileSync(`${SCRATCH_DIR}/jee_mains_21_verified_new.json`, JSON.stringify(verified, null, 2));
  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
