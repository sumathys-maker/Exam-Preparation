import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ExamPulseDB } from './src/db.mjs';
import { parseUploadedDocument } from './src/pdfParser.mjs';
import { UNIVERSITY_PRESETS, tryGeminiEnrichment } from './src/universities.mjs';
import { getTodayISO } from './shared/demoData.js';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const PUBLIC_DIR = join(__dirname, 'public');
const SHARED_DIR = join(__dirname, 'shared');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

async function readJsonBody(req, maxBytes = 8 * 1024 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      throw new Error('Request payload too large');
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

async function serveStaticFile(res, filePath) {
  try {
    const content = await readFile(filePath);
    const ext = extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(content);
  } catch {
    sendJson(res, 404, { error: 'Not found' });
  }
}

export function createAppServer({ dbPath = join(__dirname, 'data', 'exampulse.db') } = {}) {
  const db = new ExamPulseDB(dbPath);

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      const path = url.pathname;
      const method = req.method || 'GET';

      // --- API Routes ---
      if (path === '/api/health' && method === 'GET') {
        return sendJson(res, 200, { ok: true, database: 'sqlite', presets: UNIVERSITY_PRESETS.length });
      }

      if (path === '/api/universities' && method === 'GET') {
        return sendJson(res, 200, { presets: UNIVERSITY_PRESETS });
      }

      if (path === '/api/state' && method === 'GET') {
        return sendJson(res, 200, db.getFullState());
      }

      if (path === '/api/profile' && method === 'PUT') {
        const body = await readJsonBody(req);
        db.saveProfile(body);
        db.rebuildAnalysisAndSchedule({ preserveProgress: true });
        return sendJson(res, 200, db.getFullState());
      }

      if (path === '/api/analyze' && method === 'POST') {
        const body = await readJsonBody(req);
        if (Array.isArray(body.subjects)) {
          db.replaceSubjects(body.subjects);
        }
        if (body.profile) {
          db.saveProfile(body.profile);
        }

        // Optional AI enrichment if user supplied an API key
        let extraQuestions = null;
        if (body.geminiApiKey) {
          const current = db.getFullState();
          extraQuestions = [];
          for (const subj of current.subjects) {
            const subjTopics = current.topics.filter((t) => t.subjectId === subj.id);
            const enriched = await tryGeminiEnrichment({
              subject: subj,
              topics: subjTopics,
              profile: current.profile,
              apiKey: body.geminiApiKey,
            });
            if (enriched) extraQuestions.push(...enriched);
          }
        }

        db.rebuildAnalysisAndSchedule({ preserveProgress: true, extraQuestions });
        return sendJson(res, 200, db.getFullState());
      }

      if (path === '/api/schedule/rebalance' && method === 'POST') {
        db.rebuildAnalysisAndSchedule({ startFromISO: getTodayISO(), preserveProgress: true });
        return sendJson(res, 200, db.getFullState());
      }

      if (path === '/api/upload/parse' && method === 'POST') {
        const body = await readJsonBody(req, 12 * 1024 * 1024);
        const filename = String(body.filename || 'document.txt');
        const base64 = String(body.base64Content || '');
        if (!base64) {
          return sendJson(res, 400, { error: 'Missing file content' });
        }
        const buffer = Buffer.from(base64, 'base64');
        const parsed = parseUploadedDocument(filename, buffer);
        return sendJson(res, 200, parsed);
      }

      const blockToggleMatch = path.match(/^\/api\/blocks\/([^/]+)\/toggle$/);
      if (blockToggleMatch && method === 'POST') {
        const blockId = decodeURIComponent(blockToggleMatch[1]);
        const completed = db.toggleBlock(blockId);
        if (completed === null) return sendJson(res, 404, { error: 'Block not found' });
        return sendJson(res, 200, { blockId, completed, state: db.getFullState() });
      }

      const qToggleMatch = path.match(/^\/api\/questions\/([^/]+)\/toggle$/);
      if (qToggleMatch && method === 'POST') {
        const qId = decodeURIComponent(qToggleMatch[1]);
        const mastered = db.toggleQuestion(qId);
        if (mastered === null) return sendJson(res, 404, { error: 'Question not found' });
        return sendJson(res, 200, { questionId: qId, mastered, state: db.getFullState() });
      }

      if (path === '/api/logs' && method === 'POST') {
        const body = await readJsonBody(req);
        db.addStudyLog({
          subjectName: body.subjectName,
          topicTitle: body.topicTitle,
          minutesStudied: body.minutesStudied,
        });
        return sendJson(res, 201, db.getFullState());
      }

      if (path === '/api/reset' && method === 'POST') {
        const body = await readJsonBody(req);
        if (body.mode === 'blank') {
          db.resetBlank();
        } else {
          db.seedDemoData();
        }
        return sendJson(res, 200, db.getFullState());
      }

      if (path === '/api/export/csv' && method === 'GET') {
        const current = db.getFullState();
        const rows = [['Day', 'Date', 'Phase', 'Subject', 'Unit', 'Topic', 'AllottedMinutes', 'Completed']];
        for (const day of current.schedule) {
          for (const b of day.blocks) {
            rows.push([
              day.dayNumber,
              day.dateISO,
              day.phaseName,
              b.subjectName,
              b.unit,
              b.topicTitle,
              b.allottedMinutes,
              b.completed ? 'Yes' : 'No',
            ]);
          }
        }
        const csv = rows
          .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
          .join('\n');
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="exampulse-90day-plan-${getTodayISO()}.csv"`,
        });
        return res.end(csv);
      }

      // --- Static Assets ---
      if (path.startsWith('/shared/')) {
        const safePath = resolve(SHARED_DIR, path.slice('/shared/'.length));
        if (!safePath.startsWith(SHARED_DIR)) return sendJson(res, 403, { error: 'Forbidden' });
        return await serveStaticFile(res, safePath);
      }

      const relPath = path === '/' ? 'index.html' : path.replace(/^\/+/, '');
      const safePublic = resolve(PUBLIC_DIR, relPath);
      if (!safePublic.startsWith(PUBLIC_DIR)) return sendJson(res, 403, { error: 'Forbidden' });
      return await serveStaticFile(res, safePublic);
    } catch (err) {
      return sendJson(res, 500, { error: err?.message || 'Internal server error' });
    }
  });

  return { server, db };
}

// Start server when run directly
const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.PORT) || 3000;
  const { server } = createAppServer();
  server.listen(port, '127.0.0.1', () => {
    console.log(`ExamPulse Web Application running at http://127.0.0.1:${port}`);
  });
}
