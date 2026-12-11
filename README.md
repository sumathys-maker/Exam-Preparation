# ExamPulse — Full-Stack 3-Month Exam Prep Web Application

A full-stack Node.js + SQLite web application built from the ExamPulse PRD and prototype:

- **SQLite Persistence (`src/db.mjs`):** Stores your university profile, multi-subject syllabi, uploaded past papers, analyzed priority questions, 90-day daily schedule, completion progress, and focus timer study logs in `data/exampulse.db`.
- **PDF & Document Parser (`src/pdfParser.mjs`):** Extracts syllabus and past-paper text from `.pdf` (including compressed `FlateDecode` streams), `.txt`, `.md`, `.csv`, and `.json`.
- **University Pattern Presets & Optional Gemini Enrichment (`src/universities.mjs`):** Includes presets for Anna University, VTU, Mumbai University, JNTU, Delhi University, and Custom/Autonomous colleges, plus optional Gemini API enhancement when an API key is supplied.
- **90-Day Multi-Subject Scheduler & Sparse-Paper Analyzer (`shared/`):** Schedules all active subjects daily across Core Coverage, High-Yield Mastery, and Rapid Revision & Mocks, while transparently labeling `Observed Repeat`, `Observed`, and `Predicted Likely` questions.
- **Interactive Charts & Calendar Heatmap (`public/`):** Subject Donut Chart, Topic Time & Priority Bar Chart, 3-Phase Roadmap, clickable 90-day heatmap, Today's Study Guide, live Focus Timer + Study Logs, CSV export, and print view.

## Start the Web Application

```powershell
cd C:\Users\Admin\.gemini\antigravity\scratch\exam-prep-planner
node server.mjs
```

Then open `http://127.0.0.1:3000` in your browser.

## Run Tests

```powershell
node tests/run-tests.mjs
```
