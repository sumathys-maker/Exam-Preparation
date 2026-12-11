const UNIVERSITY_PRESETS = [
  {
    id: 'anna',
    institutionName: 'Anna University',
    courseRegulation: 'B.E. / B.Tech — Regulation 2021',
    examPattern: 'Part A (10 x 2M = 20M) + Part B (5 x 13M = 65M) + Part C (1 x 15M = 15M)',
    shortMark: 2,
    longMark: 13,
  },
  {
    id: 'vtu',
    institutionName: 'VTU (Visvesvaraya Technological University)',
    courseRegulation: 'B.E. — CBCS Scheme',
    examPattern: '5 Modules, 2 full questions per module (20M each, split 6M/8M/10M)',
    shortMark: 6,
    longMark: 10,
  },
  {
    id: 'mumbai',
    institutionName: 'University of Mumbai',
    courseRegulation: 'B.E. / B.Sc. — CBCGS',
    examPattern: 'Q1 Compulsory (4 x 5M = 20M) + Any 3 of Q2–Q6 (20M each, split 10M + 10M)',
    shortMark: 5,
    longMark: 10,
  },
  {
    id: 'jntu',
    institutionName: 'JNTU (Jawaharlal Nehru Technological University)',
    courseRegulation: 'B.Tech — R22 Regulation',
    examPattern: 'Part A (10 x 2M = 20M) + Part B (5 x 10M = 50M, either/or per unit)',
    shortMark: 2,
    longMark: 10,
  },
  {
    id: 'du',
    institutionName: 'University of Delhi',
    courseRegulation: 'UGCF / CBCS Semester Exams',
    examPattern: 'Attempt any 5–6 structured questions (15M each with subparts)',
    shortMark: 5,
    longMark: 15,
  },
  {
    id: 'autonomous',
    institutionName: 'Autonomous College / Custom University',
    courseRegulation: 'Custom Semester Pattern',
    examPattern: 'Short Answers (2M–5M) + Long Descriptive / Problem Solving (10M–16M)',
    shortMark: 2,
    longMark: 12,
  },
];

module.exports = { UNIVERSITY_PRESETS };
