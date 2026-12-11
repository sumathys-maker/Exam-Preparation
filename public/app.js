import { getTodayISO, addDaysISO, SUBJECT_COLORS } from '/shared/demoData.js';
import { diffDaysInclusive } from '/shared/scheduler.js';
import {
  renderSubjectDonutChart,
  renderTopicBarChart,
  renderPhaseRoadmap,
  renderNinetyDayHeatmap,
} from '/charts.js';

let state = null;
let universityPresets = [];
let selectedDayIndex = 0;
let selectedChartSubjectId = null;
let geminiApiKeyMemory = '';

// Focus Timer state
let timerInterval = null;
let timerRemainingSec = 45 * 60;
let timerDefaultSec = 45 * 60;
let timerRunning = false;
let timerSubjectName = 'General Study';
let timerTopicTitle = 'Focus Session';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(msg) {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

function switchTab(tabName) {
  document.querySelectorAll('.tab-btn').forEach((b) => {
    b.classList.toggle('is-active', b.getAttribute('data-tab') === tabName);
  });
  document.querySelectorAll('.tab-panel').forEach((p) => {
    p.classList.toggle('is-active', p.id === `tab-${tabName}`);
  });
}

function computeReadinessPercent() {
  const totalBlocks = state.schedule.reduce((s, d) => s + d.blocks.length, 0);
  const totalQs = state.questions.length;
  if (!totalBlocks && !totalQs) return 0;

  const blockScore = totalBlocks ? (state.completedBlockIds.length / totalBlocks) * 60 : 0;
  const qScore = totalQs ? (state.masteredQuestionIds.length / totalQs) * 40 : 0;
  return Math.min(100, Math.round(blockScore + qScore));
}

function renderHeader() {
  const instEl = document.getElementById('header-institution');
  const countdownEl = document.getElementById('stat-countdown');
  const dailyHoursEl = document.getElementById('stat-daily-hours');
  const loggedMinsEl = document.getElementById('stat-logged-mins');
  const readinessEl = document.getElementById('stat-readiness');

  const inst = state.profile.institutionName || 'Custom University';
  const course = state.profile.courseRegulation || 'Multi-Subject Exam Prep';
  instEl.textContent = `${inst} • ${course}`;

  const daysLeft = diffDaysInclusive(getTodayISO(), state.profile.examDate);
  countdownEl.textContent = `${daysLeft} Days Left`;
  dailyHoursEl.textContent = `${state.profile.weekdayHours}h / ${state.profile.weekendHours}h`;

  const totalLogged = (state.studyLogs || []).reduce((s, l) => s + (l.minutesStudied || 0), 0);
  loggedMinsEl.textContent = totalLogged >= 60 ? `${(totalLogged / 60).toFixed(1)}h` : `${totalLogged}m`;
  readinessEl.textContent = `${computeReadinessPercent()}%`;
}

function renderStudyLogs() {
  const logsEl = document.getElementById('study-logs-list');
  const logs = state.studyLogs || [];
  if (!logs.length) {
    logsEl.innerHTML = '<span class="muted">No focus sessions logged yet. Start the timer on any block and click "Log Session".</span>';
    return;
  }
  logsEl.innerHTML = logs
    .slice(0, 10)
    .map((l) => {
      const time = new Date(l.loggedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      return `
        <div class="log-chip">
          <strong>${escapeHtml(l.subjectName)}</strong> &bull; ${escapeHtml(l.topicTitle)}
          <span class="muted">(${l.minutesStudied}m at ${time})</span>
        </div>
      `;
    })
    .join('');
}

function renderDailyView() {
  const titleEl = document.getElementById('daily-title');
  const subEl = document.getElementById('daily-subtitle');
  const bannerEl = document.getElementById('daily-summary-banner');
  const gridEl = document.getElementById('daily-blocks-grid');

  if (!state.schedule.length) {
    titleEl.textContent = 'No Schedule Yet';
    subEl.textContent = 'Add subjects and syllabus topics in Setup';
    bannerEl.innerHTML = '<span>Go to <strong>Syllabus &amp; Question Papers</strong> to upload your syllabi and generate your 90-day plan.</span>';
    gridEl.innerHTML = '';
    renderStudyLogs();
    return;
  }

  if (selectedDayIndex >= state.schedule.length) {
    selectedDayIndex = Math.max(0, state.schedule.length - 1);
  }

  const day = state.schedule[selectedDayIndex] || state.schedule[0];
  const completedToday = day.blocks.filter((b) => state.completedBlockIds.includes(b.id)).length;
  const pctToday = day.blocks.length ? Math.round((completedToday / day.blocks.length) * 100) : 0;

  titleEl.textContent = `Day ${day.dayNumber} of ${state.schedule.length} (${day.dateISO})`;
  subEl.textContent = `${day.phaseName} • ${day.isWeekend ? 'Weekend Capacity' : 'Regular Weekday'}`;

  bannerEl.innerHTML = `
    <div class="daily-banner-top">
      <div>
        <strong>All ${day.blocks.length} subjects scheduled today</strong> &bull;
        Total Planned: <strong>${(day.totalMinutes / 60).toFixed(1)}h (${day.totalMinutes} mins)</strong>
        ${day.bufferMinutes ? ` &bull; Buffer/Catch-up Reserve: <strong>${day.bufferMinutes} mins</strong>` : ''}
      </div>
      <div>
        Completed: <strong>${completedToday} / ${day.blocks.length}</strong> blocks (${pctToday}%)
      </div>
    </div>
    <div class="daily-progress-track" aria-label="Daily progress">
      <div class="daily-progress-fill" style="width:${pctToday}%"></div>
    </div>
  `;

  gridEl.innerHTML = day.blocks
    .map((block) => {
      const isDone = state.completedBlockIds.includes(block.id);
      const qHtml = block.questions.length
        ? block.questions
            .map((q) => {
              const qMastered = state.masteredQuestionIds.includes(q.id);
              const badgeCls =
                q.sourceType === 'observed_repeat'
                  ? 'badge-repeat'
                  : q.sourceType === 'observed_single'
                  ? 'badge-observed'
                  : 'badge-predicted';
              const tierCls =
                q.sourceType === 'observed_repeat'
                  ? 'tier-repeat'
                  : q.sourceType === 'observed_single'
                  ? 'tier-observed'
                  : '';
              return `
                <div class="question-item ${tierCls}">
                  <div class="question-item-top">
                    <span class="q-badge ${badgeCls}">${escapeHtml(q.sourceLabel)}</span>
                    <span class="muted">${q.marks}M &bull; ${escapeHtml(q.importanceTier)}</span>
                  </div>
                  <div>${escapeHtml(q.questionText)}</div>
                  <label class="complete-toggle" style="margin-top:6px; font-weight:500; font-size:12px;">
                    <input type="checkbox" class="q-master-cb" data-q-id="${escapeHtml(q.id)}" ${qMastered ? 'checked' : ''} />
                    <span>Mark question practiced</span>
                  </label>
                </div>
              `;
            })
            .join('')
        : '<div class="muted">No specific questions mapped; focus on core concepts &amp; examples.</div>';

      return `
        <article class="study-block-card ${isDone ? 'is-completed' : ''}" style="border-top-color:${block.subjectColor}">
          <div class="block-top">
            <div>
              <div class="block-subj-row">
                <span class="subj-pill" style="background:${block.subjectColor}20; color:${block.subjectColor}">${escapeHtml(block.subjectCode || block.subjectName)}</span>
                <span class="block-unit">${escapeHtml(block.subjectName)} &bull; ${escapeHtml(block.unit)}</span>
              </div>
              <h3 class="block-topic-title">${escapeHtml(block.topicTitle)}</h3>
            </div>
            <span class="time-badge">${block.allottedMinutes} mins</span>
          </div>

          <div class="steps-box">
            <h4>How to Prepare Today</h4>
            <ol class="steps-list">
              ${block.guidedSteps.map((s, sIdx) => `<li><span class="step-num">${sIdx + 1}</span><span>${escapeHtml(s)}</span></li>`).join('')}
            </ol>
          </div>

          <div class="questions-box">
            <h4>Priority &amp; Repeated Exam Questions</h4>
            <div class="questions-list">${qHtml}</div>
          </div>

          <div class="block-footer">
            <label class="complete-toggle">
              <input type="checkbox" class="block-done-cb" data-block-id="${escapeHtml(block.id)}" ${isDone ? 'checked' : ''} />
              <span>${isDone ? 'Completed' : 'Mark Block Done'}</span>
            </label>
            <button type="button" class="btn btn-secondary btn-sm btn-load-timer"
              data-mins="${block.allottedMinutes}"
              data-subj="${escapeHtml(block.subjectName)}"
              data-topic="${escapeHtml(block.topicTitle)}">
              Load ${block.allottedMinutes}m Timer
            </button>
          </div>
        </article>
      `;
    })
    .join('');

  gridEl.querySelectorAll('.block-done-cb').forEach((cb) => {
    cb.addEventListener('change', async () => {
      const id = cb.getAttribute('data-block-id');
      try {
        const res = await api(`/api/blocks/${encodeURIComponent(id)}/toggle`, { method: 'POST' });
        state = res.state;
        renderHeader();
        renderDailyView();
        renderChartsView();
      } catch (err) {
        showToast(err.message);
      }
    });
  });

  gridEl.querySelectorAll('.q-master-cb').forEach((cb) => {
    cb.addEventListener('change', async () => {
      const qid = cb.getAttribute('data-q-id');
      try {
        const res = await api(`/api/questions/${encodeURIComponent(qid)}/toggle`, { method: 'POST' });
        state = res.state;
        renderHeader();
      } catch (err) {
        showToast(err.message);
      }
    });
  });

  gridEl.querySelectorAll('.btn-load-timer').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mins = Number(btn.getAttribute('data-mins')) || 45;
      timerSubjectName = btn.getAttribute('data-subj') || 'General Study';
      timerTopicTitle = btn.getAttribute('data-topic') || 'Focus Session';
      setTimer(mins * 60, `${timerSubjectName}: ${timerTopicTitle}`, true);
    });
  });

  renderStudyLogs();
}

function renderChartsView() {
  const phaseContainer = document.getElementById('phase-roadmap-chart');
  const donutContainer = document.getElementById('subject-donut-chart');
  const topicContainer = document.getElementById('topic-bar-chart');
  const heatmapContainer = document.getElementById('ninety-day-heatmap');
  const filterSelect = document.getElementById('chart-subject-filter');
  const tableBody = document.querySelector('#subject-summary-table tbody');

  const summary = state.summary || { totalHours: 0, subjectAllocations: [], topicAllocations: [], phaseSummary: [] };

  const prevVal = selectedChartSubjectId || '';
  filterSelect.innerHTML =
    '<option value="">Top Priority Across All Subjects</option>' +
    state.subjects.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`).join('');
  filterSelect.value = prevVal;

  renderPhaseRoadmap(phaseContainer, summary.phaseSummary);
  renderSubjectDonutChart(
    donutContainer,
    summary.subjectAllocations,
    summary.totalHours,
    selectedChartSubjectId,
    (subjId) => {
      selectedChartSubjectId = subjId;
      renderChartsView();
    }
  );
  renderTopicBarChart(topicContainer, summary.topicAllocations, state.subjects, selectedChartSubjectId);
  renderNinetyDayHeatmap(heatmapContainer, state.schedule, state.completedBlockIds, selectedDayIndex, (idx) => {
    selectedDayIndex = idx;
    renderDailyView();
    switchTab('daily');
    showToast(`Jumped to Day ${idx + 1}`);
  });

  tableBody.innerHTML = summary.subjectAllocations
    .map(
      (s) => `
      <tr>
        <td>
          <span class="legend-dot" style="display:inline-block; vertical-align:middle; margin-right:6px; background:${s.color}"></span>
          <strong>${escapeHtml(s.name)}</strong> <span class="muted">(${escapeHtml(s.code || 'No Code')})</span>
        </td>
        <td>${escapeHtml(s.difficulty)} / ${escapeHtml(s.preparedness)}</td>
        <td>${s.topicCount}</td>
        <td><strong>${s.dailyAvgMinutes} mins/day</strong></td>
        <td>${s.totalHours} hrs</td>
        <td>${s.sharePercent}%</td>
        <td><span class="q-badge badge-repeat">${s.observedRepeats}</span></td>
        <td><span class="q-badge badge-predicted">${s.predictedCount}</span></td>
      </tr>
    `
    )
    .join('');
}

function renderSetupView() {
  const presetSel = document.getElementById('inp-uni-preset');
  presetSel.innerHTML =
    '<option value="">Custom / Keep Current</option>' +
    universityPresets.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.institutionName)}</option>`).join('');

  document.getElementById('inp-institution').value = state.profile.institutionName || '';
  document.getElementById('inp-course').value = state.profile.courseRegulation || '';
  document.getElementById('inp-pattern').value = state.profile.examPattern || '';
  document.getElementById('inp-exam-date').value = state.profile.examDate || addDaysISO(getTodayISO(), 90);
  document.getElementById('inp-weekday-hours').value = state.profile.weekdayHours;
  document.getElementById('inp-weekend-hours').value = state.profile.weekendHours;
  document.getElementById('inp-catchup-sunday').checked = Boolean(state.profile.catchupSundayEvening);
  document.getElementById('inp-gemini-key').value = geminiApiKeyMemory;

  const listEl = document.getElementById('subjects-editor-list');
  listEl.innerHTML = state.subjects
    .map(
      (subj, index) => `
      <div class="subject-editor-card" style="border-left-color:${subj.color}" data-index="${index}">
        <div class="subject-editor-top">
          <label class="field">
            <span>Subject Name</span>
            <input type="text" class="ed-name" value="${escapeHtml(subj.name)}" placeholder="e.g. Operating Systems" />
          </label>
          <label class="field">
            <span>Subject Code</span>
            <input type="text" class="ed-code" value="${escapeHtml(subj.code || '')}" placeholder="e.g. CS3451" />
          </label>
          <label class="field">
            <span>Difficulty</span>
            <select class="ed-diff">
              <option ${subj.difficulty === 'Easy' ? 'selected' : ''}>Easy</option>
              <option ${subj.difficulty === 'Medium' ? 'selected' : ''}>Medium</option>
              <option ${subj.difficulty === 'Hard' ? 'selected' : ''}>Hard</option>
            </select>
          </label>
          <label class="field">
            <span>Current Preparedness</span>
            <select class="ed-prep">
              <option ${subj.preparedness === 'Not Started' ? 'selected' : ''}>Not Started</option>
              <option ${subj.preparedness === 'Partial' ? 'selected' : ''}>Partial</option>
              <option ${subj.preparedness === 'Revision Needed' ? 'selected' : ''}>Revision Needed</option>
            </select>
          </label>
          <div>
            <button type="button" class="btn btn-danger btn-sm btn-remove-subj" data-index="${index}">Remove Subject</button>
          </div>
        </div>

        <div class="subject-textareas">
          <div>
            <div class="upload-row">
              <span class="field"><span>Syllabus (Units &amp; Topics)</span></span>
              <label class="file-btn">
                Upload File (.pdf/.txt/.csv)
                <input type="file" class="file-upload" data-target="syllabus" data-index="${index}" accept=".txt,.md,.csv,.json,.pdf" />
              </label>
            </div>
            <textarea rows="5" class="ed-syllabus" placeholder="Unit 1: Topic A, Topic B&#10;Unit 2: Topic C, Topic D">${escapeHtml(subj.rawSyllabus || '')}</textarea>
          </div>

          <div>
            <div class="upload-row">
              <span class="field"><span>Past Paper 1 (Optional)</span></span>
              <label class="file-btn">
                Upload Paper 1 (.pdf/.txt)
                <input type="file" class="file-upload" data-target="paper1" data-index="${index}" accept=".txt,.md,.pdf" />
              </label>
            </div>
            <textarea rows="5" class="ed-paper1" placeholder="1. Question text... (13M)&#10;2. Short question... (2M)">${escapeHtml(subj.paper1Text || '')}</textarea>
          </div>

          <div>
            <div class="upload-row">
              <span class="field"><span>Past Paper 2 (Optional)</span></span>
              <label class="file-btn">
                Upload Paper 2 (.pdf/.txt)
                <input type="file" class="file-upload" data-target="paper2" data-index="${index}" accept=".txt,.md,.pdf" />
              </label>
            </div>
            <textarea rows="5" class="ed-paper2" placeholder="Optional 2nd paper to detect cross-paper repeated questions">${escapeHtml(subj.paper2Text || '')}</textarea>
          </div>
        </div>
      </div>
    `
    )
    .join('');

  listEl.querySelectorAll('.subject-editor-card').forEach((card) => {
    const idx = Number(card.getAttribute('data-index'));
    const syncField = () => {
      const s = state.subjects[idx];
      if (!s) return;
      s.name = card.querySelector('.ed-name').value.trim() || 'Untitled Subject';
      s.code = card.querySelector('.ed-code').value.trim();
      s.difficulty = card.querySelector('.ed-diff').value;
      s.preparedness = card.querySelector('.ed-prep').value;
      s.rawSyllabus = card.querySelector('.ed-syllabus').value;
      s.paper1Text = card.querySelector('.ed-paper1').value;
      s.paper2Text = card.querySelector('.ed-paper2').value;
    };
    card.querySelectorAll('input:not([type="file"]), select, textarea').forEach((el) => {
      el.addEventListener('input', syncField);
      el.addEventListener('change', syncField);
    });
  });

  listEl.querySelectorAll('.btn-remove-subj').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.getAttribute('data-index'));
      state.subjects.splice(idx, 1);
      renderSetupView();
    });
  });

  listEl.querySelectorAll('.file-upload').forEach((input) => {
    input.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const idx = Number(input.getAttribute('data-index'));
      const target = input.getAttribute('data-target');

      try {
        const buffer = await file.arrayBuffer();
        const base64Content = arrayBufferToBase64(buffer);
        const parsed = await api('/api/upload/parse', {
          method: 'POST',
          body: JSON.stringify({ filename: file.name, base64Content }),
        });
        if (parsed.warning) {
          showToast(parsed.warning);
          return;
        }
        if (target === 'syllabus') state.subjects[idx].rawSyllabus = parsed.text;
        if (target === 'paper1') state.subjects[idx].paper1Text = parsed.text;
        if (target === 'paper2') state.subjects[idx].paper2Text = parsed.text;
        renderSetupView();
        showToast(`Parsed ${file.name} into ${state.subjects[idx].name}`);
      } catch (err) {
        showToast(err.message);
      }
    });
  });

  renderQuestionBankTable();
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function renderQuestionBankTable() {
  const subjFilter = document.getElementById('qb-subject-filter');
  const srcFilter = document.getElementById('qb-source-filter');
  const tbody = document.querySelector('#question-bank-table tbody');

  const prevSubj = subjFilter.value;
  subjFilter.innerHTML =
    '<option value="">All Subjects</option>' +
    state.subjects.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`).join('');
  subjFilter.value = prevSubj;

  const subjectMap = new Map(state.subjects.map((s) => [s.id, s]));
  const filtered = state.questions.filter((q) => {
    if (subjFilter.value && q.subjectId !== subjFilter.value) return false;
    if (srcFilter.value && q.sourceType !== srcFilter.value) return false;
    return true;
  });

  if (!filtered.length) {
    tbody.innerHTML = '<tr><td colspan="5" class="muted">No questions match this filter.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered
    .map((q) => {
      const subj = subjectMap.get(q.subjectId);
      const badgeCls =
        q.sourceType === 'observed_repeat'
          ? 'badge-repeat'
          : q.sourceType === 'observed_single'
          ? 'badge-observed'
          : 'badge-predicted';
      return `
        <tr>
          <td>
            <strong>${escapeHtml(subj?.name || '')}</strong><br />
            <span class="muted">${escapeHtml(q.unit)} &bull; ${escapeHtml(q.topicTitle)}</span>
          </td>
          <td>${escapeHtml(q.questionText)}</td>
          <td>${q.marks}M</td>
          <td>
            <span class="q-badge ${badgeCls}">${escapeHtml(q.sourceLabel)}</span><br />
            <small class="muted">${escapeHtml(q.confidence)}</small>
          </td>
          <td><strong>${escapeHtml(q.importanceTier)}</strong></td>
        </tr>
      `;
    })
    .join('');
}

/* Timer Logic */
function formatTimer(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function setTimer(seconds, label, autoStart = false) {
  clearInterval(timerInterval);
  timerRunning = false;
  timerDefaultSec = seconds;
  timerRemainingSec = seconds;
  document.getElementById('timer-widget').classList.remove('is-running');
  document.getElementById('timer-label').textContent = label || 'Focus Timer';
  document.getElementById('timer-display').textContent = formatTimer(timerRemainingSec);
  document.getElementById('btn-timer-toggle').textContent = 'Start';
  if (autoStart) toggleTimer();
}

function toggleTimer() {
  const btn = document.getElementById('btn-timer-toggle');
  const widget = document.getElementById('timer-widget');
  if (timerRunning) {
    clearInterval(timerInterval);
    timerRunning = false;
    widget.classList.remove('is-running');
    btn.textContent = 'Resume';
    return;
  }
  timerRunning = true;
  widget.classList.add('is-running');
  btn.textContent = 'Pause';
  timerInterval = setInterval(async () => {
    timerRemainingSec = Math.max(0, timerRemainingSec - 1);
    document.getElementById('timer-display').textContent = formatTimer(timerRemainingSec);
    if (timerRemainingSec === 0) {
      clearInterval(timerInterval);
      timerRunning = false;
      widget.classList.remove('is-running');
      btn.textContent = 'Start';
      const mins = Math.max(1, Math.round(timerDefaultSec / 60));
      try {
        state = await api('/api/logs', {
          method: 'POST',
          body: JSON.stringify({ subjectName: timerSubjectName, topicTitle: timerTopicTitle, minutesStudied: mins }),
        });
        renderHeader();
        renderStudyLogs();
      } catch {
        // Non-blocking
      }
      showToast(`Logged ${mins}m study session! Take a 5-minute break.`);
    }
  }, 1000);
}

function renderAll() {
  renderHeader();
  renderDailyView();
  renderChartsView();
  renderSetupView();
}

function readProfileFromForm() {
  geminiApiKeyMemory = document.getElementById('inp-gemini-key').value.trim();
  return {
    ...state.profile,
    institutionName: document.getElementById('inp-institution').value.trim(),
    courseRegulation: document.getElementById('inp-course').value.trim(),
    examPattern: document.getElementById('inp-pattern').value.trim(),
    examDate: document.getElementById('inp-exam-date').value,
    weekdayHours: Number(document.getElementById('inp-weekday-hours').value) || 4,
    weekendHours: Number(document.getElementById('inp-weekend-hours').value) || 6,
    catchupSundayEvening: document.getElementById('inp-catchup-sunday').checked,
  };
}

function wireEvents() {
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
  });

  document.getElementById('btn-prev-day').addEventListener('click', () => {
    selectedDayIndex = Math.max(0, selectedDayIndex - 1);
    renderDailyView();
  });
  document.getElementById('btn-next-day').addEventListener('click', () => {
    selectedDayIndex = Math.min(Math.max(0, state.schedule.length - 1), selectedDayIndex + 1);
    renderDailyView();
  });

  document.getElementById('btn-timer-toggle').addEventListener('click', toggleTimer);
  document.getElementById('btn-timer-reset').addEventListener('click', () => {
    setTimer(timerDefaultSec, document.getElementById('timer-label').textContent, false);
  });
  document.getElementById('btn-timer-log').addEventListener('click', async () => {
    const elapsedSec = Math.max(60, timerDefaultSec - timerRemainingSec);
    const mins = Math.max(1, Math.round(elapsedSec / 60));
    try {
      state = await api('/api/logs', {
        method: 'POST',
        body: JSON.stringify({ subjectName: timerSubjectName, topicTitle: timerTopicTitle, minutesStudied: mins }),
      });
      renderHeader();
      renderStudyLogs();
      showToast(`Saved ${mins}m focus session to SQLite.`);
    } catch (err) {
      showToast(err.message);
    }
  });

  document.getElementById('btn-rebalance').addEventListener('click', async () => {
    try {
      state = await api('/api/schedule/rebalance', { method: 'POST' });
      selectedDayIndex = 0;
      renderAll();
      showToast('Schedule rebalanced from today to your exam date.');
    } catch (err) {
      showToast(err.message);
    }
  });

  document.getElementById('chart-subject-filter').addEventListener('change', (e) => {
    selectedChartSubjectId = e.target.value || null;
    renderChartsView();
  });

  document.getElementById('inp-uni-preset').addEventListener('change', (e) => {
    const preset = universityPresets.find((p) => p.id === e.target.value);
    if (!preset) return;
    document.getElementById('inp-institution').value = preset.institutionName;
    document.getElementById('inp-course').value = preset.courseRegulation;
    document.getElementById('inp-pattern').value = preset.examPattern;
    showToast(`Applied ${preset.institutionName} exam pattern preset.`);
  });

  document.getElementById('profile-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      state = await api('/api/profile', {
        method: 'PUT',
        body: JSON.stringify(readProfileFromForm()),
      });
      renderAll();
      showToast('Profile saved to SQLite & 90-day schedule updated!');
    } catch (err) {
      showToast(err.message);
    }
  });

  document.getElementById('btn-add-subject').addEventListener('click', () => {
    const idx = state.subjects.length;
    state.subjects.push({
      id: `subj-${Date.now()}`,
      name: `Subject ${idx + 1}`,
      code: '',
      difficulty: 'Medium',
      preparedness: 'Not Started',
      examWeightage: 100,
      color: SUBJECT_COLORS[idx % SUBJECT_COLORS.length],
      rawSyllabus: 'Unit 1: Core Concepts, Key Definitions\nUnit 2: Applications & Problem Solving',
      paper1Text: '',
      paper2Text: '',
    });
    renderSetupView();
  });

  document.getElementById('btn-analyze-rebuild').addEventListener('click', async () => {
    const statusEl = document.getElementById('analysis-status');
    statusEl.textContent = 'Analyzing syllabi & saving 90-day schedule to SQLite...';
    try {
      const profile = readProfileFromForm();
      state = await api('/api/analyze', {
        method: 'POST',
        body: JSON.stringify({
          profile,
          subjects: state.subjects,
          geminiApiKey: geminiApiKeyMemory || undefined,
        }),
      });
      selectedDayIndex = 0;
      renderAll();
      statusEl.textContent = `Saved ${state.topics.length} topics and ${state.questions.length} priority questions across ${state.schedule.length} days.`;
      showToast('Syllabi analyzed & 90-day plan saved!');
    } catch (err) {
      statusEl.textContent = err.message;
      showToast(err.message);
    }
  });

  document.getElementById('qb-subject-filter').addEventListener('change', renderQuestionBankTable);
  document.getElementById('qb-source-filter').addEventListener('change', renderQuestionBankTable);

  document.getElementById('btn-load-demo').addEventListener('click', async () => {
    try {
      state = await api('/api/reset', { method: 'POST', body: JSON.stringify({ mode: 'demo' }) });
      selectedDayIndex = 0;
      selectedChartSubjectId = null;
      renderAll();
      showToast('Loaded sample university syllabus & 2-paper demo.');
    } catch (err) {
      showToast(err.message);
    }
  });

  document.getElementById('btn-clear-all').addEventListener('click', async () => {
    try {
      state = await api('/api/reset', { method: 'POST', body: JSON.stringify({ mode: 'blank' }) });
      selectedDayIndex = 0;
      selectedChartSubjectId = null;
      renderAll();
      showToast('Started blank slate in SQLite. Upload or paste your syllabus to begin!');
    } catch (err) {
      showToast(err.message);
    }
  });

  document.getElementById('btn-print').addEventListener('click', () => window.print());

  document.getElementById('btn-theme-toggle').addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme') || 'light';
    const next = current === 'dark' ? 'light' : 'dark';
    applyTheme(next);
  });
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('exampulse_theme', theme);
  const moon = document.getElementById('theme-icon-moon');
  const sun = document.getElementById('theme-icon-sun');
  if (moon && sun) {
    moon.classList.toggle('hidden', theme === 'dark');
    sun.classList.toggle('hidden', theme !== 'dark');
  }
}

async function init() {
  applyTheme(localStorage.getItem('exampulse_theme') || 'light');
  const [loadedState, uniRes] = await Promise.all([api('/api/state'), api('/api/universities')]);
  state = loadedState;
  universityPresets = uniRes.presets || [];
  wireEvents();
  renderAll();
}

init().catch((err) => {
  showToast(`Failed to connect to ExamPulse server: ${err.message}`);
});
