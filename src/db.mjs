import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createDemoState, getTodayISO, SUBJECT_COLORS } from '../shared/demoData.js';
import { analyzeAllSubjects } from '../shared/analyzer.js';
import { generateSchedule, computePlanSummary, diffDaysInclusive } from '../shared/scheduler.js';

const PLAN_ID = 'default-plan';

export class ExamPulseDB {
  constructor(dbPath = './data/exampulse.db') {
    if (dbPath !== ':memory:') {
      mkdirSync(dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initSchema();
    this.ensureInitialized();
  }

  initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS study_plans (
        id TEXT PRIMARY KEY,
        institution_name TEXT NOT NULL,
        course_regulation TEXT NOT NULL,
        exam_pattern TEXT NOT NULL,
        start_date TEXT NOT NULL,
        exam_date TEXT NOT NULL,
        weekday_hours REAL NOT NULL,
        weekend_hours REAL NOT NULL,
        preferred_block_mins INTEGER NOT NULL DEFAULT 45,
        catchup_sunday_evening INTEGER NOT NULL DEFAULT 1
      );

      CREATE TABLE IF NOT EXISTS subjects (
        id TEXT PRIMARY KEY,
        plan_id TEXT NOT NULL REFERENCES study_plans(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        code TEXT NOT NULL DEFAULT '',
        difficulty TEXT NOT NULL DEFAULT 'Medium',
        preparedness TEXT NOT NULL DEFAULT 'Not Started',
        exam_weightage INTEGER NOT NULL DEFAULT 100,
        color TEXT NOT NULL,
        raw_syllabus TEXT NOT NULL DEFAULT '',
        paper1_text TEXT NOT NULL DEFAULT '',
        paper2_text TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS topics (
        id TEXT PRIMARY KEY,
        plan_id TEXT NOT NULL REFERENCES study_plans(id) ON DELETE CASCADE,
        subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
        unit TEXT NOT NULL,
        title TEXT NOT NULL,
        est_minutes INTEGER NOT NULL,
        priority_score REAL NOT NULL,
        observed_count INTEGER NOT NULL DEFAULT 0,
        predicted_count INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'pending'
      );

      CREATE TABLE IF NOT EXISTS questions (
        id TEXT PRIMARY KEY,
        plan_id TEXT NOT NULL REFERENCES study_plans(id) ON DELETE CASCADE,
        subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
        topic_id TEXT NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
        topic_title TEXT NOT NULL,
        unit TEXT NOT NULL,
        question_text TEXT NOT NULL,
        marks INTEGER NOT NULL DEFAULT 8,
        repeat_count INTEGER NOT NULL DEFAULT 0,
        source_type TEXT NOT NULL,
        source_label TEXT NOT NULL,
        importance_tier TEXT NOT NULL,
        confidence TEXT NOT NULL,
        papers_seen_json TEXT NOT NULL DEFAULT '[]',
        mastered INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS schedule_blocks (
        id TEXT PRIMARY KEY,
        plan_id TEXT NOT NULL REFERENCES study_plans(id) ON DELETE CASCADE,
        day_number INTEGER NOT NULL,
        date_iso TEXT NOT NULL,
        is_weekend INTEGER NOT NULL DEFAULT 0,
        is_catchup_day INTEGER NOT NULL DEFAULT 0,
        buffer_minutes INTEGER NOT NULL DEFAULT 0,
        phase_id TEXT NOT NULL,
        phase_name TEXT NOT NULL,
        subject_id TEXT NOT NULL,
        subject_name TEXT NOT NULL,
        subject_code TEXT NOT NULL DEFAULT '',
        subject_color TEXT NOT NULL,
        topic_id TEXT NOT NULL,
        topic_title TEXT NOT NULL,
        unit TEXT NOT NULL,
        priority_score REAL NOT NULL,
        allotted_minutes INTEGER NOT NULL,
        guided_steps_json TEXT NOT NULL DEFAULT '[]',
        questions_json TEXT NOT NULL DEFAULT '[]',
        completed INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS study_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        plan_id TEXT NOT NULL REFERENCES study_plans(id) ON DELETE CASCADE,
        subject_name TEXT NOT NULL,
        topic_title TEXT NOT NULL,
        minutes_studied INTEGER NOT NULL,
        logged_at TEXT NOT NULL
      );
    `);
  }

  ensureInitialized() {
    const row = this.db.prepare('SELECT id FROM study_plans WHERE id = ?').get(PLAN_ID);
    if (!row) {
      this.seedDemoData();
    }
  }

  seedDemoData() {
    const demo = createDemoState();
    this.db.exec('DELETE FROM study_plans;');
    this.insertPlanAndSubjects(demo.profile, demo.subjects);
    this.rebuildAnalysisAndSchedule({ preserveProgress: false });
  }

  resetBlank() {
    const demo = createDemoState();
    this.db.exec('DELETE FROM study_plans;');
    this.insertPlanAndSubjects(demo.profile, [
      {
        id: `subj-${Date.now()}`,
        name: 'Subject 1',
        code: '',
        difficulty: 'Medium',
        preparedness: 'Not Started',
        examWeightage: 100,
        color: SUBJECT_COLORS[0],
        rawSyllabus: '',
        paper1Text: '',
        paper2Text: '',
      },
    ]);
    this.rebuildAnalysisAndSchedule({ preserveProgress: false });
  }

  insertPlanAndSubjects(profile, subjects) {
    this.db
      .prepare(
        `INSERT INTO study_plans (
          id, institution_name, course_regulation, exam_pattern,
          start_date, exam_date, weekday_hours, weekend_hours,
          preferred_block_mins, catchup_sunday_evening
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        PLAN_ID,
        profile.institutionName || '',
        profile.courseRegulation || '',
        profile.examPattern || '',
        profile.startDate || getTodayISO(),
        profile.examDate,
        Number(profile.weekdayHours) || 4,
        Number(profile.weekendHours) || 6,
        Number(profile.preferredBlockMins) || 45,
        profile.catchupSundayEvening ? 1 : 0
      );

    const insSubj = this.db.prepare(
      `INSERT INTO subjects (
        id, plan_id, name, code, difficulty, preparedness,
        exam_weightage, color, raw_syllabus, paper1_text, paper2_text, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    subjects.forEach((s, idx) => {
      insSubj.run(
        s.id,
        PLAN_ID,
        s.name || 'Untitled Subject',
        s.code || '',
        s.difficulty || 'Medium',
        s.preparedness || 'Not Started',
        Number(s.examWeightage) || 100,
        s.color || SUBJECT_COLORS[idx % SUBJECT_COLORS.length],
        s.rawSyllabus || '',
        s.paper1Text || '',
        s.paper2Text || '',
        idx
      );
    });
  }

  getProfile() {
    const row = this.db.prepare('SELECT * FROM study_plans WHERE id = ?').get(PLAN_ID);
    return {
      institutionName: row.institution_name,
      courseRegulation: row.course_regulation,
      examPattern: row.exam_pattern,
      startDate: row.start_date,
      examDate: row.exam_date,
      weekdayHours: row.weekday_hours,
      weekendHours: row.weekend_hours,
      preferredBlockMins: row.preferred_block_mins,
      catchupSundayEvening: Boolean(row.catchup_sunday_evening),
    };
  }

  getSubjects() {
    const rows = this.db
      .prepare('SELECT * FROM subjects WHERE plan_id = ? ORDER BY sort_order ASC, rowid ASC')
      .all(PLAN_ID);
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      code: r.code,
      difficulty: r.difficulty,
      preparedness: r.preparedness,
      examWeightage: r.exam_weightage,
      color: r.color,
      rawSyllabus: r.raw_syllabus,
      paper1Text: r.paper1_text,
      paper2Text: r.paper2_text,
    }));
  }

  saveProfile(profile) {
    this.db
      .prepare(
        `UPDATE study_plans
         SET institution_name = ?, course_regulation = ?, exam_pattern = ?,
             exam_date = ?, weekday_hours = ?, weekend_hours = ?,
             catchup_sunday_evening = ?
         WHERE id = ?`
      )
      .run(
        profile.institutionName || '',
        profile.courseRegulation || '',
        profile.examPattern || '',
        profile.examDate,
        Number(profile.weekdayHours) || 4,
        Number(profile.weekendHours) || 6,
        profile.catchupSundayEvening ? 1 : 0,
        PLAN_ID
      );
  }

  replaceSubjects(subjects) {
    this.db.prepare('DELETE FROM subjects WHERE plan_id = ?').run(PLAN_ID);
    const insSubj = this.db.prepare(
      `INSERT INTO subjects (
        id, plan_id, name, code, difficulty, preparedness,
        exam_weightage, color, raw_syllabus, paper1_text, paper2_text, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    subjects.forEach((s, idx) => {
      insSubj.run(
        s.id || `subj-${Date.now()}-${idx}`,
        PLAN_ID,
        s.name || 'Untitled Subject',
        s.code || '',
        s.difficulty || 'Medium',
        s.preparedness || 'Not Started',
        Number(s.examWeightage) || 100,
        s.color || SUBJECT_COLORS[idx % SUBJECT_COLORS.length],
        s.rawSyllabus || '',
        s.paper1Text || '',
        s.paper2Text || '',
        idx
      );
    });
  }

  rebuildAnalysisAndSchedule({ startFromISO = null, preserveProgress = true, extraQuestions = null } = {}) {
    const profile = this.getProfile();
    const subjects = this.getSubjects();

    const prevCompletedIds = preserveProgress
      ? new Set(
          this.db
            .prepare('SELECT id FROM schedule_blocks WHERE plan_id = ? AND completed = 1')
            .all(PLAN_ID)
            .map((r) => r.id)
        )
      : new Set();

    const prevMasteredIds = preserveProgress
      ? new Set(
          this.db
            .prepare('SELECT id FROM questions WHERE plan_id = ? AND mastered = 1')
            .all(PLAN_ID)
            .map((r) => r.id)
        )
      : new Set();

    const { topics, questions } = analyzeAllSubjects(subjects, profile);

    // Optional AI-enriched question replacements if provided
    if (Array.isArray(extraQuestions) && extraQuestions.length) {
      const byTopic = new Map(extraQuestions.map((q) => [q.topicId, q]));
      for (const q of questions) {
        if (q.sourceType === 'ai_predicted' && byTopic.has(q.topicId)) {
          const aiQ = byTopic.get(q.topicId);
          if (aiQ.questionText) q.questionText = aiQ.questionText;
          if (aiQ.marks) q.marks = Number(aiQ.marks) || q.marks;
          q.sourceLabel = `AI-Enhanced (${profile.institutionName || 'Pattern'})`;
        }
      }
    }

    const { schedule } = generateSchedule(
      { profile, subjects, topics, questions },
      { startFromISO: startFromISO || profile.startDate }
    );

    this.db.prepare('DELETE FROM schedule_blocks WHERE plan_id = ?').run(PLAN_ID);
    this.db.prepare('DELETE FROM questions WHERE plan_id = ?').run(PLAN_ID);
    this.db.prepare('DELETE FROM topics WHERE plan_id = ?').run(PLAN_ID);

    const insTopic = this.db.prepare(
      `INSERT INTO topics (id, plan_id, subject_id, unit, title, est_minutes, priority_score, observed_count, predicted_count, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const t of topics) {
      insTopic.run(t.id, PLAN_ID, t.subjectId, t.unit, t.title, t.estMinutes, t.priorityScore, t.observedCount, t.predictedCount, t.status);
    }

    const insQ = this.db.prepare(
      `INSERT INTO questions (
        id, plan_id, subject_id, topic_id, topic_title, unit, question_text, marks,
        repeat_count, source_type, source_label, importance_tier, confidence, papers_seen_json, mastered
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const q of questions) {
      insQ.run(
        q.id,
        PLAN_ID,
        q.subjectId,
        q.topicId,
        q.topicTitle,
        q.unit,
        q.questionText,
        q.marks,
        q.repeatCount,
        q.sourceType,
        q.sourceLabel,
        q.importanceTier,
        q.confidence,
        JSON.stringify(q.papersSeenIn || []),
        prevMasteredIds.has(q.id) ? 1 : 0
      );
    }

    const insBlock = this.db.prepare(
      `INSERT INTO schedule_blocks (
        id, plan_id, day_number, date_iso, is_weekend, is_catchup_day, buffer_minutes,
        phase_id, phase_name, subject_id, subject_name, subject_code, subject_color,
        topic_id, topic_title, unit, priority_score, allotted_minutes, guided_steps_json, questions_json, completed
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    for (const day of schedule) {
      for (const b of day.blocks) {
        insBlock.run(
          b.id,
          PLAN_ID,
          day.dayNumber,
          day.dateISO,
          day.isWeekend ? 1 : 0,
          day.isCatchupDay ? 1 : 0,
          day.bufferMinutes || 0,
          b.phaseId,
          b.phaseName,
          b.subjectId,
          b.subjectName,
          b.subjectCode || '',
          b.subjectColor,
          b.topicId,
          b.topicTitle,
          b.unit,
          b.priorityScore,
          b.allottedMinutes,
          JSON.stringify(b.guidedSteps || []),
          JSON.stringify(b.questions || []),
          prevCompletedIds.has(b.id) ? 1 : 0
        );
      }
    }
  }

  toggleBlock(blockId) {
    const row = this.db.prepare('SELECT completed FROM schedule_blocks WHERE id = ? AND plan_id = ?').get(blockId, PLAN_ID);
    if (!row) return null;
    const next = row.completed ? 0 : 1;
    this.db.prepare('UPDATE schedule_blocks SET completed = ? WHERE id = ? AND plan_id = ?').run(next, blockId, PLAN_ID);
    return Boolean(next);
  }

  toggleQuestion(questionId) {
    const row = this.db.prepare('SELECT mastered FROM questions WHERE id = ? AND plan_id = ?').get(questionId, PLAN_ID);
    if (!row) return null;
    const next = row.mastered ? 0 : 1;
    this.db.prepare('UPDATE questions SET mastered = ? WHERE id = ? AND plan_id = ?').run(next, questionId, PLAN_ID);
    return Boolean(next);
  }

  addStudyLog({ subjectName, topicTitle, minutesStudied }) {
    const loggedAt = new Date().toISOString();
    this.db
      .prepare('INSERT INTO study_logs (plan_id, subject_name, topic_title, minutes_studied, logged_at) VALUES (?, ?, ?, ?, ?)')
      .run(PLAN_ID, subjectName || 'General Study', topicTitle || 'Focus Session', Number(minutesStudied) || 0, loggedAt);
  }

  getFullState() {
    const profile = this.getProfile();
    const subjects = this.getSubjects();

    const topics = this.db
      .prepare('SELECT * FROM topics WHERE plan_id = ? ORDER BY rowid ASC')
      .all(PLAN_ID)
      .map((r) => ({
        id: r.id,
        subjectId: r.subject_id,
        unit: r.unit,
        title: r.title,
        estMinutes: r.est_minutes,
        priorityScore: r.priority_score,
        observedCount: r.observed_count,
        predictedCount: r.predicted_count,
        status: r.status,
      }));

    const questions = this.db
      .prepare('SELECT * FROM questions WHERE plan_id = ? ORDER BY rowid ASC')
      .all(PLAN_ID)
      .map((r) => ({
        id: r.id,
        subjectId: r.subject_id,
        topicId: r.topic_id,
        topicTitle: r.topic_title,
        unit: r.unit,
        questionText: r.question_text,
        marks: r.marks,
        repeatCount: r.repeat_count,
        sourceType: r.source_type,
        sourceLabel: r.source_label,
        importanceTier: r.importance_tier,
        confidence: r.confidence,
        papersSeenIn: JSON.parse(r.papers_seen_json || '[]'),
        mastered: Boolean(r.mastered),
      }));

    const blockRows = this.db
      .prepare('SELECT * FROM schedule_blocks WHERE plan_id = ? ORDER BY day_number ASC, rowid ASC')
      .all(PLAN_ID);

    const dayMap = new Map();
    const completedBlockIds = [];

    for (const r of blockRows) {
      if (r.completed) completedBlockIds.push(r.id);

      if (!dayMap.has(r.day_number)) {
        dayMap.set(r.day_number, {
          dayNumber: r.day_number,
          dateISO: r.date_iso,
          isWeekend: Boolean(r.is_weekend),
          isCatchupDay: Boolean(r.is_catchup_day),
          bufferMinutes: r.buffer_minutes,
          phaseId: r.phase_id,
          phaseName: r.phase_name,
          totalMinutes: 0,
          blocks: [],
        });
      }

      const day = dayMap.get(r.day_number);
      day.totalMinutes += r.allotted_minutes;
      day.blocks.push({
        id: r.id,
        dayNumber: r.day_number,
        dateISO: r.date_iso,
        phaseId: r.phase_id,
        phaseName: r.phase_name,
        subjectId: r.subject_id,
        subjectName: r.subject_name,
        subjectCode: r.subject_code,
        subjectColor: r.subject_color,
        topicId: r.topic_id,
        topicTitle: r.topic_title,
        unit: r.unit,
        priorityScore: r.priority_score,
        allottedMinutes: r.allotted_minutes,
        guidedSteps: JSON.parse(r.guided_steps_json || '[]'),
        questions: JSON.parse(r.questions_json || '[]'),
        completed: Boolean(r.completed),
      });
    }

    const schedule = Array.from(dayMap.values());
    const masteredQuestionIds = questions.filter((q) => q.mastered).map((q) => q.id);

    const studyLogs = this.db
      .prepare('SELECT id, subject_name, topic_title, minutes_studied, logged_at FROM study_logs WHERE plan_id = ? ORDER BY id DESC LIMIT 30')
      .all(PLAN_ID)
      .map((r) => ({
        id: r.id,
        subjectName: r.subject_name,
        topicTitle: r.topic_title,
        minutesStudied: r.minutes_studied,
        loggedAt: r.logged_at,
      }));

    const totalDays = diffDaysInclusive(profile.startDate, profile.examDate);
    const summary = computePlanSummary(schedule, subjects, topics, questions, totalDays);

    return {
      profile,
      subjects,
      topics,
      questions,
      schedule,
      completedBlockIds,
      masteredQuestionIds,
      studyLogs,
      summary,
    };
  }
}
