// Canonical Master Mathematics Taxonomy (21 Chapters)
// Supports independent examination frameworks: NCERT, JEE_MAIN, BITSAT (NEET = NOT_APPLICABLE)

export const MATH_SYLLABUS_VERSIONS = {
  NCERT: 'NCERT Class 11 & 12 (2024-25)',
  NEET: 'NOT_APPLICABLE',
  JEE_MAIN: 'NTA JEE Main 2027',
  BITSAT: 'BITSAT 2026-27',
};

export const CANONICAL_MATHEMATICS_CHAPTERS = [
  // A. ALGEBRA
  {
    order: 1,
    chapter: 'Sets, Relations, and Functions',
    branch: 'Algebra',
    classLevel: 'Class 11 & 12',
    aliases: ['Sets, Relations, and Functions', 'Sets, Relations and Functions'],
    applicability: { NCERT: true, NEET: 'NOT_APPLICABLE', JEE_MAIN: true, BITSAT: true },
    subtopics: [
      'Sets, Subsets, Power Set and Venn Diagrams',
      'Set Operations',
      'Types of Relations (Reflexive, Symmetric, Transitive, Equivalence)',
      'Functions (Domain, Codomain and Range)',
      'Types of Functions and Inverse of a Function',
      'Even, Odd and Periodic Functions',
      'Logarithmic, Exponential, Modulus and Greatest Integer Functions',
    ],
  },
  {
    order: 2,
    chapter: 'Complex Numbers',
    branch: 'Algebra',
    classLevel: 'Class 11',
    aliases: ['Complex Numbers'],
    applicability: { NCERT: true, NEET: 'NOT_APPLICABLE', JEE_MAIN: true, BITSAT: true },
    subtopics: [
      'Algebra of Complex Numbers and Conjugates',
      'Argand Plane, Modulus and Argument',
      'Euler Form and Rotation of Complex Numbers',
      'Square Roots and Triangle Inequality',
      'Cube Roots and nth Roots of Unity (De Moivre Theorem)',
      'Geometry in Complex Plane',
    ],
  },
  {
    order: 3,
    chapter: 'Quadratic Equations',
    branch: 'Algebra',
    classLevel: 'Class 11',
    aliases: ['Quadratic Equations'],
    applicability: { NCERT: true, NEET: 'NOT_APPLICABLE', JEE_MAIN: true, BITSAT: true },
    subtopics: [
      'Discriminant and Nature of Roots',
      'Sum and Product of Roots (Symmetric Functions)',
      'Common Roots and Transformation of Equations',
      'Location of Roots',
      'Maximum, Minimum Values and Quadratic Inequalities',
      'Roots of Polynomials, Identity vs Equation and Descartes Rule of Signs',
    ],
  },
  {
    order: 4,
    chapter: 'Sequences and Series',
    branch: 'Algebra',
    classLevel: 'Class 11',
    aliases: ['Sequences and Series', 'Sequences & Series'],
    applicability: { NCERT: true, NEET: 'NOT_APPLICABLE', JEE_MAIN: true, BITSAT: true },
    subtopics: [
      'Arithmetic Progression (AP)',
      'Geometric Progression (GP) and Infinite Geometric Series',
      'Harmonic Progression (HP) and Harmonic Mean',
      'AM, GM, HM Insertion and Inequalities',
      'Arithmetico-Geometric Progression (AGP)',
      'Special Series and Method of Differences',
    ],
  },
  {
    order: 5,
    chapter: 'Permutations and Combinations',
    branch: 'Algebra',
    classLevel: 'Class 11',
    aliases: ['Permutations and Combinations', 'Permutations & Combinations'],
    applicability: { NCERT: true, NEET: 'NOT_APPLICABLE', JEE_MAIN: true, BITSAT: true },
    subtopics: [
      'Fundamental Principles and Linear Permutations',
      'Permutations of Objects Not All Distinct and Circular Permutations',
      'Combinations and Geometrical Applications of P&C',
      'Division into Groups and Distribution Problems',
      'Derangements and Grid Problems',
      'Number/Sum of Divisors and Exponent of Prime in Factorials',
    ],
  },
  {
    order: 6,
    chapter: 'Binomial Theorem',
    branch: 'Algebra',
    classLevel: 'Class 11',
    aliases: ['Binomial Theorem'],
    applicability: { NCERT: true, NEET: 'NOT_APPLICABLE', JEE_MAIN: true, BITSAT: true },
    subtopics: [
      'General Term, Middle Term and Greatest Term',
      'Coefficient Estimation and Multinomial Theorem',
      'Binomial Identities and Sum of Coefficients',
      'Divisibility and Remainder Problems',
    ],
  },
  {
    order: 7,
    chapter: 'Matrices and Determinants',
    branch: 'Algebra',
    classLevel: 'Class 12',
    aliases: ['Matrices and Determinants', 'Matrices & Determinants'],
    applicability: { NCERT: true, NEET: 'NOT_APPLICABLE', JEE_MAIN: true, BITSAT: true },
    subtopics: [
      'Types of Matrices (Symmetric, Skew-Symmetric, Orthogonal)',
      'Matrix Multiplication, Transpose and Trace',
      'Determinant Properties, Area of Triangle and Collinearity',
      'Adjoint and Inverse of a Matrix',
      'System of Linear Equations (Consistency, Rank, Solution and Cramer Rule)',
      'Cayley-Hamilton Theorem and Characteristic Equation',
    ],
  },

  // B. TRIGONOMETRY
  {
    order: 8,
    chapter: 'Trigonometric Identities',
    branch: 'Trigonometry',
    classLevel: 'Class 11',
    aliases: ['Trigonometric Identities'],
    applicability: { NCERT: true, NEET: 'NOT_APPLICABLE', JEE_MAIN: true, BITSAT: true },
    subtopics: [
      'Trigonometric Ratios, Fundamental Identities and Allied Angles',
      'Compound Angles, Multiple/Submultiple Angles and Sum/Product Formulas',
      'Maximum and Minimum Values of Trigonometric Expressions',
      'Trigonometric Equations and General Solutions',
      'Conditional Identities and Trigonometric Series',
      'Sine Rule, Cosine Rule and Heights & Distances',
    ],
  },
  {
    order: 9,
    chapter: 'Inverse Trigonometric Functions',
    branch: 'Trigonometry',
    classLevel: 'Class 12',
    aliases: ['Inverse Trigonometric Functions'],
    applicability: { NCERT: true, NEET: 'NOT_APPLICABLE', JEE_MAIN: true, BITSAT: true },
    subtopics: [
      'Domain, Range, Graphs and Principal Values',
      'Properties and Inter-Conversion of Inverse Trigonometric Functions',
      'Sum and Difference Formulas',
      'Equations Involving Inverse Trigonometric Functions',
    ],
  },

  // C. COORDINATE GEOMETRY
  {
    order: 10,
    chapter: 'Straight Lines',
    branch: 'Coordinate Geometry',
    classLevel: 'Class 11',
    aliases: ['Straight Lines'],
    applicability: { NCERT: true, NEET: 'NOT_APPLICABLE', JEE_MAIN: true, BITSAT: true },
    subtopics: [
      'Cartesian and Polar Coordinate Systems, Distance and Section Formulas',
      'Area of Triangle, Locus, Shifting of Origin and Rotation of Axes',
      'Equations of Straight Lines (Slope, Intercept and Normal Forms)',
      'Angle Between Lines, Perpendicular Distance and Distance Between Parallel Lines',
      'Concurrent Lines, Family of Lines and Angular Bisectors',
      'Centers of Triangle (Centroid, Orthocenter, Circumcenter, Incenter)',
      'Pair of Straight Lines',
    ],
  },
  {
    order: 11,
    chapter: 'Circles',
    branch: 'Coordinate Geometry',
    classLevel: 'Class 11',
    aliases: ['Circles'],
    applicability: { NCERT: true, NEET: 'NOT_APPLICABLE', JEE_MAIN: true, BITSAT: true },
    subtopics: [
      'Standard, General, Parametric Equations and Circle Through Three Points',
      'Position of Point/Line, Chord of Contact, Midpoint Chord and Director Circle',
      'Tangents and Normals, Condition of Tangency, Pair and Length of Tangents',
      'Intersection of Two Circles, Common Tangents, Radical Axis and Family of Circles',
    ],
  },
  {
    order: 12,
    chapter: 'Conic Sections',
    branch: 'Coordinate Geometry',
    classLevel: 'Class 11',
    aliases: ['Conic Sections', 'Conic Sections (Parabola, Ellipse, Hyperbola)'],
    applicability: { NCERT: true, NEET: 'NOT_APPLICABLE', JEE_MAIN: true, BITSAT: true },
    subtopics: [
      'Focus, Directrix and Eccentricity of Conics',
      'Parabola (Standard Forms and Properties)',
      'Ellipse (Standard Forms and Properties)',
      'Hyperbola (Standard Forms, Rectangular Hyperbola and Asymptotes)',
      'Parametric Equations, Tangents, Normals and Condition of Tangency',
      'Chord of Contact and Chord with Given Midpoint',
    ],
  },

  // D. CALCULUS
  {
    order: 13,
    chapter: 'Limits, Continuity and Differentiability',
    branch: 'Calculus',
    classLevel: 'Class 11 & 12',
    aliases: ['Limits, Continuity and Differentiability', 'Limits, Continuity & Differentiability'],
    applicability: { NCERT: true, NEET: 'NOT_APPLICABLE', JEE_MAIN: true, BITSAT: true },
    subtopics: [
      'Standard Limits, Indeterminate Forms, L Hospital Rule, Series Expansion and Sandwich Theorem',
      'Continuity',
      'Differentiability',
      'Differentiation Rules (Implicit, Parametric, Logarithmic, Inverse and Higher-Order)',
    ],
  },
  {
    order: 14,
    chapter: 'Application of Derivatives',
    branch: 'Calculus',
    classLevel: 'Class 12',
    aliases: ['Application of Derivatives'],
    applicability: { NCERT: true, NEET: 'NOT_APPLICABLE', JEE_MAIN: true, BITSAT: true },
    subtopics: [
      'Rate of Change',
      'Increasing/Decreasing Functions and Monotonicity',
      'Maxima, Minima, Optimization, Concavity and Points of Inflection',
      'Tangents and Normals, Angle of Intersection and Orthogonal Curves',
      'Rolle Theorem and Lagrange Mean Value Theorem',
    ],
  },
  {
    order: 15,
    chapter: 'Integrals',
    branch: 'Calculus',
    classLevel: 'Class 12',
    aliases: ['Integrals'],
    applicability: { NCERT: true, NEET: 'NOT_APPLICABLE', JEE_MAIN: true, BITSAT: true },
    subtopics: [
      'Indefinite Integration (Substitution, Parts, Partial Fractions, Algebraic/Trigonometric/Irrational)',
      'Definite Integrals and Their Properties (Fundamental Theorem of Calculus)',
      'Leibniz Rule and Definite Integral as Limit of a Sum',
      'Wallis Formula and Reduction Formulas',
    ],
  },
  {
    order: 16,
    chapter: 'Areas',
    branch: 'Calculus',
    classLevel: 'Class 12',
    aliases: ['Areas'],
    applicability: { NCERT: true, NEET: 'NOT_APPLICABLE', JEE_MAIN: true, BITSAT: true },
    subtopics: [
      'Area Under a Curve (Horizontal Strips and x = f(y))',
      'Area Between Two Curves (Lines, Parabolas, Circles)',
      'Symmetrical Areas and Piecewise Integration',
    ],
  },
  {
    order: 17,
    chapter: 'Differential Equations',
    branch: 'Calculus',
    classLevel: 'Class 12',
    aliases: ['Differential Equations'],
    applicability: { NCERT: true, NEET: 'NOT_APPLICABLE', JEE_MAIN: true, BITSAT: true },
    subtopics: [
      'Order, Degree and Formation of Differential Equations',
      'Variable Separable Method',
      'Homogeneous Differential Equations',
      'Linear, Exact and Bernoulli Differential Equations (Integrating Factors)',
      'Geometrical, Physical Applications and Orthogonal Trajectories',
    ],
  },

  // E. VECTORS, 3D GEOMETRY, STATISTICS AND PROBABILITY
  {
    order: 18,
    chapter: 'Vectors',
    branch: 'Vectors, 3D & Probability',
    classLevel: 'Class 12',
    aliases: ['Vectors'],
    applicability: { NCERT: true, NEET: 'NOT_APPLICABLE', JEE_MAIN: true, BITSAT: true },
    subtopics: [
      'Position Vectors, Vector Addition and Unit Vectors',
      'Section Formula and Linear Combinations (Collinearity and Coplanarity)',
      'Scalar (Dot) Product and Projection of Vectors',
      'Vector (Cross) Product and Geometrical Applications',
      'Scalar and Vector Triple Products',
    ],
  },
  {
    order: 19,
    chapter: '3D Geometry',
    branch: 'Vectors, 3D & Probability',
    classLevel: 'Class 12',
    aliases: ['3D Geometry'],
    applicability: { NCERT: true, NEET: 'NOT_APPLICABLE', JEE_MAIN: true, BITSAT: true },
    subtopics: [
      'Direction Cosines and Direction Ratios',
      'Vector and Cartesian Equations of Lines in Space',
      'Angle Between Lines, Distance Between Parallel and Skew Lines (Foot/Image of Point)',
      'Planes: Equation of a Plane, Angle, Distance from Point and Intersection of Planes',
    ],
  },
  {
    order: 20,
    chapter: 'Statistics',
    branch: 'Vectors, 3D & Probability',
    classLevel: 'Class 11',
    aliases: ['Statistics'],
    applicability: { NCERT: true, NEET: 'NOT_APPLICABLE', JEE_MAIN: true, BITSAT: true },
    subtopics: [
      'Mean, Median and Mode',
      'Mean Deviation',
      'Variance and Standard Deviation',
      'Grouped Frequency Distributions and Coefficient of Variation',
      'Change of Origin/Scale, Combined Mean and Combined Variance',
    ],
  },
  {
    order: 21,
    chapter: 'Probability',
    branch: 'Vectors, 3D & Probability',
    classLevel: 'Class 11 & 12',
    aliases: ['Probability'],
    applicability: { NCERT: true, NEET: 'NOT_APPLICABLE', JEE_MAIN: true, BITSAT: true },
    subtopics: [
      'Classical Definition, Algebra of Events, Odds and Addition Theorem',
      'Conditional Probability, Multiplication Theorem and Independent Events',
      'Total Probability Theorem and Bayes Theorem',
      'Probability Distribution, Random Variables, Expectation and Variance',
      'Bernoulli Trials, Binomial Distribution and Geometric Probability',
    ],
  },
];

export const MATH_CHAPTER_BY_ALIAS = new Map();
for (const entry of CANONICAL_MATHEMATICS_CHAPTERS) {
  MATH_CHAPTER_BY_ALIAS.set(entry.chapter.toLowerCase(), entry);
  for (const alias of entry.aliases) {
    MATH_CHAPTER_BY_ALIAS.set(alias.toLowerCase(), entry);
  }
}

export function resolveCanonicalMathChapter(rawChapter) {
  if (!rawChapter) return null;
  return MATH_CHAPTER_BY_ALIAS.get(rawChapter.trim().toLowerCase()) || null;
}
