/**
 * Pure SVG Interactive Charts for Subject & Topic Time Allotment and 90-Day Roadmap.
 */

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function polarToCartesian(cx, cy, r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx, cy, rOuter, rInner, startAngle, endAngle) {
  // Handle full circle case safely
  const sweep = Math.min(359.9, endAngle - startAngle);
  const end = startAngle + sweep;
  const startOut = polarToCartesian(cx, cy, rOuter, end);
  const endOut = polarToCartesian(cx, cy, rOuter, startAngle);
  const startIn = polarToCartesian(cx, cy, rInner, end);
  const endIn = polarToCartesian(cx, cy, rInner, startAngle);
  const largeArc = sweep <= 180 ? '0' : '1';

  return [
    'M', startOut.x, startOut.y,
    'A', rOuter, rOuter, 0, largeArc, 0, endOut.x, endOut.y,
    'L', endIn.x, endIn.y,
    'A', rInner, rInner, 0, largeArc, 1, startIn.x, startIn.y,
    'Z',
  ].join(' ');
}

export function renderSubjectDonutChart(container, subjectAllocations, totalHours, selectedSubjectId, onSelectSubject) {
  if (!container) return;
  if (!subjectAllocations.length) {
    container.innerHTML = '<div class="empty-chart">Add subjects and syllabus topics to view time allotment.</div>';
    return;
  }

  const size = 240;
  const cx = size / 2;
  const cy = size / 2;
  const rOuter = 104;
  const rInner = 64;

  let currentAngle = 0;
  const paths = subjectAllocations.map((s) => {
    const sliceAngle = (s.sharePercent / 100) * 360;
    const d = describeArc(cx, cy, rOuter, rInner, currentAngle, currentAngle + sliceAngle);
    currentAngle += sliceAngle;
    const isSelected = selectedSubjectId === s.subjectId;
    const opacity = selectedSubjectId && !isSelected ? 0.35 : 1;
    return `
      <path
        d="${d}"
        fill="${s.color}"
        opacity="${opacity}"
        stroke="#ffffff"
        stroke-width="2"
        class="donut-slice"
        data-subject-id="${escapeHtml(s.subjectId)}"
      >
        <title>${escapeHtml(s.name)}: ${s.dailyAvgMinutes}m/day (${s.totalHours}h total, ${s.sharePercent}%)</title>
      </path>
    `;
  });

  const activeSubj = subjectAllocations.find((s) => s.subjectId === selectedSubjectId);
  const centerTop = activeSubj ? `${activeSubj.dailyAvgMinutes}m/day` : `${totalHours}h`;
  const centerSub = activeSubj ? `${activeSubj.sharePercent}% share` : '90-Day Total';

  const legendItems = subjectAllocations
    .map((s) => {
      const active = selectedSubjectId === s.subjectId ? 'is-active' : '';
      return `
        <button type="button" class="legend-item ${active}" data-subject-id="${escapeHtml(s.subjectId)}">
          <span class="legend-dot" style="background:${s.color}"></span>
          <span class="legend-meta">
            <strong>${escapeHtml(s.name)}</strong>
            <small>${s.dailyAvgMinutes}m/day &bull; ${s.totalHours}h total (${s.sharePercent}%)</small>
            <span class="legend-mini-bar"><span class="legend-mini-fill" style="width:${s.sharePercent}%; background:${s.color}"></span></span>
          </span>
        </button>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="donut-layout">
      <div class="donut-svg-wrap">
        <svg viewBox="0 0 ${size} ${size}" class="donut-svg" role="img" aria-label="Subject time allotment chart">
          ${paths.join('')}
          <text x="${cx}" y="${cy - 4}" text-anchor="middle" class="donut-center-val">${escapeHtml(centerTop)}</text>
          <text x="${cx}" y="${cy + 16}" text-anchor="middle" class="donut-center-sub">${escapeHtml(centerSub)}</text>
        </svg>
      </div>
      <div class="donut-legend">
        ${legendItems}
        ${selectedSubjectId ? '<button type="button" class="btn-link clear-filter-btn">Show all subjects</button>' : ''}
      </div>
    </div>
  `;

  container.querySelectorAll('[data-subject-id]').forEach((el) => {
    el.addEventListener('click', () => {
      const id = el.getAttribute('data-subject-id');
      onSelectSubject(selectedSubjectId === id ? null : id);
    });
  });

  const clearBtn = container.querySelector('.clear-filter-btn');
  if (clearBtn) {
    clearBtn.addEventListener('click', () => onSelectSubject(null));
  }
}

export function renderTopicBarChart(container, topicAllocations, subjects, selectedSubjectId) {
  if (!container) return;

  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const filtered = selectedSubjectId
    ? topicAllocations.filter((t) => t.subjectId === selectedSubjectId)
    : topicAllocations.slice(0, 18);

  if (!filtered.length) {
    container.innerHTML = '<div class="empty-chart">No topics scheduled yet.</div>';
    return;
  }

  const maxMins = Math.max(...filtered.map((t) => t.allottedMinutes), 60);

  const rows = filtered
    .map((t) => {
      const subj = subjectMap.get(t.subjectId);
      const pct = Math.max(6, Math.round((t.allottedMinutes / maxMins) * 100));
      const hours = (t.allottedMinutes / 60).toFixed(1);

      let badgeClass = 'badge-predicted';
      let badgeLabel = 'Predicted High-Yield';
      if (t.hasObservedRepeat) {
        badgeClass = 'badge-repeat';
        badgeLabel = 'Observed Repeat';
      } else if (t.hasObservedSingle) {
        badgeClass = 'badge-observed';
        badgeLabel = 'In Uploaded Paper';
      }

      return `
        <div class="topic-bar-row">
          <div class="topic-bar-header">
            <div class="topic-bar-title">
              <span class="subj-pill" style="background:${subj?.color || '#4f46e5'}20; color:${subj?.color || '#4f46e5'}">${escapeHtml(subj?.code || subj?.name || '')}</span>
              <span class="unit-label">${escapeHtml(t.unit)}:</span>
              <strong>${escapeHtml(t.title)}</strong>
            </div>
            <div class="topic-bar-metrics">
              <span class="q-badge ${badgeClass}">${badgeLabel}</span>
              <span class="time-val">${hours}h (${t.allottedMinutes}m)</span>
            </div>
          </div>
          <div class="bar-track">
            <div class="bar-fill" style="width:${pct}%; background:${subj?.color || '#4f46e5'}"></div>
          </div>
        </div>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="topic-bars-list">
      ${rows}
    </div>
  `;
}

export function renderPhaseRoadmap(container, phaseSummary) {
  if (!container) return;
  if (!phaseSummary.length) {
    container.innerHTML = '';
    return;
  }

  const totalDays = phaseSummary.reduce((s, p) => s + p.days, 0) || 90;
  const phaseColors = {
    phase1: 'linear-gradient(135deg, #4f46e5, #6366f1)',
    phase2: 'linear-gradient(135deg, #e11d48, #f43f5e)',
    phase3: 'linear-gradient(135deg, #0d9488, #14b8a6)',
  };

  const segments = phaseSummary
    .map((p) => {
      const widthPct = ((p.days / totalDays) * 100).toFixed(1);
      const hours = (p.minutes / 60).toFixed(0);
      return `
        <div class="phase-segment" style="width:${widthPct}%; background:${phaseColors[p.id] || '#4f46e5'}">
          <span>${escapeHtml(p.name)}</span>
          <small>${p.days} days &bull; ${hours}h</small>
        </div>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="phase-bar-wrap">
      ${segments}
    </div>
  `;
}

export function renderNinetyDayHeatmap(container, schedule, completedBlockIds, selectedDayIndex, onSelectDay) {
  if (!container) return;
  if (!schedule.length) {
    container.innerHTML = '<div class="empty-chart">No scheduled days yet.</div>';
    return;
  }

  const completedSet = new Set(completedBlockIds || []);
  container.innerHTML = schedule
    .map((day, idx) => {
      const doneCount = day.blocks.filter((b) => completedSet.has(b.id)).length;
      const allDone = day.blocks.length > 0 && doneCount === day.blocks.length;
      const cls = [
        'hm-cell',
        day.phaseId,
        allDone ? 'is-done' : '',
        idx === selectedDayIndex ? 'is-selected' : '',
      ]
        .filter(Boolean)
        .join(' ');
      return `
        <button type="button" class="${cls}" data-day-index="${idx}" title="Day ${day.dayNumber} (${day.dateISO}) • ${day.phaseName} • ${doneCount}/${day.blocks.length} done">
          D${day.dayNumber}
          <small>${(day.totalMinutes / 60).toFixed(1)}h</small>
        </button>
      `;
    })
    .join('');

  container.querySelectorAll('.hm-cell').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.getAttribute('data-day-index'));
      onSelectDay(idx);
    });
  });
}
