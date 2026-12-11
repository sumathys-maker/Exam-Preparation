/**
 * Syllabus & Sparse Question Paper Analyzer.
 * Parses multi-unit syllabi and 0-2 previous question papers, maps questions
 * to syllabus topics, flags cross-paper repeats, and predicts high-yield
 * exam questions for uncovered topics with transparent source labeling.
 */

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'into', 'that', 'this', 'what', 'when',
  'where', 'which', 'explain', 'describe', 'define', 'state', 'compare',
  'differentiate', 'between', 'write', 'solve', 'find', 'using', 'example',
  'given', 'problem', 'algorithm', 'method', 'methods', 'model', 'models',
  'system', 'systems', 'unit', 'module', 'chapter', 'part', 'marks', 'mark',
  'short', 'long', 'note', 'notes', 'how', 'does', 'are', 'was', 'were',
  'also', 'its', 'their', 'about', 'over', 'such', 'each', 'only',
]);

export function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9+\s/-]/g, ' ')
    .split(/[\s/,-]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

/**
 * Parses raw syllabus text (units, comma-separated subtopics, bullets, or CSV)
 * into structured topic objects for a subject.
 */
export function parseSyllabus(subject) {
  const raw = String(subject.rawSyllabus || '').trim();
  if (!raw) return [];

  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const topics = [];
  let currentUnit = 'Core Syllabus';
  let idx = 0;

  for (const line of lines) {
    // Check CSV-like format: "Unit 1, Topic Name, 60"
    if (line.includes(',') && /^\s*(unit|module|ch)/i.test(line) === false && line.split(',').length === 3 && /^\d+$/.test(line.split(',')[2].trim())) {
      const [u, title, mins] = line.split(',').map((s) => s.trim());
      idx += 1;
      topics.push(buildTopic(subject.id, u || currentUnit, title, Number(mins) || 60, idx));
      continue;
    }

    // Detect "Unit X: Topic 1, Topic 2, ..." or "Module X - ..."
    const unitMatch = line.match(/^((?:unit|module|chapter|section|part)\s*[ivx0-9]+)\s*[:.\-\u2013]\s*(.*)$/i);
    if (unitMatch) {
      currentUnit = unitMatch[1].trim();
      const rest = unitMatch[2].trim();
      if (!rest) continue;

      const subItems = splitTopicList(rest);
      for (const item of subItems) {
        idx += 1;
        topics.push(buildTopic(subject.id, currentUnit, item, estimateTopicMinutes(item, subject.difficulty), idx));
      }
      continue;
    }

    // Detect standalone unit header without topics on same line
    if (/^(?:unit|module|chapter|section)\s*[ivx0-9]+$/i.test(line)) {
      currentUnit = line;
      continue;
    }

    // Bullet or plain line -> split commas if it lists multiple distinct concepts
    const cleaned = line.replace(/^[-*\u2022\d.)]+\s*/, '').trim();
    if (!cleaned) continue;
    const subItems = splitTopicList(cleaned);
    for (const item of subItems) {
      idx += 1;
      topics.push(buildTopic(subject.id, currentUnit, item, estimateTopicMinutes(item, subject.difficulty), idx));
    }
  }

  return topics;
}

function splitTopicList(text) {
  // Split on commas or semicolons outside parentheses
  const parts = [];
  let buf = '';
  let depth = 0;
  for (const ch of text) {
    if (ch === '(') depth += 1;
    else if (ch === ')' && depth > 0) depth -= 1;
    if ((ch === ',' || ch === ';') && depth === 0) {
      if (buf.trim()) parts.push(buf.trim());
      buf = '';
    } else {
      buf += ch;
    }
  }
  if (buf.trim()) parts.push(buf.trim());

  // Group tiny fragments (< 3 words) in pairs so topics remain realistic study sessions
  const grouped = [];
  for (let i = 0; i < parts.length; i += 1) {
    const cur = parts[i];
    if (cur.split(/\s+/).length <= 2 && i + 1 < parts.length && parts[i + 1].split(/\s+/).length <= 3) {
      grouped.push(`${cur} & ${parts[i + 1]}`);
      i += 1;
    } else {
      grouped.push(cur);
    }
  }
  return grouped;
}

function estimateTopicMinutes(title, difficulty) {
  const words = title.split(/\s+/).length;
  const base = words >= 5 ? 75 : words >= 3 ? 60 : 45;
  const mult = difficulty === 'Hard' ? 1.25 : difficulty === 'Easy' ? 0.85 : 1.0;
  return Math.round((base * mult) / 5) * 5;
}

function buildTopic(subjectId, unit, title, estMinutes, idx) {
  return {
    id: `${subjectId}-t${idx}-${slugify(title) || 'topic'}`,
    subjectId,
    unit,
    title,
    estMinutes,
    priorityScore: 1,
    observedCount: 0,
    predictedCount: 0,
    status: 'pending',
  };
}

/**
 * Extracts individual questions and marks tags from a raw question paper string.
 */
export function parseQuestionPaper(rawText, paperLabel = 'Paper 1') {
  const text = String(rawText || '').trim();
  if (!text) return [];

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const questions = [];
  for (const line of lines) {
    // Strip leading "1.", "Q1)", "(a)", etc.
    const withoutPrefix = line.replace(/^(?:q\.?\s*\d+|\d+\s*[.)]|\([a-z0-9]+\)|[a-z]\))\s*/i, '').trim();
    if (withoutPrefix.length < 8) continue;

    // Extract marks like "(13M)", "[16 Marks]", "(2)"
    let marks = 8;
    const marksMatch = withoutPrefix.match(/(?:\(|\[)\s*(\d{1,2})\s*(?:m|marks?|pts?)?\s*(?:\)|\])\s*$/i);
    let cleanQuestion = withoutPrefix;
    if (marksMatch) {
      marks = Number(marksMatch[1]) || 8;
      cleanQuestion = withoutPrefix.slice(0, marksMatch.index).trim();
    }

    questions.push({
      paperLabel,
      text: cleanQuestion,
      marks,
      tokens: tokenize(cleanQuestion),
    });
  }

  return questions;
}

function computeOverlapScore(tokensA, tokensB) {
  if (!tokensA.length || !tokensB.length) return 0;
  const setB = new Set(tokensB);
  let hits = 0;
  for (const tok of tokensA) {
    if (setB.has(tok)) {
      hits += 1;
      continue;
    }
    // Partial stem match for words like "normalize"/"normalization" or "schedule"/"scheduling"
    if (tok.length >= 5) {
      const prefix = tok.slice(0, 5);
      for (const b of setB) {
        if (b.startsWith(prefix)) {
          hits += 0.75;
          break;
        }
      }
    }
  }
  return hits / Math.max(1, Math.min(tokensA.length, tokensB.length));
}

function findBestTopic(questionTokens, topics) {
  let bestTopic = topics[0] || null;
  let bestScore = -1;
  for (const topic of topics) {
    const topicTokens = tokenize(`${topic.unit} ${topic.title}`);
    const score = computeOverlapScore(questionTokens, topicTokens);
    if (score > bestScore) {
      bestScore = score;
      bestTopic = topic;
    }
  }
  return { topic: bestTopic, score: bestScore };
}

/**
 * Generates transparent syllabus-based predicted questions when uploaded papers
 * do not cover a topic (e.g. 0, 1, or 2 sparse papers).
 */
function buildPredictedQuestionsForTopic(topic, subject, profile) {
  const title = topic.title;
  const lower = title.toLowerCase();
  const uniTag = profile?.institutionName ? `${profile.institutionName} Pattern` : 'University Pattern';

  let promptText = `Explain ${title} in detail with architecture, working steps, and an illustrative example.`;
  let marks = 13;

  if (/\b(vs|and|&|or)\b/i.test(title) && title.split(/&|,|\band\b/i).length >= 2) {
    promptText = `Compare and contrast ${title} with key properties, time/space trade-offs, and use cases.`;
  } else if (/(algorithm|sort|search|routing|scheduling|replacement|protocol|tree|heap|backtracking|dp|dynamic programming|knapsack|hashing|subnetting)/i.test(lower)) {
    promptText = `Trace ${title} step-by-step on a sample numerical/input case and analyze its complexity.`;
  } else if (/(theorem|proof|completeness|acid|normalization|bcnf|serializability|conditions|properties|law)/i.test(lower)) {
    promptText = `State and prove/justify the core rules of ${title} with a formal example.`;
  } else if (/(model|structure|definition|notation|intro|basics|call|state)/i.test(lower)) {
    promptText = `Define key concepts of ${title} and summarize short-answer definitions (${uniTag}).`;
    marks = 2;
  }

  return {
    id: `${topic.id}-pred-1`,
    subjectId: subject.id,
    topicId: topic.id,
    topicTitle: topic.title,
    unit: topic.unit,
    questionText: promptText,
    marks,
    repeatCount: 0,
    sourceType: 'ai_predicted',
    sourceLabel: `Predicted Likely (${uniTag})`,
    importanceTier: marks >= 10 ? 'High-Probability Core' : 'Predicted Short-Answer',
    confidence: 'Inferred from syllabus & exam pattern',
    papersSeenIn: [],
  };
}

/**
 * Analyzes one subject: parses syllabus, maps 0-2 uploaded papers, detects repeats,
 * synthesizes predicted questions for uncovered topics, and computes topic priority scores.
 */
export function analyzeSubject(subject, profile) {
  const topics = parseSyllabus(subject);
  if (!topics.length) {
    return { topics: [], questions: [] };
  }

  const p1 = parseQuestionPaper(subject.paper1Text, 'Paper 1');
  const p2 = parseQuestionPaper(subject.paper2Text, 'Paper 2');
  const allParsed = [...p1, ...p2];

  // Map each parsed question to its best topic
  const topicMatches = new Map();
  for (const t of topics) topicMatches.set(t.id, []);

  for (const q of allParsed) {
    const { topic } = findBestTopic(q.tokens, topics);
    if (topic) {
      topicMatches.get(topic.id).push(q);
    }
  }

  const questions = [];
  let qIndex = 0;

  for (const topic of topics) {
    const matched = topicMatches.get(topic.id) || [];
    const seenPapers = new Set(matched.map((m) => m.paperLabel));

    if (matched.length > 0) {
      // Cluster very similar questions inside the same topic across Paper 1 and Paper 2
      const clusters = [];
      for (const m of matched) {
        let merged = false;
        for (const c of clusters) {
          if (computeOverlapScore(m.tokens, c.tokens) >= 0.35) {
            c.items.push(m);
            c.papers.add(m.paperLabel);
            c.maxMarks = Math.max(c.maxMarks, m.marks);
            merged = true;
            break;
          }
        }
        if (!merged) {
          clusters.push({
            text: m.text,
            tokens: m.tokens,
            maxMarks: m.marks,
            items: [m],
            papers: new Set([m.paperLabel]),
          });
        }
      }

      for (const cluster of clusters) {
        qIndex += 1;
        const paperCount = cluster.papers.size;
        const isRepeatedAcrossPapers = paperCount >= 2 || cluster.items.length >= 2 || seenPapers.size >= 2;
        const sourceType = isRepeatedAcrossPapers ? 'observed_repeat' : 'observed_single';
        const importanceTier = isRepeatedAcrossPapers
          ? 'Critical / Repeated'
          : cluster.maxMarks >= 10
          ? 'High (Long Answer)'
          : 'Standard';

        questions.push({
          id: `${subject.id}-q${qIndex}`,
          subjectId: subject.id,
          topicId: topic.id,
          topicTitle: topic.title,
          unit: topic.unit,
          questionText: cluster.text,
          marks: cluster.maxMarks,
          repeatCount: cluster.items.length,
          sourceType,
          sourceLabel: isRepeatedAcrossPapers
            ? `Observed Repeat (${Array.from(cluster.papers).join(' + ')})`
            : `Observed (${Array.from(cluster.papers).join(', ')})`,
          importanceTier,
          confidence: 'Verified from uploaded paper',
          papersSeenIn: Array.from(cluster.papers),
        });

        topic.observedCount += cluster.items.length;
      }
    } else {
      // Sparse-paper fallback: generate transparent predicted question
      const pred = buildPredictedQuestionsForTopic(topic, subject, profile);
      topic.predictedCount += 1;
      questions.push(pred);
    }

    // Compute composite priority score for topic scheduling
    const topicQs = questions.filter((q) => q.topicId === topic.id);
    const repeatBonus = topicQs.reduce((sum, q) => {
      if (q.sourceType === 'observed_repeat') return sum + 3.0;
      if (q.sourceType === 'observed_single') return sum + (q.marks >= 10 ? 1.8 : 1.0);
      return sum + (q.marks >= 10 ? 1.1 : 0.6);
    }, 0);

    const diffMult = subject.difficulty === 'Hard' ? 1.3 : subject.difficulty === 'Easy' ? 0.9 : 1.1;
    const prepMult =
      subject.preparedness === 'Not Started'
        ? 1.35
        : subject.preparedness === 'Partial'
        ? 1.15
        : 0.9;

    topic.priorityScore = Number(((1 + repeatBonus) * diffMult * prepMult).toFixed(2));
  }

  return { topics, questions };
}

/**
 * Runs analysis across all subjects in state and returns combined { topics, questions }.
 */
export function analyzeAllSubjects(subjects, profile) {
  const allTopics = [];
  const allQuestions = [];
  for (const subj of subjects) {
    const { topics, questions } = analyzeSubject(subj, profile);
    allTopics.push(...topics);
    allQuestions.push(...questions);
  }
  return { topics: allTopics, questions: allQuestions };
}
