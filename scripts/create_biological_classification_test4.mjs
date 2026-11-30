import { MongoClient, ObjectId } from 'mongodb';
import dotenv from 'dotenv';

dotenv.config({ path: '.env.local' });

const uri = process.env.MONGODB_URI;
const TEST_ID = 'neet-CHAPTER-Botany-Biological-Classification-11-TEST-4';
const SUBJECT = 'Biology';
const DEPARTMENT = 'Botany';
const CHAPTER = 'Biological Classification';
const CLASS_GRADE = '11';

export const rawQuestions = [
  {
    index: 1, // Source #6
    question: "Exogenous sexual spores are found in the members of the class of fungi that also:",
    options: [
      "Possess aseptate and coenocytic mycelium",
      "Commonly reproduce asexually via conidia",
      "Lack sex organs",
      "Show the absence of dikaryophase in their life cycle"
    ],
    correctAnswer: 2,
    correctOption: 'c',
    explanation: "Exogenous sexual spores are **basidiospores**, which are produced exogenously on the basidium. These are characteristic of the class **Basidiomycetes** (club fungi).\n\nIn Basidiomycetes:\n- Sex organs are absent, but plasmogamy occurs by the fusion of two vegetative or somatic cells (somatogamy).\n- The mycelium is branched and septate (not aseptate/coenocytic).\n- Asexual spores (conidia) are generally not found.\n- An extensive dikaryophase ($n+n$) is present.\n\nHence, members of this class characteristically **lack sex organs**.",
    subtopic: "Kingdom Fungi - Basidiomycetes",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 2, // Source #7
    question: "Identify the **incorrectly** matched pair:",
    options: [
      "Club fungi – *Agaricus*",
      "Imperfect fungi – *Alternaria*",
      "Sac fungi – *Trichoderma*",
      "Algal fungi – *Albugo*"
    ],
    correctAnswer: 2,
    correctOption: 'c',
    explanation: "- **Club fungi** = Basidiomycetes (e.g., *Agaricus*, *Puccinia*, *Ustilago*) — Correct.\n- **Imperfect fungi** = Deuteromycetes (e.g., *Alternaria*, *Colletotrichum*, *Trichoderma*) — Correct.\n- **Sac fungi** = Ascomycetes (e.g., *Penicillium*, *Aspergillus*, *Neurospora*, *Claviceps*, yeast). *Trichoderma* is an imperfect fungus (Deuteromycetes), not a sac fungus — **Incorrect match**.\n- **Algal fungi** = Phycomycetes (e.g., *Albugo*, *Mucor*, *Rhizopus*) — Correct.",
    subtopic: "Kingdom Fungi - Classification",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 3, // Source #8
    question: "Find the **incorrect** match:",
    options: [
      "*Aspergillus flavus* – Aflatoxins",
      "*Erysiphe graminicola* – Powdery mildew",
      "*Phallus impudicus* – Predator fungi",
      "*Psilocybe mexicana* – Sacred mushroom"
    ],
    correctAnswer: 2,
    correctOption: 'c',
    explanation: "- *Aspergillus flavus* synthesizes carcinogenic mycotoxins called aflatoxins.\n- *Erysiphe graminicola* causes powdery mildew of grasses and cereals.\n- *Phallus impudicus* is the 'stinkhorn' fungus (Basidiomycetes). It is a saprotrophic fungus that produces a foul-smelling gleba to attract flies for spore dispersal. It is **not** a predatory fungus. Nematode-trapping predatory fungi include *Arthrobotrys* and *Dactylella*.\n- *Psilocybe mexicana* produces the hallucinogen psilocybin and is known as the sacred mushroom.\n\nTherefore, pair (C) is the incorrect match.",
    subtopic: "Kingdom Fungi - Economic Importance & Diversity",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 4, // Source #9
    question: "Read the following statements and select the two of them which are **correct** for the members of Basidiomycetes:\n\na. Asexual reproduction takes place by zoospores.\nb. Sexual spores are produced exogenously.\nc. Mycelia are branched and septate.\nd. One of the member is extensively used in biochemical and genetic work.",
    options: [
      "a and c",
      "b and d",
      "b and c",
      "a and d"
    ],
    correctAnswer: 2,
    correctOption: 'c',
    explanation: "Evaluating the statements for Basidiomycetes:\n- **Statement a is incorrect:** Asexual spores are generally not found in Basidiomycetes (zoospores are found in aquatic Phycomycetes).\n- **Statement b is correct:** Basidiospores are produced exogenously on the basidium (usually 4 basidiospores per basidium).\n- **Statement c is correct:** The mycelium of Basidiomycetes is branched and septate with dolipore septa.\n- **Statement d is incorrect:** *Neurospora*, which is extensively used in biochemical and genetic work, belongs to Ascomycetes (sac fungi), not Basidiomycetes.\n\nThus, statements **b and c** are correct.",
    subtopic: "Kingdom Fungi - Basidiomycetes",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 5, // Source #10
    question: "Which of the given fungi are edible and form fruiting bodies also?\n\na. Morels\nb. Truffles\nc. *Agaricus campestris*\nd. *Saccharomyces*\ne. *Neurospora*\nf. *Rhizopus*\ng. *Ustilago*",
    options: [
      "Only a, b, & d",
      "Only a, b, c, d & e",
      "All except d, e, f & g",
      "All except e, f & g"
    ],
    correctAnswer: 2,
    correctOption: 'c',
    explanation: "- **Morels** (*Morchella*) and **Truffles** are edible delicacies belonging to Ascomycetes that form edible ascocarps (fruiting bodies).\n- ***Agaricus campestris*** (field mushroom) is an edible Basidiomycete that produces an umbrella-shaped basidiocarp (fruiting body).\n- ***Saccharomyces*** (yeast) is unicellular and does not form fruiting bodies.\n- ***Neurospora*** is a genetic research tool, not edible.\n- ***Rhizopus*** is bread mould (Phycomycete), lacking complex fruiting bodies and inedible.\n- ***Ustilago*** is a plant pathogen causing smut, not edible.\n\nTherefore, only a, b, and c are edible and form fruiting bodies ('All except d, e, f & g').",
    subtopic: "Kingdom Fungi - Edible Fungi",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 6, // Source #11
    question: "Select the odd one with respect to vegetative reproduction in fungi:",
    options: [
      "Gametangial contact",
      "Fragmentation",
      "Fission",
      "Budding"
    ],
    correctAnswer: 0,
    correctOption: 'a',
    explanation: "According to NCERT, vegetative reproduction in fungi takes place by **fragmentation**, **fission**, and **budding**.\n\n**Gametangial contact** is a method of plasmogamy (sexual reproduction) observed in Oomycetes (*Albugo*, *Pythium*), where male and female gametangia come into contact for transfer of male nuclei through a fertilization tube. Thus, gametangial contact is sexual, not vegetative.",
    subtopic: "Kingdom Fungi - Reproduction",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 7, // Source #12
    question: "How many of the following characteristics is/are related to the class to which the fungus *Aspergillus* belongs?\n\n(a) Terrestrial habitat\n(b) Exogenously produces asexual spores\n(c) Presence of dikaryophase\n(d) Absence of sex organs",
    options: [
      "Four",
      "Two",
      "One",
      "Three"
    ],
    correctAnswer: 3,
    correctOption: 'd',
    explanation: "*Aspergillus* belongs to class **Ascomycetes** (sac fungi).\n\nEvaluating the characteristics for Ascomycetes:\n- **(a) Terrestrial habitat:** Associated (most Ascomycetes are saprophytic, decomposers, or parasites on land).\n- **(b) Exogenously produces asexual spores:** Associated (asexual spores are conidia produced exogenously in chains on conidiophores).\n- **(c) Presence of dikaryophase:** Associated (plasmogamy is followed by an intervening dikaryotic stage, $n+n$, before karyogamy in asci).\n- **(d) Absence of sex organs:** Not associated (sex organs such as antheridia and ascogonia are present; it is in *Basidiomycetes* where sex organs are completely absent).\n\nThus, exactly **three** characteristics (a, b, c) are related to Ascomycetes.",
    subtopic: "Kingdom Fungi - Ascomycetes",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 8, // Source #13
    question: "Match Column I with Column II and select the **correct** option:\n\n| Column I | | Column II |\n| :--- | :--- | :--- |\n| a. *Rhizopus* | (i) | Causes ergot disease |\n| b. *Albugo* | (ii) | Belongs to group that does not have sex organ |\n| c. *Ustilago* | (iii) | It belongs to oomycetes |\n| d. *Claviceps* | (iv) | Sexual reproduction by diploid spore called zygospore |",
    options: [
      "a(iii), b(iv), c(ii), d(i)",
      "a(iv), b(iii), c(ii), d(i)",
      "a(iv), b(iii), c(i), d(ii)",
      "a(ii), b(iii), c(iv), d(i)"
    ],
    correctAnswer: 1,
    correctOption: 'b',
    explanation: "- **a. *Rhizopus*:** Belongs to Zygomycetes (Phycomycetes). A diploid resting spore called a zygospore is formed by the fusion of two gametangia $\\rightarrow$ (iv).\n- **b. *Albugo*:** Belongs to Oomycetes (Phycomycetes), obligate parasite on mustard $\\rightarrow$ (iii).\n- **c. *Ustilago*:** Smut fungus belonging to Basidiomycetes, which lack distinct sex organs $\\rightarrow$ (ii).\n- **d. *Claviceps*:** Ascomycete (*Claviceps purpurea*) that causes ergot disease of rye $\\rightarrow$ (i).\n\nCorrect match: **a(iv), b(iii), c(ii), d(i)**.",
    subtopic: "Kingdom Fungi - Classification & Examples",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 9, // Source #14
    question: "Find the **odd** one with respect to fungal pathogens:",
    options: [
      "Red rot of sugarcane",
      "Red stripe of sugarcane",
      "Late blight of potato",
      "Black rust of wheat"
    ],
    correctAnswer: 1,
    correctOption: 'b',
    explanation: "- **Red rot of sugarcane:** Caused by the fungus *Colletotrichum falcatum* (Deuteromycetes).\n- **Late blight of potato:** Caused by the fungus *Phytophthora infestans* (Phycomycetes/Oomycetes).\n- **Black rust of wheat:** Caused by the fungus *Puccinia graminis* (Basidiomycetes).\n- **Red stripe of sugarcane:** Caused by the bacterium *Pseudomonas rubrilineans* / *Acidovorax avenae*, which is a **bacterial pathogen**, not a fungal pathogen.\n\nHence, Red stripe of sugarcane is the odd one.",
    subtopic: "Kingdom Fungi - Plant Pathology",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 10, // Source #15
    question: "Which of the following statements is **not correct** with respect to the members of the group, imperfect fungi?",
    options: [
      "They reproduce by conidia",
      "They help in mineral cycling",
      "The mycelium is aseptate and coenocytic",
      "They do not form meiospores"
    ],
    correctAnswer: 2,
    correctOption: 'c',
    explanation: "Imperfect fungi (Deuteromycetes) are characterized by:\n- Asexual reproduction by conidia.\n- A large number of members being decomposers of litter that help in mineral cycling.\n- Absence of a sexual stage (no meiosis or meiospores).\n- A **septate and branched** mycelium.\n\nAseptate and coenocytic mycelium is a hallmark of **Phycomycetes**, not Deuteromycetes. Thus, statement (C) is incorrect.",
    subtopic: "Kingdom Fungi - Deuteromycetes",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 11, // Source #16
    question: "Mark the **odd** one with respect to fungi:",
    options: [
      "Unicisternal golgi bodies",
      "Show a great diversity in morphology and habitat",
      "Most of the members are aquatic",
      "Reserve food material is stored in the form of oil and glycogen"
    ],
    correctAnswer: 2,
    correctOption: 'c',
    explanation: "- Fungi are cosmopolitan organisms that prefer **warm, humid terrestrial habitats** (growing in air, soil, water, and on animals and plants). Most members are terrestrial; only primitive groups like Chytrids and some Oomycetes are truly aquatic. Thus, statement (C) is false and odd.\n- Fungal cells typically possess unicisternal dictyosomes (single-cisterna Golgi bodies).\n- Fungi exhibit remarkable diversity in their morphology and habitats.\n- Reserve food materials are stored as glycogen and lipid/oil droplets.",
    subtopic: "Kingdom Fungi - General Characteristics",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 12, // Source #17
    question: "Which of the following matches is **not correct**?\n\n| | Feature | Phycomycetes | Ascomycetes | Basidiomycetes |\n| :--- | :--- | :--- | :--- | :--- |\n| (1) | Mycelium | Aseptate, coenocytic | Septate, branched | Septate, branched |\n| (2) | Asexual spore | Zoospore | Conidia | Generally absent |\n| (3) | Sexual spore | Zygospore | Ascospore | Absent |\n| (4) | Fruiting bodies | Absent | Ascocarp | Basidiocarp |",
    options: [
      "(1)",
      "(2)",
      "(3)",
      "(4)"
    ],
    correctAnswer: 2,
    correctOption: 'c',
    explanation: "In row (3), the sexual spores of Basidiomycetes are listed as 'Absent'. This is **incorrect**:\n- Basidiomycetes form **basidiospores** (sexual spores) exogenously on the basidium following karyogamy and meiosis.\n- It is the *sex organs* that are absent in Basidiomycetes, not sexual spores.\n\nAll other comparative rows (mycelium, asexual spores, fruiting bodies) are correctly stated according to NCERT.",
    subtopic: "Kingdom Fungi - Class Comparison",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 13, // Source #18
    question: "Match Column-I with Column-II and select the **correct** option:\n\n| Column - I | Column - II |\n| :--- | :--- |\n| A. Phycomycetes | i. Exogenously produced sexual spores |\n| B. Ascomycetes | ii. Endogenously produced asexual spores |\n| C. Basidiomycetes | iii. Large number of members are decomposers of litter and help in mineral cycling |\n| D. Deuteromycetes | iv. Commonly known as sac-fungi |",
    options: [
      "A(ii), B(iv), C(i), D(iii)",
      "A(i), B(iv), C(iii), D(ii)",
      "A(ii), B(i), C(iv), D(iii)",
      "A(iii), B(ii), C(i), D(iv)"
    ],
    correctAnswer: 0,
    correctOption: 'a',
    explanation: "- **A. Phycomycetes:** Produce asexual spores (zoospores and aplanospores) endogenously inside a sporangium $\\rightarrow$ (ii).\n- **B. Ascomycetes:** Commonly known as sac-fungi because sexual spores are produced inside sac-like asci $\\rightarrow$ (iv).\n- **C. Basidiomycetes:** Produce sexual spores (basidiospores) exogenously on a club-shaped basidium $\\rightarrow$ (i).\n- **D. Deuteromycetes:** Lack sexual reproduction; a large number are decomposers of litter and help in mineral cycling $\\rightarrow$ (iii).\n\nCorrect match: **A(ii), B(iv), C(i), D(iii)**.",
    subtopic: "Kingdom Fungi - Major Classes",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 14, // Source #19
    question: "Which of the following is/are **odd** with respect to features of club fungi?\n\na. Absence of motile structure\nb. Aseptate mycelium\nc. Best wood decomposer\nd. Exogenous sexual spores",
    options: [
      "Only b",
      "Only b and d",
      "Only a and c",
      "Only d"
    ],
    correctAnswer: 0,
    correctOption: 'a',
    explanation: "Club fungi (Basidiomycetes) are characterized by:\n- **Absence of motile structures:** Motile flagellated stages are completely absent throughout the life cycle (Feature a is correct).\n- **Septate mycelium:** Mycelium is branched and septate with dolipore septa. Aseptate mycelium is found in Phycomycetes, so feature 'b' is **false / odd**.\n- **Wood decomposition:** Basidiomycetes (e.g., bracket fungi, shelf fungi) produce ligninase and cellulase, making them the best wood decomposers in nature (Feature c is correct).\n- **Exogenous sexual spores:** Basidiospores are produced exogenously on sterigmata of basidia (Feature d is correct).\n\nTherefore, **only b** is odd.",
    subtopic: "Kingdom Fungi - Basidiomycetes",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 15, // Source #20
    question: "The members of the kingdom fungi **cannot** function as:",
    options: [
      "Parasites",
      "Symbionts",
      "Photoautotrophs",
      "Heterotrophs"
    ],
    correctAnswer: 2,
    correctOption: 'c',
    explanation: "Fungi are strictly achlorophyllous, eukaryotic heterotrophs. They lack photosynthetic pigments (chlorophylls) and photosynthetic machinery, meaning they **cannot** perform photosynthesis or function as photoautotrophs.\n\nThey function as:\n- **Saprophytes:** Absorbing soluble organic matter from dead substrates.\n- **Parasites:** Living on living plants and animals.\n- **Symbionts:** In lichens (with algae/cyanobacteria) and mycorrhizae (with roots of higher plants).",
    subtopic: "Kingdom Fungi - Nutrition",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 16, // Source #21
    question: "Match Column I with Column II and select the **correct** option:\n\n| | Column I | | Column II |\n| :--- | :--- | :--- | :--- |\n| (a) | Wheat rust | (i) | *Ustilago* |\n| (b) | Bread mould | (ii) | *Albugo* |\n| (c) | Parasitic fungus on mustard | (iii) | *Rhizopus* |\n| (d) | Smut fungus | (iv) | *Puccinia* |",
    options: [
      "a(iii), b(iv), c(i), d(ii)",
      "a(ii), b(iv), c(iii), d(i)",
      "a(iv), b(iii), c(i), d(ii)",
      "a(iv), b(iii), c(ii), d(i)"
    ],
    correctAnswer: 3,
    correctOption: 'd',
    explanation: "- **(a) Wheat rust:** Caused by *Puccinia graminis* $\\rightarrow$ (iv)\n- **(b) Bread mould:** *Rhizopus stolonifer* $\\rightarrow$ (iii)\n- **(c) Parasitic fungus on mustard:** *Albugo candida* $\\rightarrow$ (ii)\n- **(d) Smut fungus:** *Ustilago maydis* / *Ustilago nuda* $\\rightarrow$ (i)\n\nCorrect match: **a(iv), b(iii), c(ii), d(i)**.",
    subtopic: "Kingdom Fungi - Diseases & Examples",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 17, // Source #22
    question: "Parasitic fungi on mustard causing white rust of leaves is:",
    options: [
      "*Albugo*",
      "*Phytophthora*",
      "*Saprolegnia*",
      "*Pythium*"
    ],
    correctAnswer: 0,
    correctOption: 'a',
    explanation: "According to NCERT, white spots seen on mustard leaves are due to a parasitic fungus belonging to Phycomycetes named ***Albugo*** (*Albugo candida*).\n- *Phytophthora infestans* causes late blight of potato.\n- *Pythium debaryanum* causes damping-off of seedlings.\n- *Saprolegnia* is a water mould that attacks fishes.",
    subtopic: "Kingdom Fungi - Phycomycetes",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 18, // Source #23
    question: "Given below are two statements: one is labelled as Assertion (A) and the other is labelled as Reason (R).\n\n**Assertion (A):** White spots seen on mustard leaves are due to a parasitic fungus.\n\n**Reason (R):** Most fungi are heterotrophic and absorb soluble organic matter from dead substrates.\n\nIn the light of the above statements, choose the **correct** option:",
    options: [
      "Both (A) and (R) are true and (R) is the correct explanation of (A)",
      "Both (A) and (R) are true but (R) is NOT the correct explanation of (A)",
      "(A) is true but (R) is false",
      "Both (A) and (R) are false"
    ],
    correctAnswer: 1,
    correctOption: 'b',
    explanation: "- **Assertion (A) is true:** The white blister-like spots on mustard leaves are caused by the obligate biotrophic parasite *Albugo candida*.\n- **Reason (R) is true:** Most fungi are saprophytes, absorbing soluble organic matter from dead substrates.\n- However, Reason (R) defines saprophytic nutrition, whereas *Albugo* on mustard is an obligate parasite feeding on living plant tissue. Hence, Reason (R) does not explain Assertion (A).",
    subtopic: "Kingdom Fungi - Nutrition & Parasitism",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 19, // Source #24
    question: "Given below are two statements:\n\n**Assertion (A):** Members of Ascomycetes and Basidiomycetes have an intervening dikaryotic stage.\n\n**Reason (R):** In these fungi plasmogamy is not immediately followed by karyogamy.\n\nIn the light of the above statements, choose the **correct** answer from the options given below:",
    options: [
      "(A) is true but (R) is false",
      "Both (A) and (R) are true and (R) is the correct explanation of (A)",
      "(A) is false but (R) is true",
      "Both (A) and (R) are true but (R) is NOT the correct explanation of (A)"
    ],
    correctAnswer: 1,
    correctOption: 'b',
    explanation: "- In Ascomycetes and Basidiomycetes, sexual reproduction involves plasmogamy (fusion of naked protoplasts) that is not immediately followed by karyogamy (fusion of haploid nuclei).\n- This delay results in an intervening dikaryotic phase ($n + n$, i.e., two nuclei per cell), termed the **dikaryophase**.\n- The condition is called a **dikaryon**. Later, parental nuclei fuse inside asci/basidia to form a diploid zygote nucleus.\n\nBoth (A) and (R) are true, and (R) provides the exact biological explanation for (A).",
    subtopic: "Kingdom Fungi - Sexual Reproduction",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 20, // Source #25
    question: "Choose the **incorrect** statement with respect to 'Fungi imperfecti':",
    options: [
      "Help in mineral cycling",
      "Lack perfect stage",
      "Reproduce asexually by conidia formation",
      "Have dominant dikaryophase in the life cycle"
    ],
    correctAnswer: 3,
    correctOption: 'd',
    explanation: "Fungi imperfecti (Deuteromycetes) are called imperfect because they completely **lack the perfect (sexual) stage**.\n- Since sexual reproduction and plasmogamy are absent, there is **no dikaryophase** ($n+n$) in their life cycle. Dikaryophase is restricted to Ascomycetes and Basidiomycetes.\n- They reproduce only by asexual spores known as conidia, and many act as decomposers of litter, playing a vital role in mineral cycling.\n\nTherefore, statement (D) is incorrect.",
    subtopic: "Kingdom Fungi - Deuteromycetes",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 21, // Source #26
    question: "Which of the following is known as bread mould?",
    options: [
      "*Neurospora*",
      "*Aspergillus*",
      "Mushroom",
      "*Rhizopus*"
    ],
    correctAnswer: 3,
    correctOption: 'd',
    explanation: "- ***Rhizopus*** (*Rhizopus stolonifer*) is commonly known as the **black bread mould**.\n- *Neurospora* is known as pink/red bread mould, used in genetics.\n- *Aspergillus* is a sac fungus (black/brown mould).\n- Mushroom is *Agaricus* (club fungus).",
    subtopic: "Kingdom Fungi - Phycomycetes",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 22, // Source #27
    question: "Select the **incorrect** statement with respect to *Puccinia*:",
    options: [
      "It is rust causing fungi",
      "Sex organs are present",
      "Mycelium is branched and septate",
      "Vegetative reproduction takes place by fragmentation"
    ],
    correctAnswer: 1,
    correctOption: 'b',
    explanation: "*Puccinia* (wheat rust) belongs to class **Basidiomycetes**.\n- In Basidiomycetes, **sex organs are completely absent**. Plasmogamy occurs by the fusion of two vegetative or somatic cells (somatogamy or spermatization).\n- The mycelium is branched and septate.\n- Vegetative reproduction takes place by fragmentation.\n\nTherefore, the statement 'Sex organs are present' is incorrect.",
    subtopic: "Kingdom Fungi - Basidiomycetes",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 23, // Source #28
    question: "Select the **incorrect** match:",
    options: [
      "*Rhizopus* – Bread mould",
      "*Mucor* – Dung mould",
      "Morels – Edible fungi",
      "*Claviceps* – Weed of laboratory"
    ],
    correctAnswer: 3,
    correctOption: 'd',
    explanation: "- *Rhizopus* is the bread mould.\n- *Mucor* grows on dung and rotting organic matter (pin mould / dung mould).\n- Morels (*Morchella*) are edible delicacies forming ascocarps.\n- **'Weed of the laboratory'** refers to ***Aspergillus*** (or *Penicillium*), because its airborne conidia frequently contaminate microbiological culture plates. *Claviceps* is an ergot-producing parasite of grasses/cereals, not the weed of laboratory.\n\nHence, match (D) is incorrect.",
    subtopic: "Kingdom Fungi - Diversity & Common Names",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 24, // Source #29
    question: "Toadstools are:",
    options: [
      "Known as common mushrooms",
      "Edible mushrooms",
      "Members of Basidiomycetes",
      "Unicellular"
    ],
    correctAnswer: 2,
    correctOption: 'c',
    explanation: "Toadstools (e.g., *Amanita phalloides*, the death cap) are poisonous umbrella-shaped macrofungi belonging to **Basidiomycetes** (club fungi). They are multicellular fleshy basidiocarps, distinguished from edible mushrooms by their toxic alkaloids.",
    subtopic: "Kingdom Fungi - Basidiomycetes",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 25, // Source #30
    question: "Members of kingdom Fungi show great diversity in:\n\n(a) Pigmentation\n(b) Morphology\n(c) Habitat\n(d) Mode of nutrition\n\nThe **correct** ones according to NCERT are:",
    options: [
      "Only (b) and (d)",
      "Only (b) and (c)",
      "(b), (c) and (d)",
      "(a) and (b)"
    ],
    correctAnswer: 1,
    correctOption: 'b',
    explanation: "NCERT Class 11 Biology under Kingdom Fungi explicitly highlights:\n> *'The fungi constitute a unique kingdom of heterotrophic organisms. They show a great diversity in **morphology** and **habitat**.'*\n\nWhile all fungi are heterotrophic (saprophytes, parasites, symbionts), their principal diversity highlighted by NCERT lies in **morphology and habitat** (options b and c).",
    subtopic: "Kingdom Fungi - General Characteristics",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 26, // Source #31
    question: "Early blight and late blight of potato are respectively caused by the members of:",
    options: [
      "Phycomycetes and Ascomycetes",
      "Ascomycetes and Basidiomycetes",
      "Ascomycetes and Deuteromycetes",
      "Deuteromycetes and Phycomycetes"
    ],
    correctAnswer: 3,
    correctOption: 'd',
    explanation: "- **Early blight of potato** is caused by ***Alternaria solani***, which belongs to **Deuteromycetes** (imperfect fungi).\n- **Late blight of potato** is caused by ***Phytophthora infestans***, which belongs to **Phycomycetes** (Oomycetes).\n\nHence, they are caused respectively by members of **Deuteromycetes and Phycomycetes**.",
    subtopic: "Kingdom Fungi - Fungal Diseases",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 27, // Source #32
    question: "Mark the **wrong** statement:",
    options: [
      "Yeast is a unicellular sac fungus that produces edible fruiting bodies",
      "Organism causing sleeping sickness has flagella for locomotion",
      "In *Agaricus*, karyogamy is delayed after plasmogamy",
      "White spots seen on mustard leaves are due to a member of phycomycetes"
    ],
    correctAnswer: 0,
    correctOption: 'a',
    explanation: "- **Statement (A) is wrong:** Yeast (*Saccharomyces*) is a unicellular Ascomycete that reproduces predominantly by budding. Being single-celled, it **does not produce fruiting bodies** (ascocarps).\n- Statement (B) is correct: *Trypanosoma gambiense* causes sleeping sickness and is a flagellated protozoan.\n- Statement (C) is correct: *Agaricus* (Basidiomycete) possesses an extensive dikaryophase where karyogamy is delayed after plasmogamy.\n- Statement (D) is correct: White spots on mustard are caused by *Albugo*, a member of Phycomycetes.",
    subtopic: "Kingdom Fungi - General Features",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 28, // Source #33
    question: "Read the following Assertion (A) and Reason (R) and choose the **correct** option:\n\n**Assertion (A):** In some of the fungi, an intervening dikaryotic stage occurs in their sexual reproduction.\n\n**Reason (R):** Dikaryophase occurs in the members of ascomycetes and basidiomycetes.",
    options: [
      "Both Assertion & Reason are true and the reason is the correct explanation of the assertion",
      "Both Assertion & Reason are true but the reason is NOT the correct explanation of the assertion",
      "Assertion is true statement but Reason is false",
      "Both Assertion and Reason are false statements"
    ],
    correctAnswer: 1,
    correctOption: 'b',
    explanation: "- **Assertion (A) is true:** In Ascomycetes and Basidiomycetes, an intervening dikaryotic stage ($n + n$) occurs between plasmogamy and karyogamy.\n- **Reason (R) is true:** Dikaryophase indeed occurs in Ascomycetes and Basidiomycetes.\n- However, Reason (R) merely names the taxonomic classes displaying this stage. The biological reason *why* an intervening dikaryotic stage occurs is that karyogamy does not immediately follow plasmogamy. Therefore, Reason is true but not the correct explanation of Assertion.",
    subtopic: "Kingdom Fungi - Dikaryophase",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 29, // Source #34
    question: "Read the following statements and select the **correct** option:\n\n**Statement A:** In members of Phycomycetes, asexual reproduction takes place by zoospores or by aplanospores.\n\n**Statement B:** Members of Ascomycetes can be saprophytic, decomposers, parasitic or coprophilous.",
    options: [
      "Only statement A is correct",
      "Only statement B is correct",
      "Both statements A & B are correct",
      "Both statements A & B are incorrect"
    ],
    correctAnswer: 2,
    correctOption: 'c',
    explanation: "- **Statement A is correct:** In Phycomycetes, asexual reproduction takes place by motile zoospores or by non-motile aplanospores produced endogenously in sporangia.\n- **Statement B is correct:** Members of Ascomycetes are saprophytic, decomposers, parasitic, or coprophilous (growing on dung).\n\nBoth statements A and B are correct NCERT facts.",
    subtopic: "Kingdom Fungi - Phycomycetes & Ascomycetes",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 30, // Source #35
    question: "Which of the following is **odd** regarding sexual spores in fungi?",
    options: [
      "Basidiospores",
      "Sporangiospores",
      "Oospores",
      "Ascospores"
    ],
    correctAnswer: 1,
    correctOption: 'b',
    explanation: "- **Sexual spores** in fungi include **oospores**, **ascospores**, and **basidiospores** (produced through meiosis following karyogamy).\n- **Sporangiospores** (such as zoospores and aplanospores) are **asexual spores** produced by mitoses inside a sporangium.\n\nTherefore, Sporangiospores is the odd one.",
    subtopic: "Kingdom Fungi - Spores",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 31, // Source #36
    question: "Select the **correct** features with respect to *Rhizopus*:\n\n(a) Multinucleate and aseptate mycelium is found.\n(b) Sexual reproduction takes place by fusion of zoospores.\n(c) Formation of female sex organ called ascogonium.\n(d) Zygospore is the site of meiosis.\n\nThe **correct** ones are:",
    options: [
      "(a), (b) and (c) only",
      "(b) and (d) only",
      "(a) and (d) only",
      "All are correct except (c)"
    ],
    correctAnswer: 2,
    correctOption: 'c',
    explanation: "- **(a) is correct:** *Rhizopus* belongs to Phycomycetes (Zygomycetes), having coenocytic (multinucleate) and aseptate hyphae.\n- **(b) is incorrect:** Sexual reproduction occurs by gametangial copulation of non-motile gametes forming a zygospore (zoospores are completely absent in *Rhizopus*).\n- **(c) is incorrect:** An ascogonium is a female sex organ found in Ascomycetes, not *Rhizopus*.\n- **(d) is correct:** The zygospore undergoes karyogamy followed by meiosis before germination to produce haploid germ spores.\n\nHence, only **(a) and (d)** are correct.",
    subtopic: "Kingdom Fungi - Phycomycetes",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 32, // Source #37
    question: "The following figure is of a fungus:\n\nWhich of the given statements is **not true** for this fungus?",
    image: "/images/diagrams/biological_classification/test4_q32_q36_aspergillus.jpg",
    options: [
      "It is commonly known as a sac-fungus",
      "It produces conidia endogenously",
      "Its mycelium is branched and septate",
      "It forms fruiting body called ascocarp"
    ],
    correctAnswer: 1,
    correctOption: 'b',
    explanation: "The illustrated diagram depicts the conidiophore of ***Aspergillus*** (NCERT Figure 2.5b), a member of Ascomycetes (sac fungi).\n\nIn *Aspergillus*:\n- It belongs to Ascomycetes (commonly known as sac-fungi).\n- Its mycelium is branched and septate.\n- It forms fruiting bodies called ascocarps during sexual reproduction.\n- Asexual reproduction occurs by conidia, which are produced **exogenously** in chains on the sterigmata/phialides of conidiophores (not endogenously).\n\nTherefore, statement (B) is false.",
    subtopic: "Kingdom Fungi - Ascomycetes",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 33, // Source #38
    question: "Given below are two statements: one is labelled as Assertion (A) and the other is labelled as Reason (R).\n\n**Assertion (A):** Fungi are cosmopolitan and occur in air, water, soil and on animals and plants.\n\n**Reason (R):** Fungi prefer to grow in cold and humid regions and show great diversity in morphology.\n\nIn the light of the above statements, choose the **correct** option:",
    options: [
      "Both (A) and (R) are true and (R) is the correct explanation of (A)",
      "Both (A) and (R) are true but (R) is NOT the correct explanation of (A)",
      "(A) is true but (R) is false",
      "(A) is false but (R) is true"
    ],
    correctAnswer: 2,
    correctOption: 'c',
    explanation: "- **Assertion (A) is true:** Fungi are cosmopolitan and occur in air, water, soil, and on animals and plants.\n- **Reason (R) is false:** Fungi prefer to grow in **warm and humid** places (not cold and humid regions). This is why perishable foods are stored in refrigerators (cold environment) to retard fungal spoilage.\n\nTherefore, (A) is true but (R) is false.",
    subtopic: "Kingdom Fungi - Habitat & Conditions",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 34, // Source #39
    question: "Identify **A**, **B** and **C** in the given diagram representing members of Kingdom Fungi:",
    image: "/images/diagrams/biological_classification/test4_q34_fungi_types.jpg",
    options: [
      "A = *Mucor*, B = *Aspergillus*, C = *Agaricus*",
      "A = *Mucor*, B = *Agaricus*, C = *Aspergillus*",
      "A = *Agaricus*, B = *Mucor*, C = *Aspergillus*",
      "A = *Agaricus*, B = *Aspergillus*, C = *Mucor*"
    ],
    correctAnswer: 0,
    correctOption: 'a',
    explanation: "Referring to NCERT Class 11 Biology Figure 2.5 (Fungi):\n- **(A)** represents ***Mucor*** (Phycomycete), characterized by an unbranched erect sporangiophore bearing a terminal globose sporangium.\n- **(B)** represents ***Aspergillus*** (Ascomycete), showing an erect conidiophore with a swollen terminal vesicle bearing sterigmata and chains of exogenous conidia.\n- **(C)** represents ***Agaricus*** (Basidiomycete), showing the typical umbrella-shaped mushroom basidiocarp comprising stipe, annulus, and pileus with gills.\n\nHence, A = *Mucor*, B = *Aspergillus*, C = *Agaricus*.",
    subtopic: "Kingdom Fungi - Identification & Morphology",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 35, // Source #40
    question: "State true (**T**) or false (**F**) for the following statements and select the **correct** option:\n\nA. Deuteromycetes do not have sexual stage in their life.\nB. *Ustilago* is a member of Phycomycetes.\nC. Conidiophore contains endogenously produced asexual spores.\n\n| | A | B | C |\n| :--- | :--- | :--- | :--- |\n| (1) | T | F | T |\n| (2) | F | T | T |\n| (3) | T | F | F |\n| (4) | F | T | F |",
    options: [
      "(1)",
      "(2)",
      "(3)",
      "(4)"
    ],
    correctAnswer: 2,
    correctOption: 'c',
    explanation: "- **Statement A is True (T):** Deuteromycetes are commonly known as imperfect fungi because only the asexual or vegetative phases are known (sexual stage is absent).\n- **Statement B is False (F):** *Ustilago* (smut fungus) belongs to Basidiomycetes, not Phycomycetes.\n- **Statement C is False (F):** Conidiophores bear conidia **exogenously** at their tips, not endogenously.\n\nThus, A = T, B = F, C = F $\\rightarrow$ Row (3).",
    subtopic: "Kingdom Fungi - General Statements",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 36, // Source #41
    question: "The following figure represents a representative sac-fungus (*Aspergillus*):\n\nWhich of the given statements is **not true** for this fungus?",
    image: "/images/diagrams/biological_classification/test4_q32_q36_aspergillus.jpg",
    options: [
      "It is commonly known as a sac-fungus",
      "It produces conidia endogenously",
      "Its mycelium is branched and septate",
      "It forms fruiting body called ascocarp"
    ],
    correctAnswer: 1,
    correctOption: 'b',
    explanation: "*Aspergillus* is an Ascomycete (sac-fungus) with branched, septate hyphae.\n- Asexual reproduction takes place by **conidia**, which are produced **exogenously** on specialized hyphae called conidiophores.\n- Statement (B) claims that it produces conidia endogenously, which is biologically incorrect (endogenous spores are produced in sporangia, as in *Rhizopus* and *Mucor*).\n\nTherefore, statement (B) is not true.",
    subtopic: "Kingdom Fungi - Ascomycetes",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 37, // Source #42
    question: "Among the given examples, how many fungi produce conidia?\n\n> *Mucor*, *Claviceps*, *Aspergillus*, *Ustilago*, *Trichoderma*, *Alternaria*, *Rhizopus*, *Puccinia*, *Agaricus*",
    options: [
      "One",
      "Four",
      "Six",
      "Two"
    ],
    correctAnswer: 1,
    correctOption: 'b',
    explanation: "Conidia are the asexual non-motile spores characteristic of **Ascomycetes** and **Deuteromycetes**.\n\nAnalyzing each fungus:\n- *Mucor*: Phycomycetes $\\rightarrow$ Produces sporangiospores (No conidia)\n- ***Claviceps***: Ascomycetes $\\rightarrow$ **Produces conidia** (sphacelia stage)\n- ***Aspergillus***: Ascomycetes $\\rightarrow$ **Produces conidia**\n- *Ustilago*: Basidiomycetes $\\rightarrow$ No conidia\n- ***Trichoderma***: Deuteromycetes $\\rightarrow$ **Produces conidia**\n- ***Alternaria***: Deuteromycetes $\\rightarrow$ **Produces conidia**\n- *Rhizopus*: Phycomycetes $\\rightarrow$ Produces sporangiospores (No conidia)\n- *Puccinia*: Basidiomycetes $\\rightarrow$ No conidia\n- *Agaricus*: Basidiomycetes $\\rightarrow$ No conidia\n\nExactly **four** fungi (*Claviceps*, *Aspergillus*, *Trichoderma*, *Alternaria*) produce conidia.",
    subtopic: "Kingdom Fungi - Asexual Reproduction",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 38, // Source #43
    question: "How many of the following pairs are **correctly** matched?\n\na. Aseptate and coenocytic mycelium – *Albugo*\nb. White rust causing fungi – *Puccinia*\nc. Unicellular sac fungi – Yeast\nd. Endogenous asexual spores – *Trichoderma*\ne. Sex organs are absent – Puffballs",
    options: [
      "Three",
      "Five",
      "Two",
      "Four"
    ],
    correctAnswer: 0,
    correctOption: 'a',
    explanation: "Evaluating each pair:\n- **a. Aseptate and coenocytic mycelium – *Albugo*:** Correct (*Albugo* is a Phycomycete with coenocytic hyphae).\n- **b. White rust causing fungi – *Puccinia*:** Incorrect (*Puccinia* causes rust of wheat; white rust of mustard is caused by *Albugo*).\n- **c. Unicellular sac fungi – Yeast:** Correct (Yeast/*Saccharomyces* is a unicellular Ascomycete).\n- **d. Endogenous asexual spores – *Trichoderma*:** Incorrect (*Trichoderma* is a Deuteromycete producing exogenous conidia).\n- **e. Sex organs are absent – Puffballs:** Correct (Puffballs belong to Basidiomycetes, in which sex organs are completely absent).\n\nTherefore, exactly **three** pairs (a, c, e) are correctly matched.",
    subtopic: "Kingdom Fungi - Comparative Taxonomy",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 39, // Source #44
    question: "Read the following characteristics with respect to the class of the organism responsible for causing white rust of mustard:\n\na. Heterotrophic mode of nutrition.\nb. Aseptate and coenocytic mycelium.\nc. Presence of polysaccharides in the cell wall.\nd. Reproduction by non-motile, sexual spores, which are produced endogenously on dikaryotic hyphae.\ne. Occurrence of dikaryophase in their life.\n\nSelect the **correct** answer from the following options:",
    options: [
      "a, c and d are true",
      "b, d and e are true",
      "All are true except d",
      "a, b and c are true"
    ],
    correctAnswer: 3,
    correctOption: 'd',
    explanation: "The organism causing white rust of mustard is ***Albugo candida***, which belongs to **Phycomycetes** (Oomycetes).\n\nEvaluating the characteristics for Phycomycetes:\n- **a is true:** All fungi are heterotrophic (specifically, *Albugo* is an obligate parasite).\n- **b is true:** Phycomycetes possess aseptate and coenocytic (multinucleate) mycelium.\n- **c is true:** Cell walls contain polysaccharides (cellulose/glucans in Oomycetes, chitin in other fungi).\n- **d is false:** Sexual spores are oospores formed by oogamous gametangial contact; dikaryotic hyphae are absent.\n- **e is false:** Dikaryophase ($n+n$) is absent in Phycomycetes (it occurs only in Ascomycetes and Basidiomycetes).\n\nTherefore, **a, b, and c are true**.",
    subtopic: "Kingdom Fungi - Phycomycetes",
    difficulty: "hard",
    type: "single"
  },
  {
    index: 40, // Source #45
    question: "Select the **incorrect** statement with respect to fungi which reproduce asexually by exogenous spores and sexually by endogenous spores:",
    options: [
      "May be decomposers or parasites",
      "Do not possess delayed karyogamy",
      "Motile structures are absent in the life cycle",
      "One of its member is extensively used in biochemical and genetic work."
    ],
    correctAnswer: 1,
    correctOption: 'b',
    explanation: "Fungi that reproduce asexually by exogenous spores (conidia) and sexually by endogenous spores (ascospores inside asci) are **Ascomycetes** (sac fungi).\n\nIn Ascomycetes:\n- They can be saprophytic, decomposers, coprophilous, or parasitic (Option A is true).\n- Plasmogamy is **not immediately followed by karyogamy**, creating an intervening dikaryotic stage ($n+n$). Thus, they **do possess delayed karyogamy**. Statement (B) claims they do not possess delayed karyogamy, which is **incorrect**.\n- Flagellated motile structures are absent (Option C is true).\n- *Neurospora crassa* is extensively used in genetics and biochemistry (Option D is true).",
    subtopic: "Kingdom Fungi - Ascomycetes",
    difficulty: "hard",
    type: "single"
  },
  {
    index: 41, // Source #46
    question: "Plasmogamy, dikaryophase, karyogamy, meiosis.\n\nAll the above given events can be seen in the sexual life cycle of:",
    options: [
      "Smut fungi and bracket fungi",
      "Morels and bread mould",
      "Rust fungi and dung mould",
      "Sac fungi and algal fungi"
    ],
    correctAnswer: 0,
    correctOption: 'a',
    explanation: "An intervening **dikaryophase** ($n+n$) occurs only in **Ascomycetes** and **Basidiomycetes**.\n\n- In Option (A): Smut fungi (*Ustilago*) and bracket fungi are both **Basidiomycetes**. Both undergo plasmogamy (somatogamy), establish an extensive dikaryophase ($n+n$ secondary mycelium), perform karyogamy in basidia, and undergo meiosis to form basidiospores. Thus, both show all four events.\n- Bread mould (*Rhizopus*), dung mould (*Mucor*), and algal fungi (Phycomycetes) in options B, C, and D lack a dikaryophase.\n\nTherefore, only (A) is correct.",
    subtopic: "Kingdom Fungi - Sexual Life Cycle",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 42, // Source #47
    question: "Which of the following statements is **incorrect** with respect to fungi?",
    options: [
      "Like yeast, fungi are filamentous and body consist of long, slender thread like structure called hyphae.",
      "Asexual reproduction in fungi is by spores such as conidia, sporangiospores and zoospores.",
      "Nutrition is heterotrophic which includes saprophytes and parasites.",
      "Fusion of protoplasms between two motile or non-motile gametes is called plasmogamy."
    ],
    correctAnswer: 0,
    correctOption: 'a',
    explanation: "NCERT Class 11 Biology explicitly states:\n> *'With the exception of yeasts which are unicellular, fungi are filamentous. Their bodies consist of long, slender thread-like structures called hyphae.'*\n\nYeasts are **unicellular**, NOT filamentous! Statement (A) erroneously states 'Like yeast, fungi are filamentous...', which is biologically incorrect.",
    subtopic: "Kingdom Fungi - General Features",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 43, // Source #48
    question: "Read the given statements and choose the **correct** option:\n\n**Statement A:** Mycorrhiza is a symbiotic association of fungi with roots of higher plants.\n\n**Statement B:** Some members of fungi imperfecti are saprophytes or parasites while large number of them are decomposers of litter and help in mineral cycling.",
    options: [
      "Only statement A is correct",
      "Only statement B is correct",
      "Both statements A and B are correct",
      "Both statements A and B are incorrect"
    ],
    correctAnswer: 2,
    correctOption: 'c',
    explanation: "- **Statement A is correct:** Fungi live symbiotically with roots of higher plants (gymnosperms and angiosperms) forming mycorrhizae (e.g., *Glomus* with *Pinus*).\n- **Statement B is correct:** In Deuteromycetes (fungi imperfecti), some members are saprophytes or parasites, while a large number are decomposers of litter and play a critical role in mineral cycling.\n\nBoth statements A and B are verbatim NCERT facts.",
    subtopic: "Kingdom Fungi - Symbiosis & Deuteromycetes",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 44, // Source #49
    question: "Read the following statements and select the **correct** option:\n\n**Statement-A:** Members of basidiomycetes do not reproduce sexually.\n\n**Statement-B:** Members of basidiomycetes do not have sex organs.",
    options: [
      "A is true but B is false",
      "B is true but A is false",
      "Both A and B are true",
      "Both A and B are false"
    ],
    correctAnswer: 1,
    correctOption: 'b',
    explanation: "- **Statement-A is false:** Members of Basidiomycetes **do reproduce sexually**. Sexual reproduction culminates in the formation of basidiospores through karyogamy and meiosis inside the basidium.\n- **Statement-B is true:** Although they reproduce sexually, **sex organs are completely absent**. Plasmogamy is achieved through the fusion of two vegetative or somatic cells of different strains (somatogamy).\n\nTherefore, **B is true but A is false**.",
    subtopic: "Kingdom Fungi - Basidiomycetes",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 45, // Source #50
    question: "In basidiomycetes, the dominant phase of life cycle is:",
    options: [
      "Dikaryotic primary mycelium",
      "Monokaryotic primary mycelium",
      "Dikaryotic secondary mycelium",
      "Monokaryotic secondary mycelium"
    ],
    correctAnswer: 2,
    correctOption: 'c',
    explanation: "In Basidiomycetes:\n- Germination of a basidiospore produces a short-lived **primary mycelium** with monokaryotic ($n$) cells.\n- Somatogamy (fusion of two compatible vegetative hyphae) leads to the formation of the **secondary mycelium**, which is **dikaryotic** ($n + n$) and bears clamp connections.\n- The secondary mycelium is perennial, long-lived, profusely branched, and forms the dominant vegetative phase of the life cycle, eventually aggregating to produce basidiocarps (fruiting bodies).\n\nTherefore, the dominant phase is the **dikaryotic secondary mycelium**.",
    subtopic: "Kingdom Fungi - Basidiomycetes Life Cycle",
    difficulty: "medium",
    type: "single"
  }
];

async function run() {
  const client = new MongoClient(uri);
  try {
    await client.connect();
    const db = client.db();
    const qbCol = db.collection('questionBank');
    const testCol = db.collection('testPapers');

    console.log(`Starting Central Question Bank insertion for ${rawQuestions.length} questions...`);
    const questionIds = [];

    for (const q of rawQuestions) {
      const commercialId = `NEET-BOT-BC4-${String(q.index).padStart(3, '0')}`;
      const doc = {
        commercialId,
        question: q.question,
        text: q.question,
        options: q.options,
        correctAnswer: q.correctAnswer,
        correctOption: q.correctOption,
        explanation: q.explanation,
        subject: SUBJECT,
        department: DEPARTMENT,
        chapter: CHAPTER,
        subtopic: q.subtopic,
        topic: q.subtopic,
        classGrade: CLASS_GRADE,
        difficulty: q.difficulty,
        examType: 'neet',
        type: q.type,
        isActive: true,
        status: 'published',
        source: 'Self',
        updatedAt: new Date()
      };

      if (q.image) {
        doc.image = q.image;
        doc.img = q.image;
      }

      const res = await qbCol.findOneAndUpdate(
        { commercialId },
        {
          $set: doc,
          $setOnInsert: { createdAt: new Date() }
        },
        { upsert: true, returnDocument: 'after' }
      );

      const savedDoc = res && res._id ? res : await qbCol.findOne({ commercialId });
      questionIds.push(savedDoc._id);
      console.log(`Saved Q${q.index} (${commercialId}) -> _id: ${savedDoc._id}`);
    }

    console.log(`\nAll ${questionIds.length} questions upserted into questionBank.`);

    // Test Paper document
    const testDoc = {
      testId: TEST_ID,
      title: 'Biological Classification — Practice Test 4',
      subject: DEPARTMENT, // Botany
      department: DEPARTMENT,
      chapter: CHAPTER,
      chapters: [CHAPTER],
      subtopic: 'Practice Test 4 (Kingdom Fungi & Classification)',
      classGrade: CLASS_GRADE,
      exam: 'NEET',
      examType: 'neet',
      category: 'neet',
      type: 'CHAPTER',
      testType: 'CHAPTER',
      testNum: 4,
      difficulty: 'Medium',
      difficultyTier: 'Practice Test 4',
      duration: 60,
      totalMarks: 180,
      questionsCount: 45,
      targetQuestionsCount: 45,
      questions: questionIds,
      isSpecial: false,
      isLive: true,
      status: 'PUBLISHED',
      updatedAt: new Date()
    };

    await testCol.findOneAndUpdate(
      { testId: TEST_ID },
      {
        $set: testDoc,
        $setOnInsert: { createdAt: new Date() }
      },
      { upsert: true }
    );

    console.log(`\nSuccessfully created/updated testPaper [${TEST_ID}] with ${questionIds.length} questions.`);

    // Verification
    const createdTest = await testCol.findOne({ testId: TEST_ID });
    console.log('Verification in MongoDB testPapers:');
    console.log(`- Title: ${createdTest.title}`);
    console.log(`- Subject: ${createdTest.subject}`);
    console.log(`- Chapter: ${createdTest.chapter}`);
    console.log(`- Total Questions: ${createdTest.questions.length}`);
    console.log(`- Status: ${createdTest.status}`);

  } catch (err) {
    console.error('Error running test creation script:', err);
    process.exit(1);
  } finally {
    await client.close();
  }
}

run();
