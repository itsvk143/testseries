// PollTest.in — Five-Level Question Difficulty Classification Engine (v2.0)
// Pure ES module. ZERO database writes, ZERO side effects.
//
// Formula (full precision during calculation; round ONLY for reporting):
//   D = 0.25*C + 0.25*R + 0.20*A + 0.15*M + 0.10*I + 0.05*P
// Boundaries:
//   1.00 - <1.80  => Level 1 (Easy)
//   1.80 - <2.60  => Level 2 (Moderate)
//   2.60 - <3.40  => Level 3 (Difficult)
//   3.40 - <4.20  => Level 4 (Very Difficult)
//   4.20 -  5.00  => Level 5 (Extremely Difficult)

export const ENGINE_VERSION = 'FIVE_LEVEL_ENGINE_V2';

export const WEIGHTS = Object.freeze({
    C: 0.25, // Conceptual depth
    R: 0.25, // Reasoning complexity
    A: 0.20, // Application and novelty
    M: 0.15, // Calculation and analytical burden
    I: 0.10, // Concept integration
    P: 0.05, // Precision and interpretation
});

export const LEVEL_LABELS = Object.freeze({
    1: 'Easy',
    2: 'Moderate',
    3: 'Difficult',
    4: 'Very Difficult',
    5: 'Extremely Difficult',
});

export const SUPPORTED_SUBJECT_PROFILES = Object.freeze([
    'Physics',
    'Physical Chemistry',
    'Organic Chemistry',
    'Inorganic Chemistry',
    'Botany',
    'Zoology',
    'Mathematics',
    'Logical Reasoning',
    'English Proficiency',
]);

function clamp(v, lo = 1, hi = 5) {
    return Math.max(lo, Math.min(hi, v));
}

function round(v, dp = 3) {
    const f = Math.pow(10, dp);
    return Math.round(v * f) / f;
}

export function computeWeightedScore(dims) {
    // Full IEEE-754 precision during calculation — never round intermediate values!
    return (
        WEIGHTS.C * dims.C +
        WEIGHTS.R * dims.R +
        WEIGHTS.A * dims.A +
        WEIGHTS.M * dims.M +
        WEIGHTS.I * dims.I +
        WEIGHTS.P * dims.P
    );
}

export function scoreToLevel(d) {
    if (d >= 4.2) return 5;
    if (d >= 3.4) return 4;
    if (d >= 2.6) return 3;
    if (d >= 1.8) return 2;
    return 1;
}

export function resolveSubjectProfile(doc) {
    const subj = String(doc.subject || 'Unknown').trim();
    if (subj !== 'Chemistry') return subj;
    const ch = String(doc.chapter || '').toLowerCase();
    const text = `${doc.subtopic || ''} ${doc.question || ''}`.toLowerCase();

    if (/organic|hydrocarbon|haloalkane|haloarene|alcohol|phenol|ether|aldehyde|ketone|carboxylic|amine|biomolecule|polymer|reactive intermediate|name reaction|isomer|goc|basic principles of organic|purification/.test(ch)) {
        return 'Organic Chemistry';
    }
    if (/periodic|chemical bonding|s-block|p-block|d- and f-block|d-block|f-block|coordination|hydrogen|metallurgy|isolation|qualitative|inorganic|salt analysis/.test(ch)) {
        return 'Inorganic Chemistry';
    }
    if (/kinetics|thermodynamic|equilibrium|electrochem|redox|atomic|solution|solid state|surface chemistry|mole|basic concepts|gaseous|states of matter/.test(ch)) {
        return 'Physical Chemistry';
    }
    // Fallback content check
    if (/carbocation|sn1|sn2|aldol|benzene|alkene|alkyne|enantiomer/.test(text)) return 'Organic Chemistry';
    if (/ligand|coordination|crystal field|periodic|oxide|halide/.test(text)) return 'Inorganic Chemistry';
    return 'Physical Chemistry';
}

function isNonEmpty(v) {
    if (v === null || v === undefined) return false;
    return typeof v === 'string' ? v.trim().length > 0 : true;
}

// Separate question quality & ambiguity check (never rewarded with higher difficulty!)
export function assessQuestionQuality(doc) {
    const q = String(doc.question || '').trim();
    const opts = Array.isArray(doc.options) ? doc.options : [];
    const exp = String(doc.explanation || '').trim();
    const hasDiagram = Boolean(doc.hasDiagram || doc.diagram || doc.image || doc.imageUrl || doc.diagramUrl || doc.svg);
    const isNum = /numerical|integer/i.test(String(doc.type || '')) || /numerical|integer/i.test(String(doc.questionType || ''));
    const hasAnswer = isNonEmpty(doc.correctOption) || isNonEmpty(doc.correctAnswer) || isNonEmpty(doc.answer);

    const flags = [];
    if (/(\?\?\?\?|\[object Object\]|^\s*(undefined|null)\s*$)/i.test(q)) {
        return { qualityStatus: 'INVALID_QUESTION', flags: ['CORRUPTED_PLACEHOLDER_TEXT'] };
    }
    if ((!q || q.length < 8) && !hasDiagram) {
        return { qualityStatus: 'INSUFFICIENT_EVIDENCE', flags: ['INSUFFICIENT_QUESTION_TEXT'] };
    }
    if (!isNum && opts.length < 2) {
        return { qualityStatus: 'INVALID_OPTIONS', flags: ['INSUFFICIENT_OPTIONS'] };
    }
    if (!hasAnswer) {
        return { qualityStatus: 'INVALID_ANSWER_KEY', flags: ['MISSING_ANSWER_KEY'] };
    }

    // Separate hygiene / ambiguity warnings (do NOT inflate difficulty!)
    if (/numerical|integer/i.test(String(doc.type || '')) && !/numerical|integer/i.test(String(doc.questionType || '')) && opts.length === 0) {
        flags.push('MISLABELED_QUESTIONTYPE_ACTUALLY_NUMERICAL');
    }
    if (doc.correctOption === '' && isNonEmpty(doc.correctAnswer)) {
        flags.push('CORRECT_ANSWER_IN_ALT_FIELD');
    }
    if (/(ambiguous|both options|more than one option|none of these is strictly|printing error|misprint)/i.test(exp)) {
        return { qualityStatus: 'AMBIGUOUS', flags: [...flags, 'EXPLANATION_NOTES_AMBIGUITY'] };
    }
    if (!exp || exp.length < 10) flags.push('MISSING_OR_SHORT_EXPLANATION');
    if (opts.length >= 2) {
        const normOpts = opts.map((o) => String(o || '').trim().toLowerCase());
        if (new Set(normOpts).size < normOpts.length) flags.push('DUPLICATE_OPTIONS');
    }
    const dollars = (q.replace(/\\\$/g, '').match(/\$/g) || []).length;
    if (dollars % 2 !== 0) flags.push('UNBALANCED_LATEX_DOLLAR');

    return { qualityStatus: 'VALID', flags };
}

// Extract factual, exam-neutral structural & domain signals.
// IMPORTANT: Does NOT use question length, option count, or exam name to inflate difficulty!
function extractDomainSignals(doc, profile) {
    const q = String(doc.question || '');
    const exp = String(doc.explanation || '');
    const full = `${q}\n${exp}`;
    const hasDiagram = Boolean(doc.hasDiagram || doc.diagram || doc.image || doc.imageUrl || doc.diagramUrl || doc.svg);
    const isNum = /numerical|integer/i.test(String(doc.type || '')) || /numerical|integer/i.test(String(doc.questionType || ''));
    const isAR = /assertion\s*(\([aA]\)|:)|reason\s*(\([rR]\)|:)|both\s*\(?[aA]\)?\s*and\s*\(?[rR]\)?/i.test(q);
    const isMultiStmt = /(consider the following statements|how many of the (above|following|statements)|statement\s*[-–]?\s*i\b.*statement\s*[-–]?\s*ii\b|\(i\).*\(ii\).*\(iii\))/is.test(q);
    const isMatch = /(match\s*(?:the\s*)?(?:list|column)|list\s*[-–]?\s*i\b|column\s*[-–]?\s*i\b)/i.test(q);
    const hasNeg = /\b(incorrect|not\s+true|not\s+correct|except|false\s+statement|wrong|mismatch|incorrectly\s+matched|least\s+likely)\b/i.test(q);
    const hasOrder = /\b(increasing order|decreasing order|correct sequence|correct order|arrange the following|rank the following)\b/i.test(q);

    // Strategy / non-routine / novel insight indicators (independent of length!)
    const nonRoutineMarkers = [
        /non[- ]obvious|clever|symmetry|invariant|extremal|counter[- ]?example|contradiction|pigeonhole|telescop|substitution\s+x\s*=|king'?s?\s+property|leibnitz|limiting case|boundary condition|self[- ]consistent|coupled|simultaneous|hidden|trick\b|paradox|path[- ]independent|conservative|non[- ]inertial|pseudo force|frame of reference|effective gravity|superposition/i.test(full),
        /rearrangement|ring expansion|ring contraction|anchimeric|neighbouring group|ngp|stereospecific|stereoselective|regioselective|kinetic vs thermodynamic|pericyclic|orbital symmetry|chelation|macrocyclic|jahn[- ]teller|pi[- ]back|synergic/i.test(full),
        /case\s*1.*case\s*2|subcase|necessary and sufficient|if and only if|uniquely|for all values of|maximum number of|minimum possible/is.test(full),
    ].filter(Boolean).length;

    // Causal/deductive logic steps (NOT pure length or arithmetic repetition!)
    const deductiveSteps = (exp.match(/(\bstep\s*\d|\btherefore\b|\bhence\b|\bthus\b|\bsince\b|\bbecause\b|\bimplies\b|\bconsequently\b|\bfrom\s+\(?\d|\bcombining\b|\bsubstitut|\bintegrat|\bdifferentiat|\beliminat|\brearrang|\bcomparing|\bcase\s*\d)/gi) || []).length;
    const eqCount = (exp.match(/=/g) || []).length;
    const routineSubstOnly = /direct(?:ly)?\s+(?:substitut|using|from|applying|formula)|simply\s+put|plugging\s+in/i.test(exp) && nonRoutineMarkers === 0;
    const directRecallStem = /^(which of the following is|the unit of|si unit of|who discovered|who proposed|who coined|name the|what is the formula|dimension of|symbol of|atomic number of)\b/i.test(q.trim()) && !isMultiStmt && !isAR && !isMatch && !hasOrder && nonRoutineMarkers === 0;

    // Analytical tool classes (not raw count of arithmetic steps!)
    const mathToolClasses = [
        /\\int|\\oint/,
        /\\frac\{d|\\partial|d\/dx|d\/dt|differenti|derivative/i,
        /\\sum|\\prod|\\lim|series|convergence/i,
        /differential equation|integrating factor|homogeneous/i,
        /matrix|determinant|eigen|adjoint|\\vec|\\hat|vector|cross product|triple product/i,
        /probabil|bayes|permut|combinat|derangement|variance|distribution/i,
        /conic|parabola|ellipse|hyperbola|director circle|chord of contact|locus|tangent|normal/i,
        /complex|argand|de moivre|roots of unity/i,
    ].filter((re) => re.test(full)).length;

    // Subject-profile-specific conceptual markers
    let concepts = 0;
    let profileNotes = [];

    if (profile === 'Physics') {
        const hits = [
            ['conservation', /conservation of (?:energy|momentum|angular momentum)|work-energy theorem/i.test(full)],
            ['rotation', /rolling|moment of inertia|torque|angular (?:momentum|acceleration)|icor|instantaneous centre/i.test(full)],
            ['mechanics-coupled', /constrained|wedge|pulley|non[- ]inertial|pseudo force|friction.*incline|variable mass/i.test(full)],
            ['thermo', /carnot|entropy|adiabatic|polytropic|cyclic process|reversible|heat engine/i.test(full)],
            ['em-gauss-cap', /gauss'?s? law|electric dipole|dielectric|capacitor.*switch|steady state.*transient|image charge/i.test(full)],
            ['circuits', /kirchhoff|wheatstone|meter bridge|potentiometer|rc circuit|rl circuit|lcr|resonance|impedance|phase/i.test(full)],
            ['mag-emi', /biot-savart|ampere|faraday|lenz|motional emf|mutual induct|self induct|eddy|maxwell/i.test(full)],
            ['optics', /ydse|thin film|diffraction|polarization|brewster|prism.*deviation|tir|lens.*mirror|equivalent focal/i.test(full)],
            ['modern', /bohr|de broglie|photoelectric|binding energy|q[- ]value|radioactiv|compton|zener|transistor/i.test(full)],
            ['waves-fluids', /doppler|standing wave|beats|organ pipe|bernoulli|surface tension|capillary|viscous|shm.*spring/i.test(full)],
        ].filter(([, ok]) => ok);
        concepts = hits.length;
        profileNotes = hits.map(([k]) => k);
    } else if (profile === 'Physical Chemistry') {
        const hits = [
            ['electrochem', /nernst|faraday|kohlrausch|emf|gibbs.*cell|concentration cell|overpotential/i.test(full)],
            ['thermo', /gibbs|entropy|enthalpy|hess|kirchhoff|born-haber|adiabatic|isothermal|reversible|spontane/i.test(full)],
            ['kinetics', /rate law|arrhenius|activation energy|parallel reaction|consecutive|steady state|integrated rate|half[- ]life/i.test(full)],
            ['equilibria', /kp|kc|le chatelier|buffer|henderson|pka|pkb|solubility product|ksp|common ion|hydrolysis|titration curve/i.test(full)],
            ['solutions-gas', /van't hoff|colligative|raoult|azeotrope|osmotic|henry|van der waals|real gas|compressibility/i.test(full)],
            ['atomic-quantum', /bohr|de broglie|heisenberg|schrodinger|radial node|angular node|photoelectric|quantum number/i.test(full)],
            ['redox-stoich', /disproportionation|n-factor|equivalent|limiting reagent|back titration|redox balancing/i.test(full)],
        ].filter(([, ok]) => ok);
        concepts = hits.length;
        profileNotes = hits.map(([k]) => k);
    } else if (profile === 'Organic Chemistry') {
        const multiArrow = (full.match(/\\rightarrow|\\longrightarrow|=>|→|\\Rightarrow/g) || []).length >= 2;
        const hits = [
            ['mechanism', /mechanism|carbocation|carbanion|radical|rearrangement|ring expansion|hydride shift|alkyl shift|sn1|sn2|e1|e2|e1cb|ngp/i.test(full)],
            ['stereochem', /stereochem|enantiomer|diastereomer|meso|chiral|r\/s|e\/z|optical|racemic|inversion|retention|chair|conformation/i.test(full)],
            ['named-rxn', /aldol|cannizzaro|wittig|grignard|friedel|reimer|sandmeyer|hoffmann|gabriel|clemmensen|wolff|perkin|diels|ozonolysis|beckmann|pinacol|claisen/i.test(full)],
            ['electronic', /resonance|aromatic|antiaromatic|hyperconjugation|inductive|mesomeric|ortho effect|steric inhibition|sir\b|pka|basic strength|acidic strength/i.test(full)],
            ['multi-step', multiArrow],
        ].filter(([, ok]) => ok);
        concepts = hits.length;
        profileNotes = hits.map(([k]) => k);
    } else if (profile === 'Inorganic Chemistry') {
        const hits = [
            ['cft-coord', /crystal field|cft|cfse|spectrochemical|jahn[- ]teller|high spin|low spin|linkage isomer|optical isomer.*complex|chelat|synergic|back bonding/i.test(full)],
            ['mot-bonding', /molecular orbital|mot|bond order|vsepr|bent'?s? rule|hybridi[sz]ation|dipole moment|dragos?|fajan/i.test(full)],
            ['trends-exceptions', /inert pair|lanthanoid contraction|diagonal relationship|shielding|screening|exception|anomalous|disproportionation|variable oxidation/i.test(full)],
            ['qual-redox', /qualitative|salt analysis|brown ring|chromyl|nesler|tollens|fehling|oxidising|reducing|latimer|frost/i.test(full)],
        ].filter(([, ok]) => ok);
        concepts = hits.length;
        profileNotes = hits.map(([k]) => k);
    } else if (profile === 'Botany') {
        const hits = [
            ['photosynthesis', /calvin|c3|c4|cam|photorespiration|kranz|photophosphorylation|z-scheme|chemiosmotic|quantum/i.test(full)],
            ['respiration', /glycolysis|krebs|tca|ets|oxidative phosphorylation|fermentation|respiratory quotient/i.test(full)],
            ['genetics-mol', /transcription|translation|lac operon|replication|splicing|linkage|recombination|epistasis|codominance|pleiotropy|hardy-weinberg|dihybrid|test cross/i.test(full)],
            ['biotech', /pcr|restriction|plasmid|pbr322|insertional inactivation|selectable marker|gel electrophoresis|ti plasmid|bioreactor/i.test(full)],
            ['repro-morph', /double fertilization|endosperm|apomixis|polyembryony|embryo sac|placentation|aestivation|secondary growth|cambium/i.test(full)],
            ['ecology', /productivity|gpp|npp|ecological pyramid|succession|biodiversity|hotspot|logistic|exponential|carrying capacity/i.test(full)],
            ['life-cycles', /haplontic|diplontic|haplo-diplontic|sporophyte|gametophyte|archegonium|antheridium/i.test(full)],
        ].filter(([, ok]) => ok);
        concepts = hits.length;
        profileNotes = hits.map(([k]) => k);
    } else if (profile === 'Zoology') {
        const hits = [
            ['neuro-muscle', /action potential|depolarization|repolarization|synapse|sarcomere|sliding filament|cross bridge|neurotransmitter/i.test(full)],
            ['cardio-resp', /cardiac cycle|ecg|p-wave|qrs|t-wave|stroke volume|bohr effect|haldane|dissociation curve|double circulation/i.test(full)],
            ['excretion', /counter current|henle|vasa recta|jga|raas|adh|anf|gfr|tubular reabsorption/i.test(full)],
            ['endocrine', /hypothalamus|pituitary|thyroid|adrenal|insulin|glucagon|aldosterone|parathyroid|negative feedback|second messenger/i.test(full)],
            ['repro-dev', /spermatogenesis|oogenesis|menstrual|lh surge|corpus luteum|placenta|parturition|gastrulation|blastocyst/i.test(full)],
            ['immunology', /immunoglobulin|ige|iga|igm|igg|humoral|cell-mediated|interferon|hiv|retrovirus|autoimmune|mhc/i.test(full)],
            ['genetics-evol', /pedigree|linkage|recombination|hardy-weinberg|natural selection|speciation|genetic drift|founder effect|adaptive radiation/i.test(full)],
            ['biotech-eco', /pcr|elisa|gene therapy|ada|rnai|transgenic|cry\s*gene|logistic|competition|mutualism/i.test(full)],
        ].filter(([, ok]) => ok);
        concepts = hits.length;
        profileNotes = hits.map(([k]) => k);
    } else if (profile === 'Mathematics') {
        const hits = [
            ['calculus-int', /\\int|\\oint|definite integral|area under|reduction formula|king'?s? property|leibnitz/i.test(full)],
            ['calculus-diff', /rolle|mean value|lagrange|differentiability|non-differentiable|local maxima|inflection|monotonic|concavity/i.test(full)],
            ['diff-eq', /differential equation|integrating factor|homogeneous|bernoulli|orthogonal trajectory/i.test(full)],
            ['linalg', /eigen|cayley|rank|adjoint|system of equations|cramer|consistent|trivial|invertible/i.test(full)],
            ['complex', /complex number|de moivre|roots of unity|argand|rotation theorem|modulus|argument/i.test(full)],
            ['conics-coord', /chord of contact|director circle|radical axis|common tangent|focal chord|latus rectum|eccentricity|locus/i.test(full)],
            ['vec-3d', /skew lines|shortest distance|coplanar|image of a point|tetrahedron|scalar triple|vector triple/i.test(full)],
            ['prob-pnc', /bayes|conditional probability|binomial distribution|variance|random variable|inclusion-exclusion|derangement|multinomial/i.test(full)],
            ['algebra-fn', /functional equation|injective|surjective|bijective|equivalence relation|am-gm|cauchy|telescoping|remainder theorem/i.test(full)],
        ].filter(([, ok]) => ok);
        concepts = hits.length;
        profileNotes = hits.map(([k]) => k);
    } else if (profile === 'Logical Reasoning') {
        const hits = [
            ['puzzle', /(seating|circular table|facing north|floor|box|linear arrangement|schedule|rank from)/i.test(q)],
            ['blood-dir', /(brother|sister|father|mother|uncle|aunt|nephew|niece|north|south|east|west|turns)/i.test(q)],
            ['syllogism', /(syllogism|some .* are|all .* are|no .* is|conclusion|follows)/i.test(q)],
            ['critical', /(assumption|inference|course of action|strengthen|weaken|argument|implicit)/i.test(q)],
            ['data-suff', /(data sufficien|sufficient to answer)/i.test(q)],
            ['clock-spatial', /(clock|angle between|calendar|leap year|mirror image|dice|cube)/i.test(q)],
            ['coding-series', /(coded as|code language|pattern|series|missing number|next term|odd one out)/i.test(q)],
        ].filter(([, ok]) => ok);
        concepts = hits.length;
        profileNotes = hits.map(([k]) => k);
    } else if (profile === 'English Proficiency') {
        const hits = [
            ['rc', /(passage|author|according to the passage|tone of the|main idea|implies that)/i.test(q)],
            ['para-jumble', /(rearrange|jumbled|correct sequence|coherent paragraph|pqrs)/i.test(q)],
            ['inference', /(infer|tone|attitude|assumption|ironic|sarcastic|pragmatic|implied)/i.test(q)],
            ['grammar', /(error|grammatical|incorrect part|sentence improvement|active|passive|indirect speech)/i.test(q)],
            ['vocab', /(synonym|antonym|idiom|phrase|analogy|one word|cloze)/i.test(q)],
        ].filter(([, ok]) => ok);
        concepts = hits.length;
        profileNotes = hits.map(([k]) => k);
    }

    const isBioOrInorgRecall = (profile === 'Botany' || profile === 'Zoology' || profile === 'Inorganic Chemistry') && !isNum && mathToolClasses === 0;

    return {
        profile,
        hasDiagram,
        isNum,
        isAR,
        isMultiStmt,
        isMatch,
        hasNeg,
        hasOrder,
        nonRoutineMarkers,
        deductiveSteps,
        eqCount,
        routineSubstOnly,
        directRecallStem,
        mathToolClasses,
        concepts,
        profileNotes,
        isBioOrInorgRecall,
        shortExp: exp.trim().length < 15,
    };
}

// =====================================================================
// THREE TRULY INDEPENDENT EVALUATORS — each scores ALL 6 dimensions (C,R,A,M,I,P)
// before seeing any other evaluator's output!
// =====================================================================

// Evaluator A: Conceptual Depth & Insight Lens
// Rewards conceptual coupling & subtle insight even on SHORT questions;
// penalizes routine formula substitutions & pure factual recall.
function evaluatorA_Conceptual(s) {
    let C = 1.1;
    let R = 1.05;
    let A = 1.05;
    let M = 1.0;
    let I = 1.0;
    let P = 1.0;

    if (s.directRecallStem && s.concepts === 0 && s.nonRoutineMarkers === 0) {
        // Explicit rule: direct recall stays Easy
        C = 1.0; R = 1.0; A = 1.0; M = 1.0; I = 1.0; P = 1.0;
    } else {
        C += Math.min(2.6, s.concepts * 0.72) + (s.nonRoutineMarkers >= 1 ? 0.65 : 0) + (s.nonRoutineMarkers >= 2 ? 0.55 : 0);
        if (s.routineSubstOnly) C = Math.min(C, 2.0);

        R += Math.min(1.6, s.concepts * 0.4) + (s.nonRoutineMarkers >= 1 ? 0.75 : 0) + (s.isMultiStmt ? 0.55 : 0) + (s.isAR && s.concepts >= 1 ? 0.45 : 0);
        A += Math.min(1.5, s.nonRoutineMarkers * 0.85) + (s.concepts >= 2 ? 0.55 : 0) + (s.isNum && !s.routineSubstOnly ? 0.35 : 0);

        // Subject-appropriate M: NEVER apply Physics calculation criteria to Bio/Inorganic recall!
        if (s.isBioOrInorgRecall) {
            M = s.isMultiStmt ? 1.35 : 1.0;
        } else {
            M += Math.min(2.0, s.mathToolClasses * 0.6) + (s.nonRoutineMarkers >= 1 && s.mathToolClasses >= 1 ? 0.5 : 0);
        }

        I += s.concepts >= 3 ? 2.4 : s.concepts === 2 ? 1.35 : s.concepts === 1 ? 0.35 : 0;
        if (s.isMatch) I += 0.4;
        if (s.hasDiagram) P += 1.4;
        if (s.hasNeg || s.hasOrder) P += 0.45;
        if (s.isAR || s.isMultiStmt) P += 0.35;
    }

    const dims = { C: clamp(C), R: clamp(R), A: clamp(A), M: clamp(M), I: clamp(I), P: clamp(P) };
    const D = computeWeightedScore(dims);
    return { evaluator: 'A_CONCEPTUAL', dims, score: D, level: scoreToLevel(D) };
}

// Evaluator B: Reasoning & Solution-Strategy Lens
// Focuses on deductive steps, strategy selection, multi-statement checks, and analytical tools.
// Explicitly refuses to inflate purely lengthy routine substitutions!
function evaluatorB_Reasoning(s) {
    let C = 1.1;
    let R = 1.1;
    let A = 1.1;
    let M = 1.0;
    let I = 1.0;
    let P = 1.0;

    C += Math.min(2.1, s.concepts * 0.6) + (s.nonRoutineMarkers >= 1 ? 0.55 : 0);
    // Deductive steps capped so lengthy routine algebra cannot mimic Level 4/5!
    const effSteps = s.routineSubstOnly ? Math.min(2, s.deductiveSteps) : s.deductiveSteps;
    R += Math.min(1.6, effSteps * 0.32) + (s.nonRoutineMarkers >= 1 ? 0.8 : 0) + (s.isMultiStmt ? 0.7 : 0) + (s.isAR && s.concepts >= 1 ? 0.5 : 0) + (s.isMatch ? 0.45 : 0);
    A += (s.nonRoutineMarkers >= 2 ? 1.6 : s.nonRoutineMarkers === 1 ? 0.9 : 0) + (s.isNum && !s.routineSubstOnly ? 0.55 : 0) + (s.hasDiagram ? 0.6 : 0) + (s.concepts >= 2 ? 0.45 : 0);

    if (s.isBioOrInorgRecall) {
        M = (s.isMultiStmt || s.isMatch) ? 1.4 : 1.0;
    } else {
        // Routine repeated substitutions stay capped at Moderate analytical burden
        M += Math.min(1.8, s.mathToolClasses * 0.55) + (s.routineSubstOnly ? 0.25 : Math.min(1.0, s.eqCount * 0.14));
    }

    I += (s.concepts >= 3 ? 2.2 : s.concepts === 2 ? 1.15 : 0.25) + (s.nonRoutineMarkers >= 1 && s.concepts >= 2 ? 0.6 : 0) + (s.isMultiStmt ? 0.45 : 0);
    P += (s.hasDiagram ? 1.7 : 0) + (s.hasNeg || s.hasOrder ? 0.55 : 0) + (s.isMultiStmt ? 0.4 : 0);

    const dims = { C: clamp(C), R: clamp(R), A: clamp(A), M: clamp(M), I: clamp(I), P: clamp(P) };
    const D = computeWeightedScore(dims);
    return { evaluator: 'B_REASONING', dims, score: D, level: scoreToLevel(D) };
}

// Evaluator C: Subject-Calibrated Synthesis & Precision Lens
// Applies distinct calibration nuances per subject profile (no exam-name inflation!).
function evaluatorC_SubjectCalibrated(s) {
    let C = 1.1;
    let R = 1.05;
    let A = 1.05;
    let M = 1.0;
    let I = 1.0;
    let P = 1.0;

    if (s.profile === 'Botany' || s.profile === 'Zoology') {
        C += Math.min(2.2, s.concepts * 0.65) + (s.nonRoutineMarkers >= 1 ? 0.5 : 0);
        R += (s.isMultiStmt ? 0.85 : 0) + (s.isAR && s.concepts >= 1 ? 0.65 : 0) + (s.isMatch ? 0.55 : 0) + (s.hasNeg ? 0.3 : 0);
        A += (s.concepts >= 2 ? 0.8 : 0) + (s.hasDiagram ? 0.65 : 0) + (s.isMultiStmt && s.hasNeg ? 0.4 : 0);
        M = s.eqCount >= 2 ? 1.8 : (s.isMultiStmt ? 1.3 : 1.0); // Genetics/Hardy-Weinberg/ECG math only
        I += s.concepts >= 3 ? 2.1 : s.concepts === 2 ? 1.2 : s.concepts === 1 ? 0.3 : 0;
        P += (s.hasDiagram ? 1.8 : 0) + (s.hasNeg || s.hasOrder ? 0.65 : 0) + (s.isMultiStmt ? 0.35 : 0);
    } else if (s.profile === 'Inorganic Chemistry') {
        C += Math.min(2.3, s.concepts * 0.7) + (s.nonRoutineMarkers >= 1 ? 0.5 : 0);
        R += Math.min(1.2, s.deductiveSteps * 0.25) + (s.isMultiStmt ? 0.6 : 0) + (s.isAR && s.concepts >= 1 ? 0.5 : 0) + (s.hasOrder ? 0.5 : 0);
        A += (s.concepts >= 2 ? 0.7 : 0) + (s.hasOrder ? 0.45 : 0);
        M = s.isNum ? 1.7 : 1.0;
        I += s.concepts >= 2 ? 1.2 : 0.25;
        P += (s.hasNeg || s.hasOrder ? 0.7 : 0) + (s.hasDiagram ? 1.4 : 0);
    } else if (s.profile === 'Organic Chemistry') {
        C += Math.min(2.5, s.concepts * 0.7) + (s.nonRoutineMarkers >= 1 ? 0.6 : 0);
        R += Math.min(1.5, s.deductiveSteps * 0.28) + (s.profileNotes.includes('multi-step') ? 0.85 : 0) + (s.isAR && s.concepts >= 1 ? 0.5 : 0);
        A += (s.profileNotes.includes('mechanism') ? 0.65 : 0) + (s.profileNotes.includes('multi-step') ? 0.65 : 0) + (s.nonRoutineMarkers >= 1 ? 0.6 : 0);
        M = 1.0 + (s.profileNotes.includes('stereochem') ? 0.7 : 0) + (s.profileNotes.includes('multi-step') ? 0.6 : 0);
        I += s.concepts >= 3 ? 2.2 : s.concepts === 2 ? 1.25 : 0.3;
        P += (s.hasDiagram ? 1.6 : 0) + (s.profileNotes.includes('stereochem') ? 0.8 : 0) + (s.hasOrder ? 0.5 : 0);
    } else if (s.profile === 'Logical Reasoning') {
        C += Math.min(2.0, s.concepts * 0.65) + (s.profileNotes.includes('data-suff') || s.profileNotes.includes('critical') ? 0.6 : 0);
        R += (s.profileNotes.includes('puzzle') ? 1.5 : 0) + (s.profileNotes.includes('data-suff') ? 1.3 : 0) + (s.profileNotes.includes('critical') ? 1.1 : 0) + (s.profileNotes.includes('syllogism') ? 0.85 : 0);
        A += (s.profileNotes.includes('puzzle') || s.profileNotes.includes('data-suff') ? 1.0 : 0) + (s.nonRoutineMarkers >= 1 ? 0.6 : 0);
        M += (s.profileNotes.includes('clock-spatial') ? 1.0 : 0) + (s.eqCount >= 2 ? 0.5 : 0);
        I += s.concepts >= 2 ? 1.3 : (s.profileNotes.includes('puzzle') ? 0.9 : 0.2);
        P += (s.hasDiagram ? 1.6 : 0) + (s.profileNotes.includes('syllogism') || s.profileNotes.includes('critical') ? 0.7 : 0);
    } else if (s.profile === 'English Proficiency') {
        C += (s.profileNotes.includes('inference') ? 1.1 : 0) + (s.profileNotes.includes('rc') ? 0.7 : 0) + (s.profileNotes.includes('para-jumble') ? 0.6 : 0);
        R += (s.profileNotes.includes('para-jumble') ? 1.3 : 0) + (s.profileNotes.includes('inference') ? 1.0 : 0) + (s.profileNotes.includes('rc') ? 0.8 : 0);
        A += (s.profileNotes.includes('para-jumble') ? 0.8 : 0) + (s.profileNotes.includes('inference') && s.profileNotes.includes('rc') ? 0.9 : 0);
        M = s.profileNotes.includes('para-jumble') ? 1.5 : 1.0;
        I += (s.profileNotes.includes('rc') && s.profileNotes.includes('inference') ? 1.2 : 0) + (s.profileNotes.includes('para-jumble') ? 0.7 : 0);
        P += (s.profileNotes.includes('vocab') ? 0.6 : 0) + (s.profileNotes.includes('grammar') ? 0.7 : 0) + (s.profileNotes.includes('inference') ? 0.6 : 0);
    } else {
        // Physics, Physical Chemistry, Mathematics
        C += Math.min(2.4, s.concepts * 0.65) + (s.nonRoutineMarkers >= 1 ? 0.65 : 0) + (s.nonRoutineMarkers >= 2 ? 0.45 : 0);
        R += Math.min(1.5, (s.routineSubstOnly ? Math.min(2, s.deductiveSteps) : s.deductiveSteps) * 0.28) + (s.nonRoutineMarkers >= 1 ? 0.75 : 0) + (s.isMultiStmt ? 0.6 : 0);
        A += (s.nonRoutineMarkers >= 2 ? 1.6 : s.nonRoutineMarkers === 1 ? 0.85 : 0) + (s.isNum && !s.routineSubstOnly ? 0.6 : 0) + (s.hasDiagram ? 0.6 : 0);
        M += Math.min(1.9, s.mathToolClasses * 0.55) + (s.routineSubstOnly ? 0.2 : Math.min(0.9, s.eqCount * 0.13));
        I += s.concepts >= 3 ? 2.3 : s.concepts === 2 ? 1.2 : 0.25;
        P += (s.hasDiagram ? 1.7 : 0) + (s.hasNeg || s.hasOrder ? 0.5 : 0);
    }

    const dims = { C: clamp(C), R: clamp(R), A: clamp(A), M: clamp(M), I: clamp(I), P: clamp(P) };
    const D = computeWeightedScore(dims);
    return { evaluator: 'C_SUBJECT_CALIBRATED', dims, score: D, level: scoreToLevel(D) };
}

// Main classification entry point for a single question document
export function classifyQuestion(doc) {
    const profile = resolveSubjectProfile(doc);
    const quality = assessQuestionQuality(doc);
    const examTags = Array.isArray(doc.targetExams) && doc.targetExams.length
        ? doc.targetExams
        : (doc.exam ? [doc.exam] : []);

    // Never assign difficulty to invalid, ambiguous, or insufficient questions
    if (quality.qualityStatus !== 'VALID') {
        return {
            questionId: String(doc._id ?? ''),
            subject: doc.subject || 'Unknown',
            subjectProfile: profile,
            chapter: doc.chapter || 'Unknown',
            subtopic: doc.subtopic || doc.topic || 'Unspecified',
            examTags,
            existingDifficulty: doc.difficulty ?? null,
            dimensions: null,
            weightedFinalScore: null,
            proposedDifficulty: null,
            proposedLevel: null,
            explanation: `No difficulty assigned: question quality status is ${quality.qualityStatus} (${quality.flags.join(', ')}).`,
            mainReason: `QUALITY_HOLD:${quality.qualityStatus}`,
            confidence: 'LOW',
            disagreementStatus: 'NOT_EVALUATED_QUALITY_HOLD',
            manualReviewRequired: true,
            qualityStatus: quality.qualityStatus,
            qualityFlags: quality.flags,
            evaluators: null,
        };
    }

    const s = extractDomainSignals(doc, profile);

    // Three independent passes — none sees any other evaluator's output
    const eA = evaluatorA_Conceptual(s);
    const eB = evaluatorB_Reasoning(s);
    const eC = evaluatorC_SubjectCalibrated(s);
    const levels = [eA.level, eB.level, eC.level];
    const spread = Math.max(...levels) - Math.min(...levels);

    let disagreementStatus;
    let chosenEval;
    let proposedLevel = null;
    let confidence = 'MEDIUM';
    let manualReviewRequired = false;
    let mainReason = '';
    let explanation = '';

    // Never automatically average scores when evaluators disagree substantially!
    if (spread === 0) {
        disagreementStatus = 'EXACT_AGREEMENT';
        chosenEval = eC;
        proposedLevel = eC.level;
        const bDist = Math.min(Math.abs(eC.score - 1.8), Math.abs(eC.score - 2.6), Math.abs(eC.score - 3.4), Math.abs(eC.score - 4.2));
        confidence = (s.shortExp && bDist < 0.25) ? 'MEDIUM' : (bDist >= 0.15 ? 'HIGH' : 'MEDIUM');
        mainReason = s.profileNotes.length > 0 ? s.profileNotes.join(', ') : (s.directRecallStem ? 'direct_recall' : 'single_step_standard');
        explanation = `Exact 3-evaluator agreement at Level ${proposedLevel} (${LEVEL_LABELS[proposedLevel]}, D=${round(eC.score)}). Profile: ${profile}. Signals: ${mainReason}.`;
    } else if (spread === 1) {
        disagreementStatus = 'ADJACENT_AGREEMENT';
        // Adjudicate adjacent 1-tier difference using subject-calibrated Evaluator C evidence (not blind averaging)
        chosenEval = eC;
        proposedLevel = eC.level;
        const bDist = Math.min(Math.abs(eC.score - 1.8), Math.abs(eC.score - 2.6), Math.abs(eC.score - 3.4), Math.abs(eC.score - 4.2));
        confidence = (bDist < 0.12 || s.shortExp) ? 'LOW' : 'MEDIUM';
        if (confidence === 'LOW') manualReviewRequired = true;
        mainReason = s.profileNotes.length > 0 ? s.profileNotes.join(', ') : 'adjacent_boundary_adjudication';
        explanation = `Adjacent 1-tier split (A=${eA.level}, B=${eB.level}, C=${eC.level}); adjudicated via ${profile}-calibrated six-dimension evidence at Level ${proposedLevel} (${LEVEL_LABELS[proposedLevel]}, D=${round(eC.score)}).`;
    } else {
        disagreementStatus = 'MAJOR_DISAGREEMENT';
        chosenEval = null;
        proposedLevel = null;
        confidence = 'LOW';
        manualReviewRequired = true;
        mainReason = 'major_evaluator_disagreement';
        explanation = `Major evaluator disagreement (A=${eA.level}, B=${eB.level}, C=${eC.level}, spread=${spread}); NOT averaged — routed to manual expert review.`;
    }

    // Report dimension scores from chosen evaluator (or Evaluator C reference if held, while proposedDifficulty stays null!)
    const refDims = chosenEval ? chosenEval.dims : eC.dims;
    const refScore = chosenEval ? chosenEval.score : null;

    return {
        questionId: String(doc._id ?? ''),
        subject: doc.subject || 'Unknown',
        subjectProfile: profile,
        chapter: doc.chapter || 'Unknown',
        subtopic: doc.subtopic || doc.topic || 'Unspecified',
        examTags,
        existingDifficulty: doc.difficulty ?? null,
        dimensions: {
            conceptualDepth: round(refDims.C, 2),
            reasoningComplexity: round(refDims.R, 2),
            applicationNovelty: round(refDims.A, 2),
            calculationAnalyticalBurden: round(refDims.M, 2),
            conceptIntegration: round(refDims.I, 2),
            precisionInterpretation: round(refDims.P, 2),
        },
        weightedFinalScore: refScore !== null ? round(refScore, 3) : null,
        proposedLevel,
        proposedDifficulty: proposedLevel !== null ? LEVEL_LABELS[proposedLevel] : null,
        explanation,
        mainReason,
        confidence,
        disagreementStatus,
        manualReviewRequired,
        qualityStatus: quality.qualityStatus,
        qualityFlags: quality.flags,
        evaluators: {
            A: { level: eA.level, score: round(eA.score, 3) },
            B: { level: eB.level, score: round(eB.score, 3) },
            C: { level: eC.level, score: round(eC.score, 3) },
        },
    };
}
