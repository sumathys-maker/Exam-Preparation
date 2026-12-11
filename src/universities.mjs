/**
 * University & College Exam Blueprint Presets and optional Gemini API enrichment.
 */

export const UNIVERSITY_PRESETS = [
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

/**
 * Optional Gemini API enrichment for a single subject when the user configures
 * an API key. Falls back gracefully if no key is provided or network fails.
 */
export async function tryGeminiEnrichment({ subject, topics, profile, apiKey }) {
  const key = apiKey || process.env.GEMINI_API_KEY;
  if (!key || !topics.length) return null;

  const prompt = [
    `You are an exam preparation analyst for ${profile.institutionName} (${profile.courseRegulation}).`,
    `Exam blueprint: ${profile.examPattern}.`,
    `Subject: ${subject.name} (${subject.code || 'No Code'}).`,
    `Syllabus topics:\n${topics.map((t) => `- [${t.id}] ${t.unit}: ${t.title}`).join('\n')}`,
    subject.paper1Text ? `Sample Paper 1:\n${subject.paper1Text}` : 'No Paper 1 provided.',
    subject.paper2Text ? `Sample Paper 2:\n${subject.paper2Text}` : 'No Paper 2 provided.',
    `For topics without verified uploaded questions, suggest 1 likely exam question per topic matching the university blueprint.`,
    `Return ONLY valid JSON array of objects: [{"topicId":"...","questionText":"...","marks":13,"importanceTier":"High-Probability Core"}]`,
  ].join('\n\n');

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json' },
        }),
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return null;
    const parsed = JSON.parse(rawText);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
