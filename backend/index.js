const express = require('express');
const cors = require('cors');
const {
  getTodayISO,
  addDaysISO,
  getAllItems,
  createItem,
  updateItem,
  deleteItemById,
  getAllSubjects,
  createSubject,
  updateSubject,
  deleteSubjectById,
  getStudyLogs,
  createStudyLog,
  deleteStudyLogById,
  getProfile,
  updateProfile,
} = require('./db');
const { UNIVERSITY_PRESETS } = require('./presets');

const app = express();
const PORT = process.env.PORT || 5000;

const VALID_STATUSES = new Set(['pending', 'in_progress', 'completed']);

app.use(cors());
app.use(express.json());

function isPlainObject(val) {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function parsePositiveId(raw) {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function parseOptionalString(value, fallback) {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

function parseOptionalInt(value, fallback, { min = 1, max = 10000 } = {}) {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) return null;
  return parsed;
}

function parseOptionalFloat(value, fallback, { min = 0, max = 1000 } = {}) {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return null;
  return parsed;
}

function computeDaysRemaining(examDateISO) {
  const today = new Date(`${getTodayISO()}T00:00:00`);
  const exam = new Date(`${examDateISO}T00:00:00`);
  if (Number.isNaN(exam.getTime())) return 0;
  return Math.max(0, Math.round((exam.getTime() - today.getTime()) / 86400000));
}

function generateScheduleDays({ items, profile, days }) {
  const pendingItems = items
    .filter((item) => item.status !== 'completed')
    .sort((a, b) => b.priority_score - a.priority_score || a.id - b.id);

  const blockMins = Math.max(20, profile.preferred_block_mins || 45);
  const startISO = getTodayISO();
  const queue = pendingItems.map((item) => ({
    ...item,
    remainingMinutes: Math.max(15, item.est_minutes || 45),
  }));

  const schedule = [];
  let cursor = 0;

  for (let offset = 0; offset < days; offset += 1) {
    const dateISO = addDaysISO(startISO, offset);
    const dt = new Date(`${dateISO}T00:00:00`);
    const dayOfWeek = dt.getDay();
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    const dailyTargetMinutes = Math.round((isWeekend ? profile.weekend_hours : profile.weekday_hours) * 60);

    const blocks = [];
    let allottedToday = 0;

    if (queue.length > 0) {
      let guard = 0;
      while (allottedToday + 15 <= dailyTargetMinutes && guard < queue.length * 2) {
        const current = queue[cursor % queue.length];
        cursor += 1;
        guard += 1;
        if (current.remainingMinutes <= 0) continue;

        const remainingCapacity = dailyTargetMinutes - allottedToday;
        const duration = Math.min(blockMins, current.remainingMinutes, remainingCapacity);
        if (duration < 15) break;

        current.remainingMinutes -= duration;
        allottedToday += duration;
        blocks.push({
          itemId: current.id,
          title: current.title,
          subject: current.subject,
          unit: current.unit,
          priorityScore: current.priority_score,
          allottedMinutes: duration,
        });
      }
    }

    schedule.push({
      dayNumber: offset + 1,
      dateISO,
      isWeekend,
      targetMinutes: dailyTargetMinutes,
      scheduledMinutes: allottedToday,
      blocks,
    });
  }

  return schedule;
}

// --- Health & University Presets ---
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'exampulse-api' });
});

app.get('/api/universities', (_req, res) => {
  res.json({ presets: UNIVERSITY_PRESETS });
});

// --- Study Items / Topics ---
app.get('/api/items', (req, res) => {
  const status = typeof req.query.status === 'string' && req.query.status.trim() ? req.query.status.trim() : undefined;
  const subject = typeof req.query.subject === 'string' && req.query.subject.trim() ? req.query.subject.trim() : undefined;

  if (status && !VALID_STATUSES.has(status)) {
    return res.status(400).json({ error: 'Invalid status filter. Use pending, in_progress, or completed.' });
  }

  return res.json(getAllItems({ status, subject }));
});

app.post('/api/items', (req, res) => {
  const body = req.body;
  if (!isPlainObject(body)) {
    return res.status(400).json({ error: 'Request body must be a JSON object.' });
  }

  if (typeof body.title !== 'string' || body.title.trim().length === 0) {
    return res.status(400).json({ error: 'Field "title" is required and must be a non-empty string.' });
  }

  const subject = parseOptionalString(body.subject, 'General');
  const unit = parseOptionalString(body.unit, 'Unit 1');
  const difficulty = parseOptionalString(body.difficulty, 'Medium');
  const status = parseOptionalString(body.status, 'pending');
  if (subject === null || unit === null || difficulty === null || status === null) {
    return res.status(400).json({ error: 'Optional fields "subject", "unit", "difficulty", and "status" must be strings.' });
  }
  if (!VALID_STATUSES.has(status)) {
    return res.status(400).json({ error: 'Field "status" must be pending, in_progress, or completed.' });
  }

  const estMinutes = parseOptionalInt(body.est_minutes, 45, { min: 1, max: 1440 });
  if (estMinutes === null) {
    return res.status(400).json({ error: 'Field "est_minutes" must be a positive integer.' });
  }

  const priorityScore = parseOptionalFloat(body.priority_score, 5.0, { min: 0, max: 100 });
  if (priorityScore === null) {
    return res.status(400).json({ error: 'Field "priority_score" must be a non-negative number.' });
  }

  const created = createItem({
    title: body.title.trim(),
    subject,
    unit,
    difficulty,
    est_minutes: estMinutes,
    priority_score: priorityScore,
    status,
  });

  return res.status(201).json(created);
});

app.patch('/api/items/:id', (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid item id.' });
  if (!isPlainObject(req.body)) return res.status(400).json({ error: 'Request body must be a JSON object.' });

  const body = req.body;
  const updates = {};

  if (body.title !== undefined) {
    if (typeof body.title !== 'string' || body.title.trim().length === 0) {
      return res.status(400).json({ error: 'Field "title" must be a non-empty string.' });
    }
    updates.title = body.title.trim();
  }

  for (const field of ['subject', 'unit', 'difficulty']) {
    if (body[field] !== undefined) {
      if (typeof body[field] !== 'string' || body[field].trim().length === 0) {
        return res.status(400).json({ error: `Field "${field}" must be a non-empty string.` });
      }
      updates[field] = body[field].trim();
    }
  }

  if (body.status !== undefined) {
    if (typeof body.status !== 'string' || !VALID_STATUSES.has(body.status.trim())) {
      return res.status(400).json({ error: 'Field "status" must be pending, in_progress, or completed.' });
    }
    updates.status = body.status.trim();
  }

  if (body.est_minutes !== undefined) {
    const est = parseOptionalInt(body.est_minutes, null, { min: 1, max: 1440 });
    if (est === null) return res.status(400).json({ error: 'Field "est_minutes" must be a positive integer.' });
    updates.est_minutes = est;
  }

  if (body.priority_score !== undefined) {
    const score = parseOptionalFloat(body.priority_score, null, { min: 0, max: 100 });
    if (score === null) return res.status(400).json({ error: 'Field "priority_score" must be a non-negative number.' });
    updates.priority_score = score;
  }

  const updated = updateItem(id, updates);
  if (!updated) return res.status(404).json({ error: 'Item not found.' });
  return res.json(updated);
});

app.delete('/api/items/:id', (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid item id.' });

  const deleted = deleteItemById(id);
  if (!deleted) return res.status(404).json({ error: 'Item not found.' });
  return res.json({ deleted: true, id });
});

// --- Subjects ---
app.get('/api/subjects', (_req, res) => {
  res.json(getAllSubjects());
});

app.post('/api/subjects', (req, res) => {
  const body = req.body;
  if (!isPlainObject(body)) return res.status(400).json({ error: 'Request body must be a JSON object.' });
  if (typeof body.name !== 'string' || body.name.trim().length === 0) {
    return res.status(400).json({ error: 'Field "name" is required and must be a non-empty string.' });
  }

  const code = parseOptionalString(body.code, '');
  const difficulty = parseOptionalString(body.difficulty, 'Medium');
  const preparedness = parseOptionalString(body.preparedness, 'Not Started');
  const color = parseOptionalString(body.color, '#4f46e5');
  if (code === null || difficulty === null || preparedness === null || color === null) {
    return res.status(400).json({ error: 'Optional subject text fields must be strings.' });
  }

  const examWeightage = parseOptionalInt(body.exam_weightage, 100, { min: 1, max: 500 });
  if (examWeightage === null) {
    return res.status(400).json({ error: 'Field "exam_weightage" must be an integer between 1 and 500.' });
  }

  const created = createSubject({
    name: body.name.trim(),
    code,
    difficulty,
    preparedness,
    exam_weightage: examWeightage,
    color,
  });
  return res.status(201).json(created);
});

app.patch('/api/subjects/:id', (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid subject id.' });
  if (!isPlainObject(req.body)) return res.status(400).json({ error: 'Request body must be a JSON object.' });

  const body = req.body;
  const updates = {};
  for (const field of ['name', 'code', 'difficulty', 'preparedness', 'color']) {
    if (body[field] !== undefined) {
      if (typeof body[field] !== 'string') {
        return res.status(400).json({ error: `Field "${field}" must be a string.` });
      }
      if (field === 'name' && body[field].trim().length === 0) {
        return res.status(400).json({ error: 'Field "name" cannot be empty.' });
      }
      updates[field] = body[field].trim();
    }
  }

  if (body.exam_weightage !== undefined) {
    const weight = parseOptionalInt(body.exam_weightage, null, { min: 1, max: 500 });
    if (weight === null) return res.status(400).json({ error: 'Field "exam_weightage" must be an integer between 1 and 500.' });
    updates.exam_weightage = weight;
  }

  const updated = updateSubject(id, updates);
  if (!updated) return res.status(404).json({ error: 'Subject not found.' });
  return res.json(updated);
});

app.delete('/api/subjects/:id', (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid subject id.' });

  const deleted = deleteSubjectById(id);
  if (!deleted) return res.status(404).json({ error: 'Subject not found.' });
  return res.json({ deleted: true, id });
});

// --- Study Logs ---
app.get('/api/logs', (_req, res) => {
  res.json(getStudyLogs());
});

app.post('/api/logs', (req, res) => {
  const body = req.body;
  if (!isPlainObject(body)) return res.status(400).json({ error: 'Request body must be a JSON object.' });

  if (typeof body.subject_name !== 'string' || body.subject_name.trim().length === 0) {
    return res.status(400).json({ error: 'Field "subject_name" is required and must be a non-empty string.' });
  }
  if (typeof body.topic_title !== 'string' || body.topic_title.trim().length === 0) {
    return res.status(400).json({ error: 'Field "topic_title" is required and must be a non-empty string.' });
  }

  const minutesStudied = parseOptionalInt(body.minutes_studied, null, { min: 1, max: 1440 });
  if (minutesStudied === null) {
    return res.status(400).json({ error: 'Field "minutes_studied" is required and must be a positive integer.' });
  }

  const notes = parseOptionalString(body.notes, '');
  if (notes === null) return res.status(400).json({ error: 'Field "notes" must be a string.' });

  const created = createStudyLog({
    subject_name: body.subject_name.trim(),
    topic_title: body.topic_title.trim(),
    minutes_studied: minutesStudied,
    notes,
  });
  return res.status(201).json(created);
});

app.delete('/api/logs/:id', (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid log id.' });

  const deleted = deleteStudyLogById(id);
  if (!deleted) return res.status(404).json({ error: 'Study log not found.' });
  return res.json({ deleted: true, id });
});

// --- Exam Profile, Dashboard & Schedule ---
app.get('/api/profile', (_req, res) => {
  res.json(getProfile());
});

app.put('/api/profile', (req, res) => {
  const body = req.body;
  if (!isPlainObject(body)) return res.status(400).json({ error: 'Request body must be a JSON object.' });

  const updates = {};
  for (const field of ['institution_name', 'course_regulation', 'exam_pattern', 'start_date', 'exam_date']) {
    if (body[field] !== undefined) {
      if (typeof body[field] !== 'string' || body[field].trim().length === 0) {
        return res.status(400).json({ error: `Field "${field}" must be a non-empty string.` });
      }
      updates[field] = body[field].trim();
    }
  }

  if (body.weekday_hours !== undefined) {
    const val = parseOptionalFloat(body.weekday_hours, null, { min: 0.5, max: 18 });
    if (val === null) return res.status(400).json({ error: 'Field "weekday_hours" must be between 0.5 and 18.' });
    updates.weekday_hours = val;
  }

  if (body.weekend_hours !== undefined) {
    const val = parseOptionalFloat(body.weekend_hours, null, { min: 0.5, max: 18 });
    if (val === null) return res.status(400).json({ error: 'Field "weekend_hours" must be between 0.5 and 18.' });
    updates.weekend_hours = val;
  }

  if (body.preferred_block_mins !== undefined) {
    const val = parseOptionalInt(body.preferred_block_mins, null, { min: 15, max: 180 });
    if (val === null) return res.status(400).json({ error: 'Field "preferred_block_mins" must be an integer between 15 and 180.' });
    updates.preferred_block_mins = val;
  }

  return res.json(updateProfile(updates));
});

app.get('/api/dashboard', (_req, res) => {
  const profile = getProfile();
  const items = getAllItems();
  const subjects = getAllSubjects();
  const { summary: logSummary } = getStudyLogs();

  const counts = {
    total: items.length,
    pending: items.filter((i) => i.status === 'pending').length,
    in_progress: items.filter((i) => i.status === 'in_progress').length,
    completed: items.filter((i) => i.status === 'completed').length,
  };

  const totalPlannedMinutes = items.reduce((acc, i) => acc + i.est_minutes, 0);
  const completedMinutes = items
    .filter((i) => i.status === 'completed')
    .reduce((acc, i) => acc + i.est_minutes, 0);

  const topPriorityItems = items
    .filter((i) => i.status !== 'completed')
    .sort((a, b) => b.priority_score - a.priority_score || a.id - b.id)
    .slice(0, 5);

  res.json({
    profile,
    daysRemaining: computeDaysRemaining(profile.exam_date),
    counts,
    completionRate: counts.total > 0 ? Math.round((counts.completed / counts.total) * 100) : 0,
    totalPlannedMinutes,
    completedMinutes,
    totalStudiedMinutes: logSummary.totalMinutes,
    sessionCount: logSummary.sessionCount,
    subjects,
    topPriorityItems,
  });
});

app.get('/api/schedule', (req, res) => {
  const daysParam = req.query.days !== undefined ? parseOptionalInt(req.query.days, 7, { min: 1, max: 30 }) : 7;
  if (daysParam === null) {
    return res.status(400).json({ error: 'Query parameter "days" must be an integer between 1 and 30.' });
  }

  const profile = getProfile();
  const items = getAllItems();
  const days = generateScheduleDays({ items, profile, days: daysParam });

  return res.json({
    daysRequested: daysParam,
    preferredBlockMins: profile.preferred_block_mins,
    schedule: days,
  });
});

app.use((err, _req, res, _next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Malformed JSON body.' });
  }
  console.error('Unhandled backend error:', err);
  return res.status(500).json({ error: 'Internal server error.' });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`ExamPulse Backend API listening at http://localhost:${PORT}`);
  });
}

module.exports = app;
