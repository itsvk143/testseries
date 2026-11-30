import { MongoClient, ObjectId } from 'mongodb';
import dotenv from 'dotenv';

dotenv.config({ path: '.env.local' });

const uri = process.env.MONGODB_URI;
const TEST_ID = 'neet-CHAPTER-Zoology-Body-Fluids-and-Circulation-11-TEST-3';
const SUBJECT = 'Zoology';
const CHAPTER = 'Body Fluids and Circulation';
const CLASS_GRADE = '11';

const rawQuestions = [
  {
    index: 1,
    question: "Incomplete double circulation cannot be observed in which of the following animals?",
    options: ["Frogs", "Lizards", "Fishes", "Snakes"],
    correctAnswer: 2,
    correctOption: 'c',
    explanation: "In fishes, a two-chambered heart pumps deoxygenated blood to the gills where it is oxygenated and circulated directly to the body tissues before returning to the heart (single circulation). Amphibians (e.g., frogs) and reptiles (e.g., lizards, snakes, except crocodiles) have a three-chambered heart where oxygenated and deoxygenated blood mix in the single ventricle, exhibiting incomplete double circulation.",
    subtopic: "Lymph & Circulatory Pathways",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 2,
    question: "In amphibians, the left atrium of their heart receives oxygenated blood from all of the following structures, except:",
    options: ["Skin", "Lungs", "Gills", "Liver"],
    correctAnswer: 3,
    correctOption: 'd',
    explanation: "In amphibians, gas exchange occurs across the skin (cutaneous respiration), lungs (pulmonary respiration), and gills (in larval stages). Oxygenated blood from these respiratory organs returns to the left atrium of the heart. The liver is a metabolic organ and does not oxygenate blood.",
    subtopic: "Human Heart Anatomy & Cardiac Cycle",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 3,
    question: "Listed below are some features:\n\n(a) Endodermally derived\n(b) Located in the thoracic cavity\n(c) Protected by a double-walled pleural membrane\n(d) Avascular and muscular\n\nHow many of the above mentioned features is/are not associated with the human heart?",
    options: ["Two", "One", "Four", "Three"],
    correctAnswer: 3,
    correctOption: 'd',
    explanation: "Analyzing the features with respect to the human heart:\n- (a) Heart is **mesodermally** derived (not endodermal) — Not associated.\n- (b) Heart is located in the thoracic cavity between the lungs — Associated.\n- (c) Heart is protected by a double-walled **pericardial membrane** (pleural membrane covers the lungs) — Not associated.\n- (d) Heart is highly **vascularized** (coronary circulation) and muscular — Not associated.\n\nTherefore, exactly three features (a, c, d) are not associated with the human heart.",
    subtopic: "Human Heart Anatomy & Cardiac Cycle",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 4,
    question: "In the human heart, the right and the left atria remain separated by a:",
    options: ["Thin fibrous wall", "Thick collagenous wall", "Thick elastic layer", "Thin muscular wall"],
    correctAnswer: 3,
    correctOption: 'd',
    explanation: "According to NCERT, a thin, muscular wall called the interatrial septum separates the right and the left atria, whereas a thick-walled interventricular septum separates the left and the right ventricles.",
    subtopic: "Human Heart Anatomy & Cardiac Cycle",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 5,
    question: "Complete the analogy by selecting the correct option with respect to a healthy adult human:\n\nLeucocytes : $6000-8000\\text{ mm}^{-3}\\text{ of blood}$ :: _____ : $1,50,000-3,50,000\\text{ mm}^{-3}\\text{ of blood}$",
    options: ["Lymphocytes", "Thrombocytes", "Monocytes", "Erythrocytes"],
    correctAnswer: 1,
    correctOption: 'b',
    explanation: "In a healthy adult human, platelets (also called thrombocytes) normally range between $1,50,000-3,50,000\\text{ mm}^{-3}$ of blood. Erythrocytes count $5-5.5\\text{ million mm}^{-3}$, while leucocytes count $6000-8000\\text{ mm}^{-3}$.",
    subtopic: "Blood Composition, Groups (ABO, Rh) & Coagulation",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 6,
    question: "Which of the following plasma proteins are primarily involved in defense mechanisms of the body?",
    options: ["Albumins", "Fibrinogens", "Thrombins", "Globulins"],
    correctAnswer: 3,
    correctOption: 'd',
    explanation: "Plasma proteins consist of albumins, globulins, and fibrinogens. Globulins (specifically immunoglobulins or antibodies) are primarily involved in the immune defense mechanisms of the body. Albumins maintain osmotic balance, while fibrinogens are needed for blood clotting.",
    subtopic: "Blood Composition, Groups (ABO, Rh) & Coagulation",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 7,
    question: "Select the **correct** match with respect to the human heart:",
    options: ["Dorsal aorta – Carries deoxygenated blood", "Tricuspid valve – Formed of three fibrous cusps", "Bicuspid valve – Guards the opening between the left atrium and the left ventricle", "AV node – Located in the upper right corner of left ventricle"],
    correctAnswer: 2,
    correctOption: 'c',
    explanation: "- The bicuspid (mitral) valve guards the opening between the left atrium and left ventricle.\n- Dorsal aorta carries oxygenated blood to systemic tissues.\n- The tricuspid valve consists of three muscular flaps/cusps and guards the right atrioventricular orifice.\n- The AV node is located in the lower left corner of the right atrium close to the atrio-ventricular septum.",
    subtopic: "Human Heart Anatomy & Cardiac Cycle",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 8,
    question: "If the cardiac output of a man is $6050\\text{ mL per minute}$ and stroke volume is $55\\text{ mL}$, calculate the duration of each cardiac cycle in this scenario and select the **correct** option:",
    options: ["$0.8\\text{ s}$", "$0.54\\text{ s}$", "$0.64\\text{ s}$", "$0.74\\text{ s}$"],
    correctAnswer: 1,
    correctOption: 'b',
    explanation: "$\\text{Cardiac Output} = \\text{Stroke Volume} \\times \\text{Heart Rate}$\n\n$$\\text{Heart Rate} = \\frac{\\text{Cardiac Output}}{\\text{Stroke Volume}} = \\frac{6050\\text{ mL/min}}{55\\text{ mL}} = 110\\text{ beats/min}$$\n\nDuration of each cardiac cycle:\n\n$$\\text{Duration} = \\frac{60\\text{ seconds}}{\\text{Heart Rate}} = \\frac{60}{110} \\approx 0.545\\text{ s} \\approx 0.54\\text{ s}$$",
    subtopic: "Human Heart Anatomy & Cardiac Cycle",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 9,
    question: "Select the **incorrect** statement with respect to heart sounds:",
    options: ["The second heart sound is of short duration in comparison to the first heart sound.", "The first heart sound (lub) appears during the contraction of ventricles.", "The second heart sound (dub) appears during atrial systole.", "First heart sound is low pitched in comparison to the second heart sound."],
    correctAnswer: 2,
    correctOption: 'c',
    explanation: "The second heart sound ('dub') is produced by the closure of the semilunar valves at the onset of ventricular diastole, not during atrial systole. The first heart sound ('lub') is low-pitched, longer in duration ($0.15\\text{ s}$), and associated with the closure of the tricuspid and bicuspid valves during ventricular systole.",
    subtopic: "Human Heart Anatomy & Cardiac Cycle",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 10,
    question: "In humans, under normal physiological conditions, both the ventricles pump out about:",
    options: ["$5\\text{ L of blood per minute}$", "$70\\text{ mL of blood per minute}$", "$10\\text{ L of blood per minute}$", "$140\\text{ mL of blood per minute}$"],
    correctAnswer: 2,
    correctOption: 'c',
    explanation: "Each ventricle pumps out approximately $70\\text{ mL}$ of blood per stroke, which equals about $5\\text{ L}$ of blood per minute (cardiac output of each ventricle). Therefore, both ventricles together pump out a total volume of $5\\text{ L} + 5\\text{ L} = 10\\text{ L}$ of blood per minute ($5\\text{ L}$ into the pulmonary circuit and $5\\text{ L}$ into the systemic circuit).",
    subtopic: "Human Heart Anatomy & Cardiac Cycle",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 11,
    question: "The flow of blood into the ventricles increases by about ___ by the simultaneous atrial contraction caused due to the action potentials generated by the SAN.\n\nSelect the option to fill in the blank **correctly**:",
    options: ["$70\\%$", "$30\\%$", "$45\\%$", "$55\\%$"],
    correctAnswer: 1,
    correctOption: 'b',
    explanation: "During joint diastole, about $70\\%$ of ventricular filling occurs passively through open AV valves. The SAN then generates an action potential that stimulates simultaneous atrial contraction (atrial systole), which increases the flow of blood into the ventricles by about $30\\%$.",
    subtopic: "Human Heart Anatomy & Cardiac Cycle",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 12,
    question: "The deposits of calcium, fats, cholesterol, and fibrous tissues make the lumen of which of the following blood vessels narrower and causes coronary artery disease?",
    options: ["Vessels that supply blood to the abdominal muscle", "Vessels that supply blood to liver", "Vessels that supply blood to heart muscle", "Vessels that supply blood to GI tract"],
    correctAnswer: 2,
    correctOption: 'c',
    explanation: "Coronary Artery Disease (CAD), also known as atherosclerosis, specifically affects the coronary arteries that supply blood and oxygen to the heart muscle (myocardium). It is caused by deposition of lipids, cholesterol, calcium, and fibrous tissue inside the arterial lumen.",
    subtopic: "Regulation of Cardiac Activity & Circulatory Disorders",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 13,
    question: "Observe the features/functions listed below:\n\n(a) Transports oxygen to the brain\n(b) Contains lymphocytes\n(c) Absorbs fats through lacteals\n(d) Has mineral distribution different from that of plasma\n\nWhich of the above listed features/functions are not associated with lymph?",
    options: ["(a) and (c) only", "(a) and (d) only", "(b) and (d) only", "(b) and (c) only"],
    correctAnswer: 1,
    correctOption: 'b',
    explanation: "- Feature (a): Oxygen transport to the brain is carried out by erythrocytes in arterial blood, not by lymph. Thus, (a) is NOT associated.\n- Feature (b): Lymph contains specialized lymphocytes responsible for immune responses. Thus, (b) is associated.\n- Feature (c): Fats are absorbed through lymph in specialized lymphatic capillaries (lacteals) in the intestinal villi. Thus, (c) is associated.\n- Feature (d): NCERT explicitly states that lymph has the same mineral distribution as that in plasma. Thus, (d) is NOT associated.\n\nTherefore, features (a) and (d) only are not associated with lymph.",
    subtopic: "Lymph & Circulatory Pathways",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 14,
    question: "Given below are two statements: one is labelled as Assertion (A) and the other is labelled as Reason (R).\n\n**Assertion (A):** Serum as well as plasma cannot be coagulated.\n\n**Reason (R):** Clotting factors are absent in serum and plasma.\n\nIn the light of the above statements, choose the **correct** option:",
    options: ["Both (A) and (R) are true, but (R) does not explain (A) correctly", "Both (A) and (R) are true and (R) explains (A) correctly", "(A) is true but (R) is false", "Both (A) and (R) are false"],
    correctAnswer: 3,
    correctOption: 'd',
    explanation: "Plasma contains inactive clotting factors (fibrinogen, prothrombin, etc.) and can coagulate upon activation of the clotting cascade. Serum is plasma without clotting factors ($\\text{Serum} = \\text{Plasma} - \\text{Clotting factors}$) and therefore cannot coagulate. Because clotting factors are present in plasma and absent only in serum, both Assertion (A) and Reason (R) are false.",
    subtopic: "Blood Composition, Groups (ABO, Rh) & Coagulation",
    difficulty: "hard",
    type: "ASSERTION_REASON"
  },
  {
    index: 15,
    question: "Match **Column I** with **Column II** and select the **correct** option with respect to a standard ECG:\n\n| Column I | Column II |\n| :--- | :--- |\n| (a) P-wave | (i) Return of ventricles from excited to normal state |\n| (b) T-wave | (ii) Initiation of ventricular contraction |\n| (c) QRS complex | (iii) Contraction of both the atria |\n\nChoose the correct match from the options below:",
    options: ["(a)-(i), (b)-(ii), (c)-(iii)", "(a)-(ii), (b)-(iii), (c)-(i)", "(a)-(iii), (b)-(i), (c)-(ii)", "(a)-(iii), (b)-(ii), (c)-(i)"],
    correctAnswer: 2,
    correctOption: 'c',
    explanation: "In a standard electrocardiogram (ECG):\n- **P-wave** represents atrial depolarization, which leads to contraction of both atria $\\rightarrow$ (iii).\n- **QRS complex** represents ventricular depolarization, which initiates ventricular contraction $\\rightarrow$ (ii).\n- **T-wave** represents ventricular repolarization, which marks the return of ventricles from excited to normal state $\\rightarrow$ (i).\n\nHence, the correct match is (a)-(iii), (b)-(i), (c)-(ii).",
    subtopic: "Electrocardiogram (ECG) & Double Circulation",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 16,
    question: "All of the following can increase the heart rate and the strength of ventricular contraction, **except**:",
    options: ["Neural signals through sympathetic nerves", "Parasympathetic neural signals", "Release of epinephrine", "An excess of calcium ions"],
    correctAnswer: 1,
    correctOption: 'b',
    explanation: "Parasympathetic neural signals (via the vagus nerve and acetylcholine) decrease the heart rate, slow the speed of conduction of action potentials, and decrease cardiac output. In contrast, sympathetic stimulation, epinephrine (adrenaline), and elevated extracellular $\\text{Ca}^{2+}$ concentrations increase heart rate and contractility.",
    subtopic: "Regulation of Cardiac Activity & Circulatory Disorders",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 17,
    question: "In humans, blood is transported from the gastrointestinal tract to the liver through _____ before it is sent to the heart.\n\nSelect the option to fill the blank **correctly**:",
    options: ["Hepatic vein", "Pulmonary vein", "Hepatic portal vein", "Hepatic artery"],
    correctAnswer: 2,
    correctOption: 'c',
    explanation: "The hepatic portal system is a specialized vascular arrangement where the hepatic portal vein collects deoxygenated, nutrient-rich blood from the digestive tract (stomach and intestines) and delivers it to the liver before returning to the systemic circulation via the hepatic veins and inferior vena cava.",
    subtopic: "Lymph & Circulatory Pathways",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 18,
    question: "Read the given statements and select the **correct** option:\n\n**Statement A:** Though the human heart is autoexcitable, its function can be moderated by neural and hormonal mechanisms.\n\n**Statement B:** The pulmonary circulation starts by the pumping of oxygenated blood from the right ventricle.",
    options: ["Both statements A and B are incorrect", "Both statements A and B are correct", "Only statement A is incorrect", "Only statement B is incorrect"],
    correctAnswer: 3,
    correctOption: 'd',
    explanation: "- Statement A is correct: The human heart is myogenic and autoexcitable, but sympathetic/parasympathetic nerves from the medulla and hormones from the adrenal medulla modulate cardiac rate and stroke volume.\n- Statement B is incorrect: Pulmonary circulation begins with the pumping of **deoxygenated** blood from the right ventricle into the pulmonary artery (not oxygenated blood).\n\nTherefore, only statement B is incorrect.",
    subtopic: "Regulation of Cardiac Activity & Circulatory Disorders",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 19,
    question: "In humans, which of the following pairs of formed elements are able to engulf foreign organisms entering the body?",
    options: ["Lymphocytes and erythrocytes", "Eosinophils and monocytes", "Monocytes and erythrocytes", "Neutrophils and monocytes"],
    correctAnswer: 3,
    correctOption: 'd',
    explanation: "Neutrophils and monocytes are the major phagocytic leucocytes in circulating human blood. They actively migrate to infection sites and engulf, digest, and destroy invading microorganisms.",
    subtopic: "Blood Composition, Groups (ABO, Rh) & Coagulation",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 20,
    question: "A formed element usually with a three-lobed nucleus and involved in inflammatory reactions secretes all of the following, **except**:",
    options: ["Serotonin", "Lymph", "Histamine", "Heparin"],
    correctAnswer: 1,
    correctOption: 'b',
    explanation: "Basophils are granulocytes characterized by an irregular/s-shaped or 2-3 lobed nucleus that secrete histamine, serotonin, and heparin during allergic and inflammatory responses. Lymph is an extracellular tissue fluid, not a cellular secretion of basophils.",
    subtopic: "Blood Composition, Groups (ABO, Rh) & Coagulation",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 21,
    question: "Formed elements whose deficiency leads to excessive loss of blood from the body are produced from special cells present in the:",
    options: ["Liver", "Heart", "Thymus", "Bone marrow"],
    correctAnswer: 3,
    correctOption: 'd',
    explanation: "Platelets (thrombocytes) are essential for blood clotting; a deficiency causes thrombocytopenia leading to excessive bleeding. Platelets are non-nucleated cell fragments produced by fragmentation of megakaryocytes (giant precursor cells) located in the red bone marrow.",
    subtopic: "Blood Composition, Groups (ABO, Rh) & Coagulation",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 22,
    question: "Read statements A and B carefully and select the **correct** option:\n\n**Statement A:** ABO grouping is based on the presence or absence of certain surface antigens on the RBCs, namely A, B, and O.\n\n**Statement B:** Before any blood transfusion, the blood of the donor has to be matched carefully with the blood of the recipient.",
    options: ["Both statements A and B are incorrect", "Both statements A and B are correct", "Only statement A is incorrect", "Only statement B is incorrect"],
    correctAnswer: 2,
    correctOption: 'c',
    explanation: "- Statement A is incorrect: ABO grouping is based on the presence or absence of two surface antigens, namely **antigen A** and **antigen B**. There is no antigen 'O'; blood group O simply designates the absence of both A and B surface antigens.\n- Statement B is correct: Pre-transfusion cross-matching is vital to prevent fatal antibody-mediated agglutination and hemolysis of transfused RBCs.\n\nThus, only statement A is incorrect.",
    subtopic: "Blood Composition, Groups (ABO, Rh) & Coagulation",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 23,
    question: "Which of the following statements is **not incorrect** with respect to blood groups and donor compatibility?",
    options: ["Blood group 'A' individuals cannot receive blood from blood group 'O' individuals.", "Blood group 'AB' individuals have both anti-A and anti-B antibodies in their plasma.", "Individuals with blood group 'AB' can donate blood to individuals having both the antigens 'A' and 'B' on the surface of their RBCs.", "Blood group 'B' individuals have only anti-B antibodies in their plasma."],
    correctAnswer: 2,
    correctOption: 'c',
    explanation: "- 'Not incorrect' means correct.\n- Option (3) is correct: Group 'AB' individuals have both antigens A and B on their RBCs and can donate blood to other AB individuals.\n- Option (1) is incorrect because group O is the universal donor.\n- Option (2) is incorrect because group AB plasma lacks both anti-A and anti-B antibodies.\n- Option (4) is incorrect because group B plasma contains anti-A antibodies.",
    subtopic: "Blood Composition, Groups (ABO, Rh) & Coagulation",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 24,
    question: "Given below are two statements: one is labelled as Assertion (A) and the other is labelled as Reason (R).\n\n**Assertion (A):** During ventricular systole, there is ejection of blood into the aorta from the left ventricle.\n\n**Reason (R):** Blood pressure in the mammalian aorta is maximum during systole of the left ventricle.\n\nIn the light of the above statements, choose the **correct** option:",
    options: ["Both (A) and (R) are true, but (R) does not explain (A) correctly", "Both (A) and (R) are false", "(A) is true but (R) is false", "Both (A) and (R) are true and (R) explains (A) correctly"],
    correctAnswer: 0,
    correctOption: 'a',
    explanation: "- Assertion (A) is true: Ventricular contraction increases intraventricular pressure above aortic pressure, opening the aortic semilunar valve and ejecting blood into the aorta.\n- Reason (R) is true: Aortic blood pressure reaches its peak (systolic pressure, $\\sim 120\\text{ mmHg}$) during left ventricular systole.\n- However, Reason (R) is a descriptive consequence/characteristic of ejection rather than the physiological explanation for why ejection occurs (ejection occurs because ventricular pressure exceeds aortic pressure, forcing the valve open). Thus, (R) does not explain (A) correctly.",
    subtopic: "Human Heart Anatomy & Cardiac Cycle",
    difficulty: "hard",
    type: "ASSERTION_REASON"
  },
  {
    index: 25,
    question: "Erythroblastosis foetalis can be avoided by administering which of the following to the mother immediately after the delivery of the first $\\text{Rh}+\\text{ve}$ child?",
    options: ["Anti-Rh antigens", "Anti-Rh antibodies", "Rh antigens", "Rh antibodies"],
    correctAnswer: 1,
    correctOption: 'b',
    explanation: "Rh incompatibility (erythroblastosis foetalis) occurs when an $\\text{Rh}-\\text{ve}$ mother carries an $\\text{Rh}+\\text{ve}$ fetus. It can be prevented by administering exogenous anti-Rh antibodies (RhoGAM) to the mother immediately after delivery of the first $\\text{Rh}+\\text{ve}$ baby, destroying any fetal $\\text{Rh}+\\text{ve}$ RBCs in maternal circulation before her immune system can become sensitized.",
    subtopic: "Blood Composition, Groups (ABO, Rh) & Coagulation",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 26,
    question: "Select the **correct** order of arrangement of conducting parts of the human heart starting from the region where the maximum number of action potentials are usually generated:",
    options: ["SAN $\\rightarrow$ AV bundle $\\rightarrow$ Bundle branches $\\rightarrow$ AV node $\\rightarrow$ Purkinje fibre", "AV bundle $\\rightarrow$ Bundle branches $\\rightarrow$ AV node $\\rightarrow$ SAN $\\rightarrow$ Purkinje fibre", "SAN $\\rightarrow$ AV Node $\\rightarrow$ AV bundle $\\rightarrow$ Bundle branches $\\rightarrow$ Purkinje fibre", "AV node $\\rightarrow$ SAN $\\rightarrow$ Bundle branches $\\rightarrow$ AV bundle $\\rightarrow$ Purkinje fibre"],
    correctAnswer: 2,
    correctOption: 'c',
    explanation: "The electrical impulse initiates at the Sinoatrial Node (SAN, pacemaker, generating $70-75\\text{ action potentials/min}$) $\\rightarrow$ Atrioventricular Node (AVN) $\\rightarrow$ Atrioventricular bundle (Bundle of His) $\\rightarrow$ Right and Left Bundle branches $\\rightarrow$ Purkinje fibres traversing the ventricular myocardium.",
    subtopic: "Human Heart Anatomy & Cardiac Cycle",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 27,
    question: "Read the statements given below carefully:\n\n(a) High levels of $\\text{K}^+$ and $\\text{Na}^+$ ions decrease the heart rate.\n(b) Neural centre in the pons region can moderate the cardiac function through ANS.\n(c) When the heart stops beating, it is called cardiac arrest.\n(d) In case of hypertension, prolonged systolic pressure is about $120\\text{ mmHg}$.\n\nHow many of the statements given above are **not incorrect**?",
    options: ["One", "Two", "Three", "Four"],
    correctAnswer: 1,
    correctOption: 'b',
    explanation: "- Statement (a) is correct: Hyperkalemia and elevated $\\text{Na}^+$ reduce cardiac membrane excitability and decrease heart rate and contractility.\n- Statement (b) is incorrect: The cardiac control center is located in the **medulla oblongata**, not the pons.\n- Statement (c) is correct: Cardiac arrest is clinically defined as the state when the heart completely stops beating.\n- Statement (d) is incorrect: Normal systolic pressure is $120\\text{ mmHg}$; hypertension is diagnosed when resting pressure consistently exceeds $140/90\\text{ mmHg}$.\n\nThus, exactly two statements (a and c) are not incorrect (i.e., correct).",
    subtopic: "Regulation of Cardiac Activity & Circulatory Disorders",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 28,
    question: "Select the **incorrect** statement with respect to blood in humans:",
    options: ["Formed elements constitute nearly 45% of the blood.", "Blood plasma contains small amount of minerals along with glucose and amino acids.", "55% of the blood plasma is water.", "Blood is a special connective tissue that lacks fibres and fibre secreting cells."],
    correctAnswer: 2,
    correctOption: 'c',
    explanation: "Plasma constitutes about $55\\%$ of total blood volume. Within plasma itself, **$90-92\\%$ is water** and $6-8\\%$ is protein. Stating that '55% of the blood plasma is water' is incorrect.",
    subtopic: "Blood Composition, Groups (ABO, Rh) & Coagulation",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 29,
    question: "In humans, a dark reddish-brown scum is formed at the site of an injury. It is formed mainly of a network of threads called:",
    options: ["Fibrinogens", "Fibrins", "Thrombins", "Prothrombins"],
    correctAnswer: 1,
    correctOption: 'b',
    explanation: "According to NCERT, a blood clot or coagulum formed at the site of a cut/injury consists of an insoluble meshwork of **fibrin** threads that trap damaged formed elements of blood.",
    subtopic: "Blood Composition, Groups (ABO, Rh) & Coagulation",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 30,
    question: "During blood clotting, an enzyme complex is formed by a series of linked enzymatic reactions which is required for the conversion of:",
    options: ["Inactive fibrinogens into fibrins", "Prothrombins into thrombins", "Thrombokinase into thrombins", "Active fibrins into prothrombins"],
    correctAnswer: 1,
    correctOption: 'b',
    explanation: "A cascade of enzymatic reactions produces the active enzyme complex **thrombokinase**. Thrombokinase (in the presence of $\\text{Ca}^{2+}$ ions) catalyzes the conversion of inactive prothrombin into active thrombin.",
    subtopic: "Blood Composition, Groups (ABO, Rh) & Coagulation",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 31,
    question: "The circulatory patterns are of two types, *i.e.*, open and closed. Select the **correct** pair of animal groups that exhibit an open type of circulatory system:",
    options: ["Annelids and chordates", "Chordates and non-cephalopod molluscs", "Annelids and arthropods", "Arthropods and non-cephalopod molluscs"],
    correctAnswer: 3,
    correctOption: 'd',
    explanation: "Arthropods and molluscs (except cephalopods like squids and octopuses) possess an open circulatory system where blood is pumped by the heart into hemocoelomic sinuses. Annelids and chordates possess a closed circulatory system with continuous endothelial vessels.",
    subtopic: "Lymph & Circulatory Pathways",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 32,
    question: "The **incorrect** statement among the following with respect to the human heart is:",
    options: ["The atrium and ventricle of the same side are separated by a thick fibrous tissue.", "The valves in the heart allow the flow of blood only in one direction.", "The systemic circulation provides nutrients and $\\text{O}_2$ to the tissue.", "The electrical activity of the heart can be recorded by using instrument named electrocardiogram from the body surface."],
    correctAnswer: 3,
    correctOption: 'd',
    explanation: "The recording machine/instrument is called an **electrocardiograph**, whereas the graphical trace produced is called an **electrocardiogram (ECG)**. Statement (4) confuses the instrument with the recording.",
    subtopic: "Electrocardiogram (ECG) & Double Circulation",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 33,
    question: "For the transport of nutrients, gases, other essential substances and metabolic wastes, which of the following is considered the most commonly used body fluid by most of the higher organisms?",
    options: ["Cerebrospinal fluid", "Water", "Blood", "Pleural fluid"],
    correctAnswer: 2,
    correctOption: 'c',
    explanation: "Blood is the primary and most commonly utilized circulating body fluid in higher animals (including humans) for distributing oxygen, nutrients, and hormones, and for removing metabolic wastes.",
    subtopic: "Blood Composition, Groups (ABO, Rh) & Coagulation",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 34,
    question: "Choose the **correct** statement with respect to the composition of blood plasma in humans:",
    options: ["Plasma is a viscous fluid constituting nearly 75 per cent of the blood.", "Proteins contribute 20 to 25 per cent of the plasma.", "Formed elements collectively constitute more than 60 percent of blood", "Albumin is the smallest and most abundant plasma protein that aids in maintaining osmotic balance."],
    correctAnswer: 3,
    correctOption: 'd',
    explanation: "Plasma constitutes $\\approx 55\\%$ of blood, formed elements constitute $\\approx 45\\%$, and proteins make up $6-8\\%$ of plasma. Albumin is the most abundant and smallest plasma protein, synthesized in the liver and essential for generating colloid oncotic pressure to maintain blood volume and fluid balance.",
    subtopic: "Blood Composition, Groups (ABO, Rh) & Coagulation",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 35,
    question: "Choose the **odd** one with respect to formed elements in the blood of humans:",
    options: ["Lymphocytes", "Macrophages", "Monocytes", "Neutrophils"],
    correctAnswer: 1,
    correctOption: 'b',
    explanation: "Formed elements circulating in blood include erythrocytes, leucocytes (neutrophils, eosinophils, basophils, monocytes, lymphocytes), and platelets. Macrophages are mature phagocytes that reside within tissues (derived from emigrated monocytes) and are not categorized as circulating formed elements of blood.",
    subtopic: "Blood Composition, Groups (ABO, Rh) & Coagulation",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 36,
    question: "In humans, leucocytes are categorised into granulocytes and agranulocytes. Select the least abundant agranulocyte among the following in a healthy man:",
    options: ["Eosinophil", "Basophil", "Monocyte", "Lymphocyte"],
    correctAnswer: 2,
    correctOption: 'c',
    explanation: "Agranulocytes comprise lymphocytes ($20-25\\%$) and monocytes ($6-8\\%$). Between these two agranulocytes, monocytes are the least abundant. (Basophils and eosinophils are granulocytes).",
    subtopic: "Blood Composition, Groups (ABO, Rh) & Coagulation",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 37,
    question: "Individuals with which of the following blood groups have Rh antigen on the surface of their RBCs and plasma without anti-A and anti-B antibodies?",
    options: ["$\\text{O} + \\text{ve}$", "$\\text{AB} + \\text{ve}$", "$\\text{AB} - \\text{ve}$", "$\\text{O} - \\text{ve}$"],
    correctAnswer: 1,
    correctOption: 'b',
    explanation: "- Presence of Rh surface antigen designates $\\text{Rh}+\\text{ve}$.\n- Lack of both anti-A and anti-B antibodies in plasma is the hallmark of blood group $\\text{AB}$.\n- Combining both characteristics yields $\\text{AB}+\\text{ve}$.",
    subtopic: "Blood Composition, Groups (ABO, Rh) & Coagulation",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 38,
    question: "The **incorrect** statement among the following with respect to blood vessels is:",
    options: ["The outermost layer of blood vessels is made of fibrous connective tissue with collagen fibres.", "Tunica media is formed of smooth muscles and white fibres.", "Blood vessels have an inner lining of squamous endothelium.", "Tunica media is thin in veins in comparison to corresponding arteries."],
    correctAnswer: 1,
    correctOption: 'b',
    explanation: "The middle layer of blood vessels, tunica media, consists of smooth muscle cells and **elastic (yellow) fibres**, not white (collagenous) fibres. The outer tunica externa contains collagen fibres.",
    subtopic: "Lymph & Circulatory Pathways",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 39,
    question: "In humans, the amount of haemoglobin present in blood pumped out by one ventricle during a cardiac cycle under normal physiological conditions is:",
    options: ["$8.4 - 11.2\\text{ g}$", "$10.8 - 14.4\\text{ g}$", "$7.2 - 9.6\\text{ g}$", "$6 - 8\\text{ g}$"],
    correctAnswer: 0,
    correctOption: 'a',
    explanation: "A single ventricle pumps a stroke volume of $70\\text{ mL}$ ($0.7\\text{ dL}$) per cardiac cycle. In healthy human blood, hemoglobin concentration is $12-16\\text{ g/dL}$ ($12-16\\text{ g per } 100\\text{ mL}$).\n\n$$\\text{Minimum Hb} = \\frac{12\\text{ g}}{100\\text{ mL}} \\times 70\\text{ mL} = 8.4\\text{ g}$$\n$$\\text{Maximum Hb} = \\frac{16\\text{ g}}{100\\text{ mL}} \\times 70\\text{ mL} = 11.2\\text{ g}$$\n\nThus, $8.4 - 11.2\\text{ g}$ of hemoglobin is pumped per ventricular contraction.",
    subtopic: "Human Heart Anatomy & Cardiac Cycle",
    difficulty: "hard",
    type: "single"
  },
  {
    index: 40,
    question: "In humans, for blood circulation to and from the cardiac musculature, a special system of blood vessels is present in our body called:",
    options: ["Pulmonary circulatory system", "Coronary system of blood vessels", "Hypophyseal portal system", "Systemic circulatory system"],
    correctAnswer: 1,
    correctOption: 'b',
    explanation: "The coronary system of blood vessels (comprising left and right coronary arteries and cardiac veins draining into the coronary sinus) exists exclusively to supply and drain the cardiac musculature (myocardium).",
    subtopic: "Lymph & Circulatory Pathways",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 41,
    question: "Read the following statements carefully and select the **correct** option:\n\n**Statement I:** In the human heart, chordae tendineae prevent bicuspid and tricuspid valves from collapsing back into the atria during powerful ventricular contraction.\n\n**Statement II:** Atrioventricular valves guard the opening of the vena cava into the right atrium.",
    options: ["Statement I is incorrect, while statement II is correct", "Statement I is correct, while statement II is incorrect", "Both statements I and II are incorrect", "Both statements I and II are correct"],
    correctAnswer: 1,
    correctOption: 'b',
    explanation: "- Statement I is correct: Chordae tendineae originate from ventricular papillary muscles and tether the free edges of the AV valve cusps, preventing valve inversion/prolapse into the atria during ventricular systole.\n- Statement II is incorrect: The opening of the inferior vena cava into the right atrium is guarded by the Eustachian valve (not AV valves). AV valves guard openings between the atria and ventricles.\n\nThus, Statement I is correct, while statement II is incorrect.",
    subtopic: "Human Heart Anatomy & Cardiac Cycle",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 42,
    question: "Observe the labelled diagram of the human heart given below and select the **correct** option with respect to the indicated blood vessels:",
    image: "/images/diagrams/body_fluids_and_circulation/test3_q42_human_heart.jpg",
    options: ["'C' carries oxygenated blood to lungs", "'B' carries deoxygenated blood from body tissues", "'A' carries oxygenated blood from lungs", "'D' carries oxygenated blood to left atrium"],
    correctAnswer: 3,
    correctOption: 'd',
    explanation: "Referring to the labelled diagram of the human heart:\n- **A** points to the **Vena Cava** (Superior Vena Cava) carrying deoxygenated blood from the upper body into the right atrium.\n- **B** points to the **Aorta** carrying oxygenated blood from the left ventricle to systemic tissues.\n- **C** points to the **Pulmonary Artery** carrying deoxygenated blood from the right ventricle to the lungs.\n- **D** points to the **Pulmonary Veins** carrying oxygenated blood from the lungs into the left atrium.\n\nTherefore, statement (4) correctly identifies that 'D' carries oxygenated blood to the left atrium.",
    subtopic: "Human Heart Anatomy & Cardiac Cycle",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 43,
    question: "Match **Column I** with **Column II** and select the **correct** option regarding disorders of the circulatory system:\n\n| Column I | Column II |\n| :--- | :--- |\n| (a) Angina | (i) Heart muscle suddenly damaged by an inadequate blood supply |\n| (b) Heart failure | (ii) Affects vital organs like brain and kidneys |\n| (c) Heart attack | (iii) Acute chest pain when not enough oxygen is reaching the heart muscle |\n| (d) High blood pressure | (iv) Heart is not pumping blood effectively enough to meet the needs of the body |\n\nChoose the correct match from the options below:",
    options: ["(a)-(iii), (b)-(i), (c)-(iv), (d)-(ii)", "(a)-(ii), (b)-(iv), (c)-(iii), (d)-(i)", "(a)-(iv), (b)-(ii), (c)-(i), (d)-(iii)", "(a)-(iii), (b)-(iv), (c)-(i), (d)-(ii)"],
    correctAnswer: 3,
    correctOption: 'd',
    explanation: "Clinical descriptions according to NCERT:\n- **Angina (pectoris):** Acute chest symptom when not enough oxygen reaches heart muscle $\\rightarrow$ (iii).\n- **Heart failure:** State of heart when it is not pumping blood effectively enough to meet body needs $\\rightarrow$ (iv).\n- **Heart attack (myocardial infarction):** Heart muscle is suddenly damaged by inadequate blood supply $\\rightarrow$ (i).\n- **High blood pressure (hypertension):** Prolonged elevated pressure affects vital organs like brain and kidneys $\\rightarrow$ (ii).\n\nHence, the correct match is (a)-(iii), (b)-(iv), (c)-(i), (d)-(ii).",
    subtopic: "Regulation of Cardiac Activity & Circulatory Disorders",
    difficulty: "easy",
    type: "single"
  },
  {
    index: 44,
    question: "Which of the following is an **incorrect** match with respect to formed elements and their functions?",
    options: ["Eosinophils – Resist infections and are also associated with allergic reactions", "Basophils – Act like mast cells of connective tissue", "Monocytes – Constitute 6-8 per cent of the total formed elements", "Erythrocytes – Transports carbon dioxide"],
    correctAnswer: 2,
    correctOption: 'c',
    explanation: "Monocytes constitute $6-8\\%$ of the **total leucocytes (WBCs)**, not $6-8\\%$ of total formed elements. Formed elements comprise erythrocytes ($99+\\%$), leucocytes ($<1\\%$), and platelets ($<1\\%$).",
    subtopic: "Blood Composition, Groups (ABO, Rh) & Coagulation",
    difficulty: "medium",
    type: "single"
  },
  {
    index: 45,
    question: "Choose the **incorrect** statement among the following:",
    options: ["Spleen is a secondary lymphoid organ and is also considered as graveyard of RBCs", "The haemoglobin of a human foetus has four protein subunits and has a high affinity for oxygen.", "In an adult human, erythropoiesis takes place in red bone marrow.", "Adult human RBCs are biconvex and enucleated as they do not need to reproduce."],
    correctAnswer: 3,
    correctOption: 'd',
    explanation: "Mature mammalian/human erythrocytes are **biconcave** (not biconvex) discs to provide an optimal surface area-to-volume ratio for gas diffusion, and they lack nuclei to accommodate more hemoglobin molecules, not 'because they do not need to reproduce'.",
    subtopic: "Blood Composition, Groups (ABO, Rh) & Coagulation",
    difficulty: "easy",
    type: "single"
  }
];

async function run() {
  const client = new MongoClient(uri);
  try {
    await client.connect();
    const db = client.db('testseries');
    const qbCol = db.collection('questionBank');
    const testCol = db.collection('testPapers');

    console.log(`Upserting ${rawQuestions.length} questions into questionBank...`);
    const questionIds = [];

    for (const q of rawQuestions) {
      const commercialId = `NEET-ZOO-BFC3-${String(q.index).padStart(3, '0')}`;
      const doc = {
        commercialId,
        question: q.question,
        text: q.question,
        options: q.options,
        correctAnswer: q.correctAnswer,
        correctOption: q.correctOption,
        explanation: q.explanation,
        subject: SUBJECT,
        chapter: CHAPTER,
        subtopic: q.subtopic,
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
      console.log(`Saved Q${q.index} (${commercialId}): ${savedDoc._id}`);
    }

    console.log(`\nAll ${questionIds.length} questions saved to questionBank.`);
    const uniqueIds = new Set(questionIds.map(id => id.toString()));
    console.log(`Unique questions: ${uniqueIds.size} / 45`);

    // Update / upsert testPaper
    const testDoc = {
      testId: TEST_ID,
      title: 'Body Fluids and Circulation — Practice Test 3',
      subject: SUBJECT,
      chapter: CHAPTER,
      chapters: [CHAPTER],
      subtopic: 'Complete Chapter Practice Test 3',
      classGrade: CLASS_GRADE,
      exam: 'NEET',
      examType: 'neet',
      category: 'neet',
      type: 'CHAPTER',
      testType: 'CHAPTER',
      testNum: 3,
      difficulty: 'Medium',
      difficultyTier: 'Practice Test 3',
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

    console.log(`✓ Successfully created and updated testPaper: ${TEST_ID}`);
  } catch (err) {
    console.error('Error during execution:', err);
    process.exit(1);
  } finally {
    await client.close();
  }
}

run();
