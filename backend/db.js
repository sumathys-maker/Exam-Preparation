const path = require('path');
const Database = require('better-sqlite3');

const DB_PATH = path.join(__dirname, 'database.sqlite');
const db = new Database(DB_PATH);

function getTodayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysISO(baseISO, offsetDays) {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + offsetDays);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

db.exec(`
  CREATE TABLE IF NOT EXISTS items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    subject TEXT NOT NULL DEFAULT 'General',
    unit TEXT NOT NULL DEFAULT 'Unit 1',
    difficulty TEXT NOT NULL DEFAULT 'Medium',
    est_minutes INTEGER NOT NULL DEFAULT 45,
    priority_score REAL NOT NULL DEFAULT 5.0,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS subjects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    code TEXT NOT NULL DEFAULT '',
    difficulty TEXT NOT NULL DEFAULT 'Medium',
    preparedness TEXT NOT NULL DEFAULT 'Not Started',
    exam_weightage INTEGER NOT NULL DEFAULT 100,
    color TEXT NOT NULL DEFAULT '#4f46e5',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS study_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    subject_name TEXT NOT NULL,
    topic_title TEXT NOT NULL,
    minutes_studied INTEGER NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    logged_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS study_profile (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    institution_name TEXT NOT NULL,
    course_regulation TEXT NOT NULL,
    exam_pattern TEXT NOT NULL,
    start_date TEXT NOT NULL,
    exam_date TEXT NOT NULL,
    weekday_hours REAL NOT NULL DEFAULT 4.0,
    weekend_hours REAL NOT NULL DEFAULT 6.0,
    preferred_block_mins INTEGER NOT NULL DEFAULT 45,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

function seedIfEmpty() {
  const { count: itemCount } = db.prepare('SELECT COUNT(*) AS count FROM items').get();
  if (itemCount === 0) {
    const insertItem = db.prepare(`
      INSERT INTO items (title, subject, unit, difficulty, est_minutes, priority_score, status)
      VALUES (@title, @subject, @unit, @difficulty, @est_minutes, @priority_score, @status)
    `);
    const seedItems = [
      {
        title: 'Normalization & Functional Dependencies (BCNF / 3NF)',
        subject: 'Database Management Systems',
        unit: 'Unit 3',
        difficulty: 'Hard',
        est_minutes: 60,
        priority_score: 9.2,
        status: 'pending',
      },
      {
        title: 'CPU Scheduling & Deadlock Avoidance (Banker Algorithm)',
        subject: 'Operating Systems',
        unit: 'Unit 2',
        difficulty: 'Medium',
        est_minutes: 45,
        priority_score: 8.4,
        status: 'in_progress',
      },
    ];
    db.transaction((rows) => {
      for (const row of rows) insertItem.run(row);
    })(seedItems);
  }

  const { count: subjCount } = db.prepare('SELECT COUNT(*) AS count FROM subjects').get();
  if (subjCount === 0) {
    const insertSubject = db.prepare(`
      INSERT INTO subjects (name, code, difficulty, preparedness, exam_weightage, color)
      VALUES (@name, @code, @difficulty, @preparedness, @exam_weightage, @color)
    `);
    const seedSubjects = [
      {
        name: 'Data Structures & Algorithms',
        code: 'CS3401',
        difficulty: 'Hard',
        preparedness: 'Partial',
        exam_weightage: 100,
        color: '#4f46e5',
      },
      {
        name: 'Operating Systems',
        code: 'CS3451',
        difficulty: 'Medium',
        preparedness: 'In Progress',
        exam_weightage: 100,
        color: '#0d9488',
      },
      {
        name: 'Database Management Systems',
        code: 'CS3492',
        difficulty: 'Hard',
        preparedness: 'Not Started',
        exam_weightage: 100,
        color: '#d97706',
      },
    ];
    db.transaction((rows) => {
      for (const row of rows) insertSubject.run(row);
    })(seedSubjects);
  }

  const { count: logCount } = db.prepare('SELECT COUNT(*) AS count FROM study_logs').get();
  if (logCount === 0) {
    const insertLog = db.prepare(`
      INSERT INTO study_logs (subject_name, topic_title, minutes_studied, notes)
      VALUES (@subject_name, @topic_title, @minutes_studied, @notes)
    `);
    const seedLogs = [
      {
        subject_name: 'Operating Systems',
        topic_title: 'CPU Scheduling & Deadlock Avoidance (Banker Algorithm)',
        minutes_studied: 45,
        notes: 'Solved 2 Banker safety sequence numerical problems',
      },
      {
        subject_name: 'Data Structures & Algorithms',
        topic_title: 'AVL Tree Rotations & Complexity Analysis',
        minutes_studied: 50,
        notes: 'Reviewed LL, RR, LR, RL insertion cases',
      },
    ];
    db.transaction((rows) => {
      for (const row of rows) insertLog.run(row);
    })(seedLogs);
  }

  const profileRow = db.prepare('SELECT id FROM study_profile WHERE id = 1').get();
  if (!profileRow) {
    const startDate = getTodayISO();
    const examDate = addDaysISO(startDate, 90);
    db.prepare(`
      INSERT INTO study_profile (
        id, institution_name, course_regulation, exam_pattern,
        start_date, exam_date, weekday_hours, weekend_hours, preferred_block_mins
      )
      VALUES (1, @institution_name, @course_regulation, @exam_pattern, @start_date, @exam_date, @weekday_hours, @weekend_hours, @preferred_block_mins)
    `).run({
      institution_name: 'Anna University',
      course_regulation: 'B.E. CSE — Regulation 2021',
      exam_pattern: 'Part A (10 x 2M = 20M) + Part B (5 x 13M = 65M) + Part C (1 x 15M = 15M)',
      start_date: startDate,
      exam_date: examDate,
      weekday_hours: 4.0,
      weekend_hours: 6.0,
      preferred_block_mins: 45,
    });
  }
}

seedIfEmpty();

// --- Items (Study Topics / Tasks) ---
const selectItemByIdStmt = db.prepare(`
  SELECT id, title, subject, unit, difficulty, est_minutes, priority_score, status, created_at
  FROM items
  WHERE id = ?
`);

const insertItemStmt = db.prepare(`
  INSERT INTO items (title, subject, unit, difficulty, est_minutes, priority_score, status)
  VALUES (@title, @subject, @unit, @difficulty, @est_minutes, @priority_score, @status)
`);

const deleteItemByIdStmt = db.prepare('DELETE FROM items WHERE id = ?');

function getAllItems({ status, subject } = {}) {
  const clauses = [];
  const params = {};
  if (status) {
    clauses.push('status = @status');
    params.status = status;
  }
  if (subject) {
    clauses.push('LOWER(subject) = LOWER(@subject)');
    params.subject = subject;
  }
  const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  return db
    .prepare(`
      SELECT id, title, subject, unit, difficulty, est_minutes, priority_score, status, created_at
      FROM items
      ${whereSql}
      ORDER BY created_at DESC, id DESC
    `)
    .all(params);
}

function getItemById(id) {
  return selectItemByIdStmt.get(id);
}

function createItem({
  title,
  subject = 'General',
  unit = 'Unit 1',
  difficulty = 'Medium',
  est_minutes = 45,
  priority_score = 5.0,
  status = 'pending',
}) {
  const result = insertItemStmt.run({
    title,
    subject,
    unit,
    difficulty,
    est_minutes,
    priority_score,
    status,
  });
  return selectItemByIdStmt.get(result.lastInsertRowid);
}

function updateItem(id, updates) {
  const existing = selectItemByIdStmt.get(id);
  if (!existing) return null;

  const merged = {
    id,
    title: updates.title ?? existing.title,
    subject: updates.subject ?? existing.subject,
    unit: updates.unit ?? existing.unit,
    difficulty: updates.difficulty ?? existing.difficulty,
    est_minutes: updates.est_minutes ?? existing.est_minutes,
    priority_score: updates.priority_score ?? existing.priority_score,
    status: updates.status ?? existing.status,
  };

  db.prepare(`
    UPDATE items
    SET title = @title,
        subject = @subject,
        unit = @unit,
        difficulty = @difficulty,
        est_minutes = @est_minutes,
        priority_score = @priority_score,
        status = @status
    WHERE id = @id
  `).run(merged);

  return selectItemByIdStmt.get(id);
}

function deleteItemById(id) {
  return deleteItemByIdStmt.run(id).changes > 0;
}

// --- Subjects ---
const selectAllSubjectsStmt = db.prepare(`
  SELECT
    s.id, s.name, s.code, s.difficulty, s.preparedness, s.exam_weightage, s.color, s.created_at,
    (SELECT COUNT(*) FROM items i WHERE LOWER(i.subject) = LOWER(s.name)) AS item_count,
    (SELECT COUNT(*) FROM items i WHERE LOWER(i.subject) = LOWER(s.name) AND i.status = 'completed') AS completed_count,
    (SELECT COALESCE(SUM(l.minutes_studied), 0) FROM study_logs l WHERE LOWER(l.subject_name) = LOWER(s.name)) AS studied_minutes
  FROM subjects s
  ORDER BY s.created_at DESC, s.id DESC
`);

const selectSubjectByIdStmt = db.prepare(`
  SELECT id, name, code, difficulty, preparedness, exam_weightage, color, created_at
  FROM subjects
  WHERE id = ?
`);

function getAllSubjects() {
  return selectAllSubjectsStmt.all();
}

function createSubject({
  name,
  code = '',
  difficulty = 'Medium',
  preparedness = 'Not Started',
  exam_weightage = 100,
  color = '#4f46e5',
}) {
  const result = db
    .prepare(`
      INSERT INTO subjects (name, code, difficulty, preparedness, exam_weightage, color)
      VALUES (@name, @code, @difficulty, @preparedness, @exam_weightage, @color)
    `)
    .run({ name, code, difficulty, preparedness, exam_weightage, color });

  return selectSubjectByIdStmt.get(result.lastInsertRowid);
}

function updateSubject(id, updates) {
  const existing = selectSubjectByIdStmt.get(id);
  if (!existing) return null;

  const merged = {
    id,
    name: updates.name ?? existing.name,
    code: updates.code ?? existing.code,
    difficulty: updates.difficulty ?? existing.difficulty,
    preparedness: updates.preparedness ?? existing.preparedness,
    exam_weightage: updates.exam_weightage ?? existing.exam_weightage,
    color: updates.color ?? existing.color,
  };

  db.prepare(`
    UPDATE subjects
    SET name = @name,
        code = @code,
        difficulty = @difficulty,
        preparedness = @preparedness,
        exam_weightage = @exam_weightage,
        color = @color
    WHERE id = @id
  `).run(merged);

  return selectSubjectByIdStmt.get(id);
}

function deleteSubjectById(id) {
  return db.prepare('DELETE FROM subjects WHERE id = ?').run(id).changes > 0;
}

// --- Study Logs ---
const selectAllLogsStmt = db.prepare(`
  SELECT id, subject_name, topic_title, minutes_studied, notes, logged_at
  FROM study_logs
  ORDER BY logged_at DESC, id DESC
`);

const selectLogByIdStmt = db.prepare(`
  SELECT id, subject_name, topic_title, minutes_studied, notes, logged_at
  FROM study_logs
  WHERE id = ?
`);

function getStudyLogs() {
  const logs = selectAllLogsStmt.all();
  const totalMinutes = logs.reduce((acc, row) => acc + row.minutes_studied, 0);
  return {
    logs,
    summary: {
      totalMinutes,
      sessionCount: logs.length,
    },
  };
}

function createStudyLog({ subject_name, topic_title, minutes_studied, notes = '' }) {
  const result = db
    .prepare(`
      INSERT INTO study_logs (subject_name, topic_title, minutes_studied, notes)
      VALUES (@subject_name, @topic_title, @minutes_studied, @notes)
    `)
    .run({ subject_name, topic_title, minutes_studied, notes });

  return selectLogByIdStmt.get(result.lastInsertRowid);
}

function deleteStudyLogById(id) {
  return db.prepare('DELETE FROM study_logs WHERE id = ?').run(id).changes > 0;
}

// --- Study Profile ---
function getProfile() {
  return db
    .prepare(`
      SELECT id, institution_name, course_regulation, exam_pattern,
             start_date, exam_date, weekday_hours, weekend_hours,
             preferred_block_mins, updated_at
      FROM study_profile
      WHERE id = 1
    `)
    .get();
}

function updateProfile(updates) {
  const existing = getProfile();
  const merged = {
    institution_name: updates.institution_name ?? existing.institution_name,
    course_regulation: updates.course_regulation ?? existing.course_regulation,
    exam_pattern: updates.exam_pattern ?? existing.exam_pattern,
    start_date: updates.start_date ?? existing.start_date,
    exam_date: updates.exam_date ?? existing.exam_date,
    weekday_hours: updates.weekday_hours ?? existing.weekday_hours,
    weekend_hours: updates.weekend_hours ?? existing.weekend_hours,
    preferred_block_mins: updates.preferred_block_mins ?? existing.preferred_block_mins,
  };

  db.prepare(`
    UPDATE study_profile
    SET institution_name = @institution_name,
        course_regulation = @course_regulation,
        exam_pattern = @exam_pattern,
        start_date = @start_date,
        exam_date = @exam_date,
        weekday_hours = @weekday_hours,
        weekend_hours = @weekend_hours,
        preferred_block_mins = @preferred_block_mins,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = 1
  `).run(merged);

  return getProfile();
}

module.exports = {
  db,
  getTodayISO,
  addDaysISO,
  getAllItems,
  getItemById,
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
};
