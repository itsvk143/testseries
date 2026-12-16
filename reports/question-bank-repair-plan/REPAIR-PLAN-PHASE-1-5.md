# PollTest Question Bank — Staging Repair Plan (Phases 1–5 Dry-Run)

**Mode:** Strictly READ-ONLY (no production records modified).

## 1. Verification of Biology Migration
- `questionBank` with `subject: "Biology"`: **0**
- `testPapers` with `subject: "Biology"`: **0**

## 2. Phase 1 — P0 Conflicting Answer-Key Duplicate Groups (60 Groups)
Sample of first 20 P0 groups (full 60 groups saved in `p0_conflicting_duplicates_plan.json`):

| Group ID | Subjects | Answers Found | Question Preview |
| --- | --- | --- | --- |
| `DUP-EXACT-0001` | Chemistry | a83884:3 vs 0a6eb6:0 | Which of the following is NOT a colligative property? |
| `DUP-EXACT-0002` | Chemistry | a839b3:0 vs b58fc9:1 | Which of the following complexes exhibits optical isomerism? |
| `DUP-EXACT-0004` | Chemistry | a83acb:3 vs 4984d0:0 | Which of the following statements about quantum numbers is INCORRECT? |
| `DUP-EXACT-0005` | Physics | 557f64:0 vs 1e5330:0 | A 5 m long wire is stretched by 1 cm when a load of 100 kg is applied. If the diameter of the wire is 1 mm, what is the Young's modulus of t |
| `DUP-EXACT-0008` | Physics, Chemistry | 557f7f:3 vs 49862f:0 | The Third Law of Thermodynamics states that: |
| `DUP-EXACT-0010` | Chemistry | 558247:2 vs b58e8b:0 | Which of the following has the smallest bond angle? |
| `DUP-EXACT-0011` | Chemistry | 5582ba:3 vs 6e6534:3 | The equilibrium constant ($K_c$) for the reaction $A + B \rightleftharpoons C + D$ is 0.5. If the initial concentrations of A and B are both |
| `DUP-EXACT-0012` | Chemistry | 5582bd:1 vs dde2c7:0 | Consider the equilibrium $PCl_5(g) \rightleftharpoons PCl_3(g) + Cl_2(g)$. If the volume of the container is decreased, the equilibrium will |
| `DUP-EXACT-0015` | Chemistry | 558396:2 vs 4984b4:0 | Which of the following ions is diamagnetic? |
| `DUP-EXACT-0016` | Chemistry | 5583fc:1 vs 47d37d:1 | According to Valence Bond Theory (VBT), the hybridization of the central metal ion in $\ce{[Co(NH3)6]^{3+}}$ is: |
| `DUP-EXACT-0017` | Chemistry | 558414:2 vs 4a275c:0 | What is the IUPAC name of the following molecule: Cl-CH2-CH2-Br? |
| `DUP-EXACT-0018` | Chemistry | 558418:1 vs dc203b:0 | Which of the following techniques is most suitable for separating a mixture of two miscible liquids with significantly different boiling poi |
| `DUP-EXACT-0020` | Mathematics | 5586e4:2 vs 1e66d6:0 | The value of $\cos 20^{\circ} \cos 40^{\circ} \cos 80^{\circ}$ is equal to: |
| `DUP-EXACT-0021` | Mathematics | 5586f3:2 vs 499789:0 | The value of $\tan 15^{\circ} + \cot 15^{\circ}$ is equal to: |
| `DUP-EXACT-0022` | Mathematics | 55873b:1 vs 558741:1 vs 49992d:0 | Evaluate the limit: $\lim_{x \to 0^+} x \ln(x)$ |
| `DUP-EXACT-0023` | Mathematics | 55873f:2 vs 4998f5:0 | Evaluate the limit: $\lim_{x \to 0} \frac{x - \sin(x)}{x^3}$ |
| `DUP-EXACT-0246` | Physics | 47d097:2 vs 283342:0 | If the surface tension of a liquid is T, the work done in forming a spherical drop of radius r is: |
| `DUP-EXACT-0251` | Chemistry | 47d2be:2 vs d25fd8:3 | The Ksp of PbCl2 is $ 1.7 \times 10^{-5} $. What is the solubility of PbCl2 in a 0.1 M NaCl solution? |
| `DUP-EXACT-0254` | Chemistry | 49859c:0 vs 8b2d6c:0 | According to Fajan's rules, covalent character in an ionic bond is favored by: |
| `DUP-EXACT-0255` | Chemistry | 4985c5:0 vs f18e58:0 | Which of the following compounds has the lowest boiling point? |

## 3. Phase 2 — Structural & LaTeX Findings
- **195 `STRUCTURAL_FAILURE` records:** Verified **0** are truly blank options (`195/195` are valid LaTeX-symbol-only options such as `$\lambda$`, `$\infty$`, `$-\infty$`, `$\frac{\pi}{2}$` that were stripped by ASCII-only normalization in the audit script). **No DB repair needed for these 195.**
- **7 `LATEX_FAILURE` records:** Real unbalanced-delimiter / syntax errors (`3` Chemistry, `3` Botany, `1` Zoology) — ready for targeted LaTeX repair.
- **52 `MANUAL_REVIEW` warnings:** Minor formatting/LaTeX warnings.

## 4. Phase 3 & 4 — P1 (880) & P2 (135,181 pairs)
- **P1 Exact Duplicates:** 880 groups (2 cross-subject, 12 cross-chapter).
- **P2 Near-Duplicates:** 135,181 pairs involving **7,232** unique questions:
  - Botany: 8,754 pairs
  - Chemistry: 5,538 pairs
  - Physics: 7,016 pairs
  - Mathematics: 1,164 pairs
  - Zoology: 1,333 pairs
  - English Proficiency: 59,982 pairs
  - Logical Reasoning: 51,394 pairs
  - Note: 82.4% of P2 pairs are in English Proficiency & Logical Reasoning due to shared reading-comprehension / template stems.

## 5. Phase 5 — Weak Chapters (< 45 Usable Questions)
Only **7** chapters are below 45 usable questions (0 in Physics, Botany, Zoology, or Mathematics):
- **English Proficiency → Sentence Skills:** 22 total (22 unique)
- **Logical Reasoning → Verbal Reasoning:** 39 total (39 unique)
- **English Proficiency → Reading Comprehension:** 20 total (1 unique)
- **Logical Reasoning → Non-Verbal Reasoning:** 180 total (9 unique)
- **Chemistry → States of Matter:** 20 total (1 unique)
- **Chemistry → Solid State:** 20 total (1 unique)
- **Chemistry → Surface Chemistry:** 20 total (1 unique)
