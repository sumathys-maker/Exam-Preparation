/**
 * 90-Day Phased Multi-Subject Study Scheduler.
 * Guarantees daily coverage across all active subjects, weights time by
 * syllabus workload + repeated-question priority, and supports dynamic rebalancing.
 */

function parseISODate(iso) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (!y || !m || !d) return new Date();
  return new Date(y, m - 1, d);
}

function formatISO(dt) {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function diffDaysInclusive(startISO, endISO) {
  const start = parseISODate(startISO);
  const end = parseISODate(endISO);
  const ms = end.getTime() - start.getTime();
  const days = Math.round(ms / 86400000);
  return Math.max(7, Math.min(180, days || 90));
}

function getPhaseForDay(dayNum, totalDays) {
  const p1End = Math.max(1, Math.round(totalDays * 0.55));
  const p2End = Math.max(p1End + 1, Math.round(totalDays * 0.83));
  if (dayNum <= p1End) {
    return { id: 'phase1', name: 'Phase 1: Core Coverage', shortName: 'Core Coverage' };
  }
  if (dayNum <= p2End) {
    return { id: 'phase2', name: 'Phase 2: High-Yield & Repeated Qs', shortName: 'High-Yield Mastery' };
  }
  return { id: 'phase3', name: 'Phase 3: Rapid Revision & Mocks', shortName: 'Revision & Mocks' };
}

function computeSubjectWeights(subjects, topics) {
  const weights = new Map();
  let totalWeight = 0;

  for (const subj of subjects) {
    const subjTopics = topics.filter((t) => t.subjectId === subj.id);
    const baseEffort = subjTopics.reduce((acc, t) => acc + t.estMinutes * (0.7 + t.priorityScore * 0.15), 0);
    const diffMult = subj.difficulty === 'Hard' ? 1.25 : subj.difficulty === 'Easy' ? 0.85 : 1.0;
    const prepMult =
      subj.preparedness === 'Not Started'
        ? 1.25
        : subj.preparedness === 'Partial'
        ? 1.05
        : 0.85;
    const weight = Math.max(60, baseEffort * diffMult * prepMult);
    weights.set(subj.id, weight);
    totalWeight += weight;
  }

  return { weights, totalWeight: totalWeight || 1 };
}

/**
 * Allocates daily minutes across all subjects proportionally while enforcing
 * a minimum floor per subject so every subject is practiced daily.
 */
function allocateDailyMinutes(totalMins, subjects, weights, totalWeight) {
  if (!subjects.length) return new Map();

  const floorPerSubject = Math.min(25, Math.floor(totalMins / subjects.length));
  const remainingPool = Math.max(0, totalMins - floorPerSubject * subjects.length);

  const alloc = new Map();
  let allocatedSum = 0;

  subjects.forEach((subj, i) => {
    const share = (weights.get(subj.id) || 1) / totalWeight;
    const raw = floorPerSubject + remainingPool * share;
    // Round to nearest 5 minutes except last subject which absorbs rounding diff
    const rounded = i === subjects.length - 1 ? Math.max(10, totalMins - allocatedSum) : Math.max(10, Math.round(raw / 5) * 5);
    alloc.set(subj.id, rounded);
    allocatedSum += rounded;
  });

  return alloc;
}

function buildGuidedSteps(minutes, phaseId, topicQuestions) {
  const hasObserved = topicQuestions.some((q) => q.sourceType === 'observed_repeat' || q.sourceType === 'observed_single');
  if (phaseId === 'phase1') {
    const m1 = Math.round(minutes * 0.45);
    const m2 = Math.round(minutes * 0.4);
    const m3 = Math.max(5, minutes - m1 - m2);
    return [
      `Concept Study & Notes (${m1}m)`,
      `${hasObserved ? 'Solve Repeated Exam Qs' : 'Practice Core Predicted Qs'} (${m2}m)`,
      `Active Recall Summary (${m3}m)`,
    ];
  }
  if (phaseId === 'phase2') {
    const m1 = Math.round(minutes * 0.25);
    const m2 = Math.round(minutes * 0.6);
    const m3 = Math.max(5, minutes - m1 - m2);
    return [
      `Quick Formula/Concept Recap (${m1}m)`,
      `Timed Exam-Style Writing on Priority Qs (${m2}m)`,
      `Mark-Scheme Self-Check (${m3}m)`,
    ];
  }
  const m1 = Math.round(minutes * 0.65);
  const m2 = Math.max(5, minutes - m1);
  return [
    `Timed Past-Paper / Mock Drill (${m1}m)`,
    `Error Log & High-Yield Flashcard Review (${m2}m)`,
  ];
}

/**
 * Generates the full day-by-day schedule across the 3-month window.
 * @param {Object} state - Application state containing profile, subjects, topics, questions.
 * @param {Object} options - Optional { startFromISO, preserveCompletedBlocks }.
 */
export function generateSchedule(state, options = {}) {
  const { profile, subjects, topics, questions } = state;
  if (!subjects.length || !topics.length) {
    return { schedule: [], summary: buildEmptySummary() };
  }

  const startISO = options.startFromISO || profile.startDate;
  const totalDays = diffDaysInclusive(startISO, profile.examDate);
  const { weights, totalWeight } = computeSubjectWeights(subjects, topics);

  // Organize topics per subject for each phase
  const topicsBySubject = new Map();
  const questionsByTopic = new Map();

  for (const q of questions) {
    if (!questionsByTopic.has(q.topicId)) questionsByTopic.set(q.topicId, []);
    questionsByTopic.get(q.topicId).push(q);
  }

  for (const subj of subjects) {
    const list = topics.filter((t) => t.subjectId === subj.id);
    // Phase 1 order: preserve unit order while bubbling higher-priority units slightly earlier
    const phase1Queue = [...list];
    // Phase 2 order: sorted strictly by repeated-question priorityScore descending
    const phase2Queue = [...list].sort((a, b) => b.priorityScore - a.priorityScore);
    // Phase 3 order: top 70% highest-yield topics for rapid revision
    const phase3Queue = phase2Queue.slice(0, Math.max(1, Math.ceil(phase2Queue.length * 0.75)));

    topicsBySubject.set(subj.id, {
      phase1: { queue: phase1Queue, idx: 0, spentOnCurrent: 0 },
      phase2: { queue: phase2Queue, idx: 0, spentOnCurrent: 0 },
      phase3: { queue: phase3Queue, idx: 0, spentOnCurrent: 0 },
    });
  }

  const startDateObj = parseISODate(startISO);
  const schedule = [];

  for (let dayNum = 1; dayNum <= totalDays; dayNum += 1) {
    const dt = new Date(startDateObj.getTime());
    dt.setDate(startDateObj.getDate() + (dayNum - 1));
    const dateISO = formatISO(dt);
    const dayOfWeek = dt.getDay(); // 0 = Sun, 6 = Sat
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

    const rawDailyMins = Math.round((isWeekend ? profile.weekendHours : profile.weekdayHours) * 60);
    // Reserve 25% of Sunday for catch-up/buffer if enabled
    const isCatchupDay = Boolean(profile.catchupSundayEvening && dayOfWeek === 0);
    const studyMins = isCatchupDay ? Math.round(rawDailyMins * 0.75) : rawDailyMins;
    const bufferMins = isCatchupDay ? Math.max(0, rawDailyMins - studyMins) : 0;

    const phase = getPhaseForDay(dayNum, totalDays);
    const perSubjectMins = allocateDailyMinutes(studyMins, subjects, weights, totalWeight);

    const blocks = [];
    for (const subj of subjects) {
      const allottedMins = perSubjectMins.get(subj.id) || 30;
      const tracker = topicsBySubject.get(subj.id)?.[phase.id];
      if (!tracker || !tracker.queue.length) continue;

      const currentTopic = tracker.queue[tracker.idx % tracker.queue.length];
      const topicQs = (questionsByTopic.get(currentTopic.id) || []).slice(0, 4);

      const blockId = `day-${dayNum}-${subj.id}-${currentTopic.id}`;
      blocks.push({
        id: blockId,
        dayNumber: dayNum,
        dateISO,
        phaseId: phase.id,
        phaseName: phase.name,
        subjectId: subj.id,
        subjectName: subj.name,
        subjectCode: subj.code,
        subjectColor: subj.color,
        topicId: currentTopic.id,
        topicTitle: currentTopic.title,
        unit: currentTopic.unit,
        priorityScore: currentTopic.priorityScore,
        allottedMinutes: allottedMins,
        guidedSteps: buildGuidedSteps(allottedMins, phase.id, topicQs),
        questions: topicQs,
      });

      // Advance topic pointer once accumulated study time meets topic target
      const targetMinsForPhase =
        phase.id === 'phase1'
          ? currentTopic.estMinutes
          : phase.id === 'phase2'
          ? Math.max(30, Math.round(currentTopic.estMinutes * 0.75))
          : Math.max(25, Math.round(currentTopic.estMinutes * 0.5));

      tracker.spentOnCurrent += allottedMins;
      if (tracker.spentOnCurrent >= targetMinsForPhase) {
        tracker.idx += 1;
        tracker.spentOnCurrent = 0;
      }
    }

    schedule.push({
      dayNumber: dayNum,
      dateISO,
      isWeekend,
      isCatchupDay,
      bufferMinutes: bufferMins,
      phaseId: phase.id,
      phaseName: phase.name,
      totalMinutes: blocks.reduce((s, b) => s + b.allottedMinutes, 0),
      blocks,
    });
  }

  const summary = computePlanSummary(schedule, subjects, topics, questions, totalDays);
  return { schedule, summary };
}

export function computePlanSummary(schedule, subjects, topics, questions, totalDays) {
  const totalScheduledMinutes = schedule.reduce((s, d) => s + d.totalMinutes, 0);

  const subjectTotals = new Map();
  const topicTotals = new Map();

  for (const subj of subjects) {
    subjectTotals.set(subj.id, {
      subjectId: subj.id,
      name: subj.name,
      code: subj.code,
      color: subj.color,
      difficulty: subj.difficulty,
      preparedness: subj.preparedness,
      totalMinutes: 0,
      dailyAvgMinutes: 0,
      sharePercent: 0,
      topicCount: topics.filter((t) => t.subjectId === subj.id).length,
      observedRepeats: questions.filter((q) => q.subjectId === subj.id && q.sourceType === 'observed_repeat').length,
      observedSingle: questions.filter((q) => q.subjectId === subj.id && q.sourceType === 'observed_single').length,
      predictedCount: questions.filter((q) => q.subjectId === subj.id && q.sourceType === 'ai_predicted').length,
    });
  }

  for (const topic of topics) {
    const tQs = questions.filter((q) => q.topicId === topic.id);
    topicTotals.set(topic.id, {
      topicId: topic.id,
      subjectId: topic.subjectId,
      unit: topic.unit,
      title: topic.title,
      priorityScore: topic.priorityScore,
      allottedMinutes: 0,
      hasObservedRepeat: tQs.some((q) => q.sourceType === 'observed_repeat'),
      hasObservedSingle: tQs.some((q) => q.sourceType === 'observed_single'),
      questionCount: tQs.length,
    });
  }

  const phaseTotals = {
    phase1: { id: 'phase1', name: 'Core Coverage', days: 0, minutes: 0 },
    phase2: { id: 'phase2', name: 'High-Yield & Repeated Qs', days: 0, minutes: 0 },
    phase3: { id: 'phase3', name: 'Rapid Revision & Mocks', days: 0, minutes: 0 },
  };

  for (const day of schedule) {
    if (phaseTotals[day.phaseId]) {
      phaseTotals[day.phaseId].days += 1;
      phaseTotals[day.phaseId].minutes += day.totalMinutes;
    }
    for (const block of day.blocks) {
      const sEntry = subjectTotals.get(block.subjectId);
      if (sEntry) sEntry.totalMinutes += block.allottedMinutes;

      const tEntry = topicTotals.get(block.topicId);
      if (tEntry) tEntry.allottedMinutes += block.allottedMinutes;
    }
  }

  const subjectAllocations = Array.from(subjectTotals.values()).map((entry) => ({
    ...entry,
    totalHours: Number((entry.totalMinutes / 60).toFixed(1)),
    dailyAvgMinutes: Math.round(entry.totalMinutes / Math.max(1, schedule.length)),
    sharePercent: Number(((entry.totalMinutes / Math.max(1, totalScheduledMinutes)) * 100).toFixed(1)),
  }));

  const topicAllocations = Array.from(topicTotals.values()).sort(
    (a, b) => b.priorityScore - a.priorityScore || b.allottedMinutes - a.allottedMinutes
  );

  return {
    totalDays,
    totalHours: Number((totalScheduledMinutes / 60).toFixed(1)),
    subjectAllocations,
    topicAllocations,
    phaseSummary: Object.values(phaseTotals),
  };
}

function buildEmptySummary() {
  return {
    totalDays: 0,
    totalHours: 0,
    subjectAllocations: [],
    topicAllocations: [],
    phaseSummary: [],
  };
}
