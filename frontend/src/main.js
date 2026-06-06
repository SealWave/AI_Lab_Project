import './styles.css';
import { createAccuracyChart } from './charts/accuracyChart.js';

const API_BASE = '/api';

const state = {
  algorithm: 'both',
  running: false,
  kmeansAcc: null,
  geneticAcc: null,
  records: [],
  scannedIndices: new Set(),
};

let eventSource = null;
let kmeansChart = null;
let geneticChart = null;
let scannerRaf = null;

function $(sel) {
  return document.querySelector(sel);
}

function formatTime() {
  return new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function render() {
  const app = $('#app');
  app.innerHTML = `
    <header class="header">
      <div class="logo">
        <div class="logo-icon">◈</div>
        <h1>Crime <span>Algorithm</span> Lab</h1>
      </div>
      <div class="controls">
        <div class="algo-tabs">
          <button class="algo-tab ${state.algorithm === 'kmeans' ? 'active' : ''}" data-algo="kmeans">K-Means</button>
          <button class="algo-tab ${state.algorithm === 'genetic' ? 'active' : ''}" data-algo="genetic">Genetic</button>
          <button class="algo-tab ${state.algorithm === 'both' ? 'active' : ''}" data-algo="both">Both</button>
        </div>
        <button class="btn-run" id="btn-run" ${state.running ? 'disabled' : ''}>
          ${state.running ? 'Running…' : 'Run Analysis'}
        </button>
      </div>
    </header>

    <main class="main">
      <div class="status-bar">
        <div class="status-indicator ${state.running ? 'running' : state.kmeansAcc || state.geneticAcc ? 'complete' : ''}" id="status-dot"></div>
        <div class="status-message" id="status-msg">Ready — select an algorithm and run analysis</div>
        <div class="status-metrics">
          <div class="metric">
            <div class="metric-label">K-Means</div>
            <div class="metric-value" id="metric-kmeans">${state.kmeansAcc != null ? (state.kmeansAcc * 100).toFixed(1) + '%' : '—'}</div>
          </div>
          <div class="metric">
            <div class="metric-label">Genetic</div>
            <div class="metric-value" id="metric-genetic">${state.geneticAcc != null ? (state.geneticAcc * 100).toFixed(1) + '%' : '—'}</div>
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <span class="panel-title">Database Scanner</span>
          <span class="panel-badge" id="scan-badge">0 records</span>
        </div>
        <div class="panel-body scanner" id="scanner">
          <div class="scanner-grid" id="scanner-grid"></div>
          <div class="scan-progress"><div class="scan-progress-bar" id="scan-bar" style="width:0%"></div></div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <span class="panel-title">Activity Log</span>
          <span class="panel-badge">Live</span>
        </div>
        <div class="panel-body feed" id="feed"></div>
      </div>

      <div class="panel chart-panel" id="kmeans-chart-panel" style="${state.algorithm === 'genetic' ? 'display:none' : ''}">
        <div class="panel-header">
          <span class="panel-title">K-Means — Iteration Accuracy</span>
          <span class="panel-badge">D3</span>
        </div>
        <div class="panel-body">
          <div class="chart-container" id="chart-kmeans"></div>
          <div class="chart-legend">
            <span><span class="legend-dot" style="background:#e50914"></span> Cluster accuracy per iteration</span>
          </div>
        </div>
      </div>

      <div class="panel chart-panel" id="genetic-chart-panel" style="${state.algorithm === 'kmeans' ? 'display:none' : ''}">
        <div class="panel-header">
          <span class="panel-title">Genetic Algorithm — Generation Accuracy</span>
          <span class="panel-badge">D3</span>
        </div>
        <div class="panel-body">
          <div class="chart-container" id="chart-genetic"></div>
          <div class="chart-legend">
            <span><span class="legend-dot" style="background:#ff4444"></span> Best fitness per generation</span>
          </div>
          <div class="ga-phase">
            <div class="phase-pill" id="phase-selection">Selection</div>
            <div class="phase-pill" id="phase-crossover">Crossover</div>
            <div class="phase-pill" id="phase-mutation">Mutation</div>
            <div class="phase-pill" id="phase-refinement">Refine</div>
          </div>
        </div>
      </div>

      <div class="panel compare-panel">
        <div class="panel-header">
          <span class="panel-title">Algorithm Comparison</span>
        </div>
        <div class="panel-body">
          <div class="compare-bars">
            <div class="compare-bar-group ${state.kmeansAcc == null ? 'empty' : ''}" id="bar-kmeans">
              <div class="compare-bar" style="height:${state.kmeansAcc != null ? state.kmeansAcc * 160 : 4}px"></div>
              <div class="compare-label">K-Means Clustering</div>
              <div class="compare-value">${state.kmeansAcc != null ? (state.kmeansAcc * 100).toFixed(1) + '%' : '—'}</div>
            </div>
            <div class="compare-bar-group ${state.geneticAcc == null ? 'empty' : ''}" id="bar-genetic">
              <div class="compare-bar" style="height:${state.geneticAcc != null ? state.geneticAcc * 160 : 4}px"></div>
              <div class="compare-label">Genetic Algorithm</div>
              <div class="compare-value">${state.geneticAcc != null ? (state.geneticAcc * 100).toFixed(1) + '%' : '—'}</div>
            </div>
          </div>
        </div>
      </div>
    </main>
  `;

  bindEvents();
  initCharts();
  renderScannerGrid();
}

function bindEvents() {
  document.querySelectorAll('.algo-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      if (state.running) return;
      state.algorithm = tab.dataset.algo;
      render();
    });
  });

  $('#btn-run')?.addEventListener('click', startRun);
}

function initCharts() {
  if (!$('#chart-kmeans')) return;

  if (kmeansChart) kmeansChart.reset();
  if (geneticChart) geneticChart.reset();

  if (state.algorithm !== 'genetic') {
    kmeansChart = createAccuracyChart('#chart-kmeans', { xLabel: 'Iteration' });
  }
  if (state.algorithm !== 'kmeans') {
    geneticChart = createAccuracyChart('#chart-genetic', { xLabel: 'Generation' });
  }
}

function scheduleScannerRender() {
  if (scannerRaf) return;
  scannerRaf = requestAnimationFrame(() => {
    scannerRaf = null;
    renderScannerGrid();
  });
}

function renderScannerGrid() {
  const grid = $('#scanner-grid');
  if (!grid) return;

  const cards = state.records.slice(-24);
  grid.innerHTML = cards
    .map(
      (r) => `
    <div class="record-card ${r.active ? 'active' : r.scanned ? 'scanned' : ''}" data-idx="${r.index}">
      <span class="loc">${r.location}</span>
      <span class="sev sev-${r.severity}">${r.severity}</span>
      <div style="margin-top:4px;color:#888">${r.crime_type}</div>
      <div style="color:#555">#${r.index + 1}</div>
    </div>
  `
    )
    .join('');
}

function addFeedItem(type, message, highlight = false) {
  const feed = $('#feed');
  if (!feed) return;

  const item = document.createElement('div');
  item.className = `feed-item${highlight ? ' highlight' : ''}`;
  item.innerHTML = `
    <span class="feed-time">${formatTime()}</span>
    <span class="feed-type">${type}</span>
    <span class="feed-msg">${message}</span>
  `;
  feed.appendChild(item);
  feed.scrollTop = feed.scrollHeight;

  while (feed.children.length > 80) {
    feed.removeChild(feed.firstChild);
  }
}

function setStatus(msg) {
  const el = $('#status-msg');
  if (el) el.textContent = msg;
}

function updateMetric(algo, value) {
  if (algo === 'kmeans') {
    state.kmeansAcc = value;
    const el = $('#metric-kmeans');
    if (el) el.textContent = `${(value * 100).toFixed(1)}%`;
    updateCompareBar('kmeans', value);
  } else {
    state.geneticAcc = value;
    const el = $('#metric-genetic');
    if (el) el.textContent = `${(value * 100).toFixed(1)}%`;
    updateCompareBar('genetic', value);
  }
}

function updateCompareBar(algo, value) {
  const group = $(`#bar-${algo}`);
  if (!group) return;
  group.classList.remove('empty');
  const bar = group.querySelector('.compare-bar');
  const val = group.querySelector('.compare-value');
  if (bar) bar.style.height = `${value * 160}px`;
  if (val) val.textContent = `${(value * 100).toFixed(1)}%`;
}

function setGaPhase(phase) {
  const pills = ['selection', 'crossover', 'mutation', 'refinement'];
  pills.forEach((p) => {
    const el = $(`#phase-${p}`);
    if (el) el.classList.toggle('active', p === phase);
  });
}

function handleEvent(event) {
  const { type, message } = event;

  switch (type) {
    case 'file_open':
      addFeedItem('FILE', message);
      setStatus(message);
      break;

    case 'file_loaded':
      addFeedItem('LOAD', message, true);
      $('#scan-badge').textContent = `${event.rows.toLocaleString()} records`;
      setStatus(message);
      break;

    case 'record_scan': {
      const rec = {
        index: event.index,
        location: event.location,
        crime_type: event.crime_type,
        severity: event.severity,
        active: true,
        scanned: true,
      };
      state.records = state.records.map((r) => ({ ...r, active: false }));
      state.records.push(rec);
      if (state.records.length > 30) state.records.shift();
      state.scannedIndices.add(event.index);

      const pct = ((event.index + 1) / event.total) * 100;
      const bar = $('#scan-bar');
      if (bar) bar.style.width = `${pct}%`;
      $('#scan-badge').textContent = `${event.index + 1} / ${event.total.toLocaleString()}`;
      scheduleScannerRender();
      break;
    }

    case 'preprocess':
      addFeedItem('PREP', message);
      setStatus(message);
      break;

    case 'database_ready':
      addFeedItem('DB', message, true);
      setStatus(message);
      break;

    case 'algorithm_start':
      addFeedItem(event.algorithm.toUpperCase(), message, true);
      setStatus(message);
      break;

    case 'refinement_start':
      addFeedItem('REFINE', message, true);
      setStatus(message);
      break;

    case 'kmeans_restart':
    case 'ga_restart':
    case 'target_reached':
      addFeedItem(type.replace(/_/g, ' ').toUpperCase(), message, true);
      setStatus(message);
      break;

    case 'kmeans_iteration':
      kmeansChart?.addPoint('kmeans', event.iteration, event.accuracy, {
        refinement: !!event.refinement,
      });
      updateMetric('kmeans', event.accuracy);
      if (
        event.refinement ||
        event.iteration % 2 === 0 ||
        event.iteration === event.total_iterations
      ) {
        const tag = event.refinement ? 'REFINE' : 'K-MEANS';
        addFeedItem(tag, `Iter ${event.iteration}: ${(event.accuracy * 100).toFixed(1)}%`);
      }
      setStatus(`K-Means ${event.iteration}/${event.total_iterations} — ${(event.accuracy * 100).toFixed(1)}%`);
      break;

    case 'ga_generation':
      geneticChart?.addPoint('genetic', event.generation, event.best_accuracy, {
        refinement: !!event.refinement,
      });
      updateMetric('genetic', event.best_accuracy);
      setGaPhase(event.phase);
      if (
        event.refinement ||
        event.generation % 10 === 0 ||
        event.generation === 1 ||
        event.generation === event.total_generations
      ) {
        const tag = event.refinement ? 'REFINE' : 'GA';
        addFeedItem(
          tag,
          `Gen ${event.generation}: ${(event.best_accuracy * 100).toFixed(1)}%` +
            (event.refinement ? '' : ` | mean ${(event.mean_fitness * 100).toFixed(1)}%`)
        );
      }
      setStatus(`Generation ${event.generation}/${event.total_generations} — ${(event.best_accuracy * 100).toFixed(1)}%`);
      break;

    case 'converged':
      addFeedItem('DONE', message, true);
      break;

    case 'algorithm_complete':
      updateMetric(event.algorithm === 'kmeans' ? 'kmeans' : 'genetic', event.accuracy);
      addFeedItem('RESULT', message, true);
      setStatus(message);
      break;

    case 'pipeline_complete':
      addFeedItem('DONE', message, true);
      setStatus('Analysis complete');
      finishRun();
      break;

    default:
      if (message) addFeedItem(type, message);
  }
}

function startRun() {
  if (state.running) return;

  if (eventSource) {
    eventSource.close();
    eventSource = null;
  }

  state.running = true;
  state.kmeansAcc = null;
  state.geneticAcc = null;
  state.records = [];
  state.scannedIndices = new Set();

  render();

  const url = `${API_BASE}/run/${state.algorithm}`;
  eventSource = new EventSource(url);

  eventSource.onmessage = (e) => {
    try {
      const event = JSON.parse(e.data);
      handleEvent(event);
    } catch (err) {
      console.error('Parse error', err);
    }
  };

  eventSource.onerror = () => {
    addFeedItem('ERROR', 'Connection lost — is the API server running on port 8000?');
    finishRun();
  };
}

function finishRun() {
  state.running = false;
  if (eventSource) {
    eventSource.close();
    eventSource = null;
  }
  const dot = $('#status-dot');
  if (dot) {
    dot.classList.remove('running');
    dot.classList.add('complete');
  }
  const btn = $('#btn-run');
  if (btn) {
    btn.disabled = false;
    btn.textContent = 'Run Again';
  }
}

async function checkHealth() {
  try {
    const res = await fetch(`${API_BASE}/health`);
    if (!res.ok) throw new Error('API unavailable');
    const data = await res.json();
    if (!data.dataset_exists) {
      setStatus('Warning: crime_dataset.csv not found on server');
    }
  } catch {
    setStatus('Start API: python -m uvicorn api.server:app --reload --port 8000');
  }
}

render();
checkHealth();
