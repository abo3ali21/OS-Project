(() => {
  let DATA = null;
  let SOURCES = [];
  let activeSourceKey = 'c_seq';
  let activeLogFilter = 'all';
  let activeDrawerKey = null;
  let projectedThreads = 8;
  let elapsedTimer = null;
  let charts = {};

  const $ = (id) => document.getElementById(id);
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]),
    );

  function fmtTimeLabel(sec) {
    if (sec == null || !Number.isFinite(sec)) return '—';
    if (sec < 0.001) return `${sec.toFixed(5)}s`;
    if (sec < 0.1) return `${sec.toFixed(4)}s`;
    return `${sec.toFixed(3)}s`;
  }

  function showError(msg) {
    const box = $('errorBox');
    box.textContent = msg;
    box.classList.add('visible');
  }

  function clearError() {
    const box = $('errorBox');
    box.textContent = '';
    box.classList.remove('visible');
  }

  /* ============ Tabs ============ */
  const tabButtons = Array.from(document.querySelectorAll('.tab-btn[role="tab"]'));
  const tabPanels = Array.from(document.querySelectorAll('.tab-panel[role="tabpanel"]'));

  function switchTab(tabName) {
    tabButtons.forEach((btn) => {
      const selected = btn.dataset.tab === tabName;
      btn.setAttribute('aria-selected', selected ? 'true' : 'false');
    });
    tabPanels.forEach((panel) => {
      panel.classList.toggle('active', panel.id === `panel-${tabName}`);
    });
    if (tabName === 'amdahl' && DATA) {
      drawAmdahlChart();
    }
    if (tabName === 'dashboard' && DATA) {
      Object.values(charts).forEach((ch) => ch && ch.resize && ch.resize());
    }
  }

  tabButtons.forEach((btn, idx) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const nextIdx =
          e.key === 'ArrowRight'
            ? (idx + 1) % tabButtons.length
            : (idx - 1 + tabButtons.length) % tabButtons.length;
        tabButtons[nextIdx].focus();
        switchTab(tabButtons[nextIdx].dataset.tab);
      }
    });
  });

  $('jumpAmdahlBtn').addEventListener('click', () => switchTab('amdahl'));

  /* ============ Benchmark Execution ============ */
  async function runAll() {
    clearError();
    const nVal = Number($('nIn').value);
    const repVal = Number($('repIn').value);

    if (!Number.isInteger(nVal) || nVal < 1 || nVal > 10000000) {
      showError('Limit N must be a whole number between 1 and 10,000,000.');
      return;
    }
    if (!Number.isInteger(repVal) || repVal < 1 || repVal > 10) {
      showError('Repeats must be a whole number between 1 and 10.');
      return;
    }

    const btn = $('runBtn');
    const statusEl = $('status');
    btn.disabled = true;
    statusEl.className = 'status-line is-running';

    const t0 = performance.now();
    const updateElapsed = () => {
      const secs = ((performance.now() - t0) / 1000).toFixed(1);
      statusEl.innerHTML = `<span class="spinner" aria-hidden="true"></span>Running 6 programs… <span class="mono">${secs}s</span>`;
    };
    updateElapsed();
    elapsedTimer = window.setInterval(updateElapsed, 100);

    try {
      const res = await fetch('/api/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ n: nVal, repeats: repVal }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Server error');

      DATA = data;
      renderAll(data);

      const totalSecs = ((performance.now() - t0) / 1000).toFixed(2);
      statusEl.className = 'status-line is-done';
      statusEl.innerHTML = `Done ✓ <span class="mono">(${totalSecs}s · N=${data.n.toLocaleString()})</span>`;
    } catch (err) {
      statusEl.className = 'status-line';
      statusEl.textContent = 'Benchmark failed';
      showError(`Benchmark failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      if (elapsedTimer) {
        window.clearInterval(elapsedTimer);
        elapsedTimer = null;
      }
      btn.disabled = false;
      $('csvBtn').disabled = !DATA;
    }
  }

  $('runBtn').addEventListener('click', runAll);
  $('csvBtn').addEventListener('click', exportCsv);

  /* ============ Render Pipeline ============ */
  function renderAll(d) {
    renderKpis(d);
    renderTable(d);
    drawDashboardCharts(d);
    renderInsights(d);
    renderLogs(d);
    renderAmdahlTab(d);
  }

  function renderKpis(d) {
    const ok = d.correctness.match;
    const bestC = d.metrics.c_t4?.speedup;
    const effC = d.metrics.c_t4?.efficiency;
    const bestJ = d.metrics.j_t4?.speedup;
    const effJ = d.metrics.j_t4?.efficiency;
    const cTime = d.results.c_seq.time;
    const jTime = d.results.j_seq.time;
    const ratio = cTime > 0 ? jTime / cTime : 0;

    const cPill =
      bestC == null
        ? { text: 'No data', cls: 'pill-slate' }
        : bestC < 1.3
          ? { text: 'Workload < threshold', cls: 'pill-amber' }
          : { text: `${effC.toFixed(1)}% efficiency`, cls: 'pill-blue' };

    const jPill =
      bestJ == null
        ? { text: 'No data', cls: 'pill-slate' }
        : bestJ < 1.3
          ? { text: 'Workload < threshold', cls: 'pill-amber' }
          : { text: `${effJ.toFixed(1)}% efficiency`, cls: 'pill-amber' };

    const pctDiff = cTime > 0 ? ((jTime - cTime) / cTime) * 100 : 0;
    const cmpPill =
      Math.abs(pctDiff) < 3
        ? { text: 'No baseline difference', cls: 'pill-slate' }
        : pctDiff > 0
          ? { text: `C faster by ${Math.abs(pctDiff).toFixed(0)}%`, cls: 'pill-blue' }
          : { text: `Java faster by ${Math.abs(pctDiff).toFixed(0)}%`, cls: 'pill-amber' };

    $('kpis').innerHTML = `
      <div class="kpi-card ${ok ? 'accent-emerald' : 'accent-rose'}">
        <div class="kpi-head">
          <span class="kpi-label">Correctness</span>
          <span class="kpi-pill ${ok ? 'pill-emerald' : 'pill-rose'}">${ok ? '6/6 threads validated' : 'Count mismatch'}</span>
        </div>
        <div class="kpi-value ${ok ? 'state-good' : 'state-bad'}">${ok ? 'ALL MATCH ✓' : 'MISMATCH ✗'}</div>
        <div class="kpi-sub">Prime count = <span class="mono">${d.correctness.count.toLocaleString()}</span> across all 6 runs</div>
      </div>

      <div class="kpi-card accent-blue">
        <div class="kpi-head">
          <span class="kpi-label">Best Speedup — C</span>
          <span class="kpi-pill ${cPill.cls}">${esc(cPill.text)}</span>
        </div>
        <div class="kpi-value">${bestC ? `${bestC.toFixed(2)}×` : '—'}</div>
        <div class="kpi-sub">4 threads · <span class="mono">${d.results.c_t4.time.toFixed(5)}s</span> avg</div>
      </div>

      <div class="kpi-card accent-amber">
        <div class="kpi-head">
          <span class="kpi-label">Best Speedup — Java</span>
          <span class="kpi-pill ${jPill.cls}">${esc(jPill.text)}</span>
        </div>
        <div class="kpi-value">${bestJ ? `${bestJ.toFixed(2)}×` : '—'}</div>
        <div class="kpi-sub">4 threads · <span class="mono">${d.results.j_t4.time.toFixed(5)}s</span> avg</div>
      </div>

      <div class="kpi-card accent-slate">
        <div class="kpi-head">
          <span class="kpi-label">C vs Java (Sequential)</span>
          <span class="kpi-pill ${cmpPill.cls}">${esc(cmpPill.text)}</span>
        </div>
        <div class="kpi-value">${ratio ? `${ratio.toFixed(2)}×` : '—'}</div>
        <div class="kpi-sub">${ratio > 1 ? 'Java took longer on 1 thread' : 'C took longer on 1 thread'}</div>
      </div>
    `;
  }

  function renderTable(d) {
    const rows = Object.values(d.results).sort((a, b) =>
      a.lang === b.lang ? a.threads - b.threads : a.lang === 'C' ? -1 : 1,
    );
    $('tblEmpty').style.display = 'none';
    const tbody = document.querySelector('#tbl tbody');
    tbody.innerHTML = rows
      .map((r) => {
        const m = d.metrics[r.key] || {};
        const match = r.count === d.correctness.count;
        return `
          <tr class="result-row" data-key="${r.key}">
            <td>
              <button type="button" class="row-trigger" data-key="${r.key}" aria-label="View output for ${esc(r.label)}">
                <span class="lang-badge ${r.lang === 'C' ? 'c' : 'j'}">${esc(r.lang)}</span>
                <span>${esc(r.label)}</span>
              </button>
            </td>
            <td class="num">${r.threads}</td>
            <td class="num">${r.time.toFixed(6)}</td>
            <td class="num">${m.speedup ? `${m.speedup.toFixed(2)}×` : '<span class="baseline-tag">baseline</span>'}</td>
            <td class="num">${m.efficiency ? `${m.efficiency.toFixed(1)}%` : '100.0%'}</td>
            <td class="num">${r.count.toLocaleString()}</td>
            <td><span class="status-pill ${match ? 'ok' : 'no'}">${match ? 'OK ✓' : 'MISMATCH ✕'}</span></td>
          </tr>
        `;
      })
      .join('');

    tbody.querySelectorAll('tr.result-row').forEach((tr) => {
      tr.addEventListener('click', () => openDrawer(tr.dataset.key));
    });
    tbody.querySelectorAll('button.row-trigger').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openDrawer(btn.dataset.key);
      });
    });
  }

  /* ============ Chart.js Visualizations ============ */
  const barValueLabelsPlugin = {
    id: 'barValueLabels',
    afterDatasetsDraw(chart, _args, opts) {
      if (!opts || !opts.enabled) return;
      const { ctx } = chart;
      ctx.save();
      ctx.font = '600 11px "JetBrains Mono", monospace';
      ctx.fillStyle = '#e2e8f0';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';

      chart.data.datasets.forEach((dataset, dsIdx) => {
        const meta = chart.getDatasetMeta(dsIdx);
        if (meta.hidden) return;
        meta.data.forEach((bar, i) => {
          const val = dataset.data[i];
          if (val == null || !Number.isFinite(val)) return;
          const text = opts.formatter ? opts.formatter(val) : String(val);
          ctx.fillText(text, bar.x, bar.y - 6);
        });
      });
      ctx.restore();
    },
  };

  function makeVerticalGradient(ctx, topColor, bottomColor) {
    const grad = ctx.createLinearGradient(0, 0, 0, 260);
    grad.addColorStop(0, topColor);
    grad.addColorStop(1, bottomColor);
    return grad;
  }

  function destroyChart(name) {
    if (charts[name]) {
      charts[name].destroy();
      delete charts[name];
    }
  }

  function drawDashboardCharts(d) {
    if (typeof Chart === 'undefined') return;

    ['emptyTime', 'emptySpeed', 'emptyEff'].forEach((id) => $(id).classList.add('hidden'));
    destroyChart('time');
    destroyChart('speed');
    destroyChart('eff');

    Chart.defaults.color = '#94a3b8';
    Chart.defaults.font.family = '"Plus Jakarta Sans", system-ui, sans-serif';

    const tooltipTheme = {
      backgroundColor: '#0f172a',
      titleColor: '#f8fafc',
      bodyColor: '#cbd5e1',
      borderColor: 'rgba(255,255,255,0.14)',
      borderWidth: 1,
      padding: 10,
      cornerRadius: 8,
      displayColors: true,
    };

    // 1. Execution Time Bar Chart
    const timeCanvas = $('chTime');
    const timeCtx = timeCanvas.getContext('2d');
    const cGrad = makeVerticalGradient(timeCtx, 'rgba(96, 165, 250, 0.95)', 'rgba(37, 99, 235, 0.45)');
    const jGrad = makeVerticalGradient(timeCtx, 'rgba(251, 191, 36, 0.95)', 'rgba(217, 119, 6, 0.45)');

    const keys = ['c_seq', 'c_t2', 'c_t4', 'j_seq', 'j_t2', 'j_t4'];
    const labels = ['C · 1T', 'C · 2T', 'C · 4T', 'Java · 1T', 'Java · 2T', 'Java · 4T'];
    const timeValues = keys.map((k) => d.results[k].time);
    const maxTime = Math.max(...timeValues, 0.0001);

    charts.time = new Chart(timeCtx, {
      type: 'bar',
      plugins: [barValueLabelsPlugin],
      data: {
        labels,
        datasets: [
          {
            label: 'Execution Time',
            data: timeValues,
            backgroundColor: keys.map((k) => (k.startsWith('c') ? cGrad : jGrad)),
            borderColor: keys.map((k) => (k.startsWith('c') ? '#60a5fa' : '#fbbf24')),
            borderWidth: 1,
            borderRadius: 7,
            maxBarThickness: 46,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: 22 } },
        plugins: {
          legend: { display: false },
          tooltip: {
            ...tooltipTheme,
            callbacks: {
              label: (ctx) => ` Avg: ${ctx.parsed.y.toFixed(6)} seconds`,
            },
          },
          barValueLabels: {
            enabled: true,
            formatter: (v) => fmtTimeLabel(v),
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { font: { family: '"JetBrains Mono", monospace', size: 11, weight: '600' } },
          },
          y: {
            beginAtZero: true,
            suggestedMax: maxTime * 1.18,
            border: { dash: [4, 4] },
            grid: { color: 'rgba(255,255,255,0.06)' },
            ticks: {
              font: { family: '"JetBrains Mono", monospace', size: 11 },
              callback: (v) => `${Number(v).toFixed(maxTime < 0.01 ? 4 : 2)}s`,
            },
          },
        },
      },
    });

    // 2. Speedup vs Threads Line Chart
    const sp = (k) => d.metrics[k]?.speedup ?? null;
    const speedMax = Math.max(4, sp('c_t2') || 0, sp('c_t4') || 0, sp('j_t2') || 0, sp('j_t4') || 0);

    charts.speed = new Chart($('chSpeed').getContext('2d'), {
      type: 'line',
      data: {
        labels: ['1 Thread', '2 Threads', '4 Threads'],
        datasets: [
          {
            label: 'C (GCC -O2)',
            data: [1, sp('c_t2'), sp('c_t4')],
            borderColor: '#60a5fa',
            backgroundColor: 'rgba(96, 165, 250, 0.14)',
            pointBackgroundColor: '#60a5fa',
            pointBorderColor: '#0b0f19',
            pointBorderWidth: 2,
            pointRadius: 5,
            pointHoverRadius: 7,
            borderWidth: 2.5,
            tension: 0.22,
          },
          {
            label: 'Java (JIT)',
            data: [1, sp('j_t2'), sp('j_t4')],
            borderColor: '#fbbf24',
            backgroundColor: 'rgba(251, 191, 36, 0.14)',
            pointBackgroundColor: '#fbbf24',
            pointBorderColor: '#0b0f19',
            pointBorderWidth: 2,
            pointRadius: 5,
            pointHoverRadius: 7,
            borderWidth: 2.5,
            tension: 0.22,
          },
          {
            label: 'Ideal (linear)',
            data: [1, 2, 4],
            borderColor: '#64748b',
            borderDash: [6, 5],
            borderWidth: 1.75,
            pointRadius: 0,
            fill: false,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            position: 'top',
            align: 'end',
            labels: { boxWidth: 12, boxHeight: 12, usePointStyle: true, pointStyle: 'circle', padding: 14 },
          },
          tooltip: {
            ...tooltipTheme,
            callbacks: {
              label: (ctx) => {
                const v = ctx.parsed.y;
                return v != null ? ` ${ctx.dataset.label}: ${v.toFixed(2)}×` : '';
              },
            },
          },
        },
        scales: {
          x: {
            grid: { color: 'rgba(255,255,255,0.04)' },
            ticks: { font: { family: '"JetBrains Mono", monospace', size: 11 } },
          },
          y: {
            beginAtZero: true,
            suggestedMax: Math.ceil(speedMax * 1.08),
            grid: { color: 'rgba(255,255,255,0.06)' },
            ticks: {
              font: { family: '"JetBrains Mono", monospace', size: 11 },
              callback: (v) => `${v}×`,
            },
          },
        },
      },
    });

    // 3. Parallel Efficiency Bar Chart
    const effCanvas = $('chEff');
    const effCtx = effCanvas.getContext('2d');
    const cEffGrad1 = makeVerticalGradient(effCtx, 'rgba(96, 165, 250, 0.95)', 'rgba(37, 99, 235, 0.4)');
    const cEffGrad2 = makeVerticalGradient(effCtx, 'rgba(59, 130, 246, 0.85)', 'rgba(30, 64, 175, 0.35)');
    const jEffGrad1 = makeVerticalGradient(effCtx, 'rgba(251, 191, 36, 0.95)', 'rgba(217, 119, 6, 0.4)');
    const jEffGrad2 = makeVerticalGradient(effCtx, 'rgba(245, 158, 11, 0.85)', 'rgba(180, 83, 9, 0.35)');

    const ef = (k) => d.metrics[k]?.efficiency ?? null;
    const effValues = [ef('c_t2'), ef('c_t4'), ef('j_t2'), ef('j_t4')];
    const maxEff = Math.max(100, ...effValues.map((v) => v || 0));

    charts.eff = new Chart(effCtx, {
      type: 'bar',
      plugins: [barValueLabelsPlugin],
      data: {
        labels: ['C · 2T', 'C · 4T', 'Java · 2T', 'Java · 4T'],
        datasets: [
          {
            label: 'Parallel Efficiency',
            data: effValues,
            backgroundColor: [cEffGrad1, cEffGrad2, jEffGrad1, jEffGrad2],
            borderColor: ['#60a5fa', '#3b82f6', '#fbbf24', '#f59e0b'],
            borderWidth: 1,
            borderRadius: 7,
            maxBarThickness: 54,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: 22 } },
        plugins: {
          legend: { display: false },
          tooltip: {
            ...tooltipTheme,
            callbacks: {
              label: (ctx) => ` Efficiency: ${ctx.parsed.y.toFixed(1)}% of ideal`,
            },
          },
          barValueLabels: {
            enabled: true,
            formatter: (v) => `${v.toFixed(1)}%`,
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { font: { family: '"JetBrains Mono", monospace', size: 11, weight: '600' } },
          },
          y: {
            beginAtZero: true,
            max: Math.ceil(maxEff / 10) * 10,
            border: { dash: [4, 4] },
            grid: { color: 'rgba(255,255,255,0.07)' },
            ticks: {
              stepSize: 25,
              font: { family: '"JetBrains Mono", monospace', size: 11 },
              callback: (v) => `${v}%`,
            },
          },
        },
      },
    });
  }

  /* ============ "What the differences mean" (4-Column Insights) ============ */
  function renderInsights(d) {
    const primaryExplanations = d.explanations.filter((e) => !e.title.startsWith("Amdahl's Law")).slice(0, 4);
    const tones = ['tone-blue', 'tone-purple', 'tone-orange', 'tone-teal'];

    $('expEmpty').style.display = 'none';
    const grid = $('exp');
    grid.style.display = 'grid';
    grid.innerHTML = primaryExplanations
      .map(
        (e, i) => `
          <article class="insight-card ${tones[i % tones.length]}">
            <h4>${esc(e.title)}</h4>
            <p>${esc(e.body)}</p>
          </article>
        `,
      )
      .join('');
  }

  /* ============ Tab 2: Execution Logs ============ */
  document.querySelectorAll('#logFilters .filter-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeLogFilter = btn.dataset.filter;
      document.querySelectorAll('#logFilters .filter-btn').forEach((b) =>
        b.classList.toggle('active', b === btn),
      );
      if (DATA) renderLogs(DATA);
    });
  });

  function renderLogs(d) {
    $('logsSummary').textContent = `N = ${d.n.toLocaleString()} · ${d.repeats} repeat${d.repeats > 1 ? 's' : ''} per program`;
    const order = ['c_seq', 'c_t2', 'c_t4', 'j_seq', 'j_t2', 'j_t4'];
    const keys = activeLogFilter === 'all' ? order : order.filter((k) => k === activeLogFilter);

    const container = $('logsContainer');
    container.innerHTML = keys
      .map((key) => {
        const r = d.results[key];
        const m = d.metrics[key] || {};
        const out = d.outputs[key] || '(no output)';
        const runsHtml = r.times
          .map((t, idx) => `<span class="run-chip">Run ${idx + 1}: ${t.toFixed(6)}s</span>`)
          .join('');
        return `
          <div class="log-card">
            <div class="log-card-head">
              <div class="log-card-title">
                <span class="lang-badge ${r.lang === 'C' ? 'c' : 'j'}">${esc(r.lang)}</span>
                <span>${esc(r.label)}</span>
              </div>
              <div class="log-meta">
                <span class="mono">${r.threads} thread${r.threads > 1 ? 's' : ''}</span>
                <span class="mono">Avg: ${r.time.toFixed(6)}s</span>
                <span class="mono">${m.speedup ? `${m.speedup.toFixed(2)}× speedup` : 'Baseline'}</span>
                <button type="button" class="btn btn-ghost-sm copy-log-btn" data-key="${key}">Copy log</button>
              </div>
            </div>
            <div class="log-runs">
              <span>Per-repeat timings:</span>
              ${runsHtml}
            </div>
            <pre class="terminal-pre">${esc(out)}</pre>
          </div>
        `;
      })
      .join('');

    container.querySelectorAll('.copy-log-btn').forEach((btn) => {
      btn.addEventListener('click', () => copyText(d.outputs[btn.dataset.key] || '', btn, 'Copy log'));
    });
  }

  /* ============ Tab 3: Code Viewer ============ */
  function highlightCodeLine(line, lang) {
    const escaped = esc(line);
    // Split trailing line comment first so keywords inside comments aren't highlighted
    const commentIdx = escaped.indexOf('//');
    const codePart = commentIdx >= 0 ? escaped.slice(0, commentIdx) : escaped;
    const commentPart = commentIdx >= 0 ? `<span class="tok-com">${escaped.slice(commentIdx)}</span>` : '';

    if (/^\s*#/.test(codePart)) {
      return `<span class="tok-prep">${codePart}</span>${commentPart}`;
    }

    const keywords =
      lang === 'C'
        ? /\b(if|else|for|while|return|typedef|struct|const|sizeof|break|continue)\b/g
        : /\b(import|public|private|static|final|class|implements|new|if|else|for|while|return|try|catch|void|true|false)\b/g;
    const types =
      lang === 'C'
        ? /\b(int|long|double|unsigned|char|void|size_t|pthread_t|LARGE_INTEGER|ThreadData)\b/g
        : /\b(int|long|double|boolean|String|Scanner|Thread|Runnable|ThreadData|InterruptedException|System)\b/g;

    // Protect string literals with temporary placeholders before keyword highlighting
    const strings = [];
    let highlighted = codePart.replace(/&quot;(?:\\.|[^&]|&(?!quot;))*?&quot;/g, (m) => {
      strings.push(`<span class="tok-str">${m}</span>`);
      return `__STR_${strings.length - 1}__`;
    });

    highlighted = highlighted
      .replace(keywords, '<span class="tok-kw">$1</span>')
      .replace(types, '<span class="tok-type">$1</span>')
      .replace(/\b(\d+(?:_\d+)*(?:\.\d+)?)\b/g, '<span class="tok-num">$1</span>')
      .replace(/\b([a-zA-Z_]\w*)(?=\s*\()/g, '<span class="tok-fn">$1</span>');

    highlighted = highlighted.replace(/__STR_(\d+)__/g, (_, i) => strings[Number(i)]);
    return highlighted + commentPart;
  }

  function renderCodeSidebar() {
    const cList = $('cFileList');
    const jList = $('jFileList');
    const makeBtn = (src) => `
      <button type="button" class="file-btn ${src.key === activeSourceKey ? 'active' : ''}" data-key="${src.key}">
        <span class="file-btn-name">${esc(src.filename)}</span>
        <span class="mono" style="font-size:11px;color:var(--dim)">${src.threads}T</span>
      </button>
    `;
    cList.innerHTML = SOURCES.filter((s) => s.lang === 'C').map(makeBtn).join('');
    jList.innerHTML = SOURCES.filter((s) => s.lang === 'Java').map(makeBtn).join('');

    document.querySelectorAll('.code-sidebar .file-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeSourceKey = btn.dataset.key;
        renderCodeSidebar();
        renderActiveSource();
      });
    });
  }

  function renderActiveSource() {
    const src = SOURCES.find((s) => s.key === activeSourceKey) || SOURCES[0];
    if (!src) return;
    $('codeFilename').innerHTML = `
      <span class="lang-badge ${src.lang === 'C' ? 'c' : 'j'}">${esc(src.lang)}</span>
      <span>${esc(src.filename)}</span>
    `;
    $('codeNotes').textContent = src.apiNotes;
    const lines = src.code.split('\n');
    $('codeTable').querySelector('tbody').innerHTML = lines
      .map(
        (line, i) => `
          <tr>
            <td class="ln">${i + 1}</td>
            <td class="cl">${highlightCodeLine(line, src.lang) || ' '}</td>
          </tr>
        `,
      )
      .join('');
  }

  async function loadSources() {
    try {
      const res = await fetch('/api/sources');
      const data = await res.json();
      if (Array.isArray(data.sources)) {
        SOURCES = data.sources;
        renderCodeSidebar();
        renderActiveSource();
      }
    } catch {
      $('codeFilename').textContent = 'Failed to load source files';
    }
  }

  $('copyCodeBtn').addEventListener('click', () => {
    const src = SOURCES.find((s) => s.key === activeSourceKey);
    if (src) copyText(src.code, $('copyCodeBtn'), 'Copy code');
  });

  /* ============ Tab 4: Amdahl's Law Explorer ============ */
  function amdahlSpeedup(alpha, threads) {
    return threads / (1 + alpha * (threads - 1));
  }

  function updateAmdahlProjection() {
    $('sliderReadout').textContent = `${projectedThreads} thread${projectedThreads > 1 ? 's' : ''}`;
    $('projIdeal').textContent = `${projectedThreads.toFixed(2)}×`;

    document.querySelectorAll('#threadPresets .preset-btn').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.threads) === projectedThreads);
    });

    const aC = DATA?.amdahl?.C;
    const aJ = DATA?.amdahl?.Java;
    $('projC').textContent = aC ? `${amdahlSpeedup(aC.alpha, projectedThreads).toFixed(2)}×` : '—';
    $('projJ').textContent = aJ ? `${amdahlSpeedup(aJ.alpha, projectedThreads).toFixed(2)}×` : '—';

    if (DATA) drawAmdahlChart();
  }

  $('threadSlider').addEventListener('input', (e) => {
    projectedThreads = Number(e.target.value);
    updateAmdahlProjection();
  });

  document.querySelectorAll('#threadPresets .preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      projectedThreads = Number(btn.dataset.threads);
      $('threadSlider').value = String(projectedThreads);
      updateAmdahlProjection();
    });
  });

  function renderAmdahlTab(d) {
    updateAmdahlProjection();
    const details = $('amdahlDetails');
    const langs = [
      { lang: 'C', prefix: 'c', badge: 'c', accent: '#60a5fa' },
      { lang: 'Java', prefix: 'j', badge: 'j', accent: '#fbbf24' },
    ];

    details.innerHTML = langs
      .map(({ lang, prefix, badge }) => {
        const a = d.amdahl[lang];
        if (!a) {
          return `
            <div class="card">
              <div class="card-head">
                <div class="card-title-group">
                  <span class="lang-badge ${badge}">${lang}</span>
                  <h3>Amdahl's Law Analysis (${lang})</h3>
                </div>
              </div>
              <p class="card-sub">Parallel speedup was below 1.0× at this workload size (overhead exceeded parallel gain), so no valid serial fraction α ∈ (0, 1) could be fitted. Increase Limit N to measure Amdahl scaling.</p>
            </div>
          `;
        }
        const parallelPct = (1 - a.alpha) * 100;
        const rows = [1, 2, 4]
          .map((th) => {
            const key = th === 1 ? `${prefix}_seq` : `${prefix}_t${th}`;
            const measured = th === 1 ? 1.0 : d.metrics[key]?.speedup;
            const theoretical = th === 1 ? 1.0 : Number(a.theoretical[String(th)]);
            const delta = measured != null && Number.isFinite(theoretical) ? measured - theoretical : null;
            return `
              <tr>
                <td class="mono">${th} thread${th > 1 ? 's' : ''}</td>
                <td class="num">${measured != null ? `${measured.toFixed(2)}×` : '—'}</td>
                <td class="num">${Number.isFinite(theoretical) ? `${theoretical.toFixed(2)}×` : '—'}</td>
                <td class="num">${delta != null ? `${delta >= 0 ? '+' : ''}${delta.toFixed(2)}×` : '—'}</td>
              </tr>
            `;
          })
          .join('');

        return `
          <div class="card">
            <div class="card-head">
              <div class="card-title-group">
                <span class="lang-badge ${badge}">${lang}</span>
                <h3>Amdahl's Law Analysis (${lang})</h3>
              </div>
              <span class="card-sub mono">Max theoretical: ${a.max_speedup.toFixed(2)}×</span>
            </div>
            <div class="amdahl-stat-row">
              <div class="mini-stat">
                <div class="ms-k">Serial Fraction (α)</div>
                <div class="ms-v">${(a.alpha * 100).toFixed(1)}%</div>
              </div>
              <div class="mini-stat">
                <div class="ms-k">Parallel Fraction (p)</div>
                <div class="ms-v">${parallelPct.toFixed(1)}%</div>
              </div>
              <div class="mini-stat">
                <div class="ms-k">Asymptotic Bound (1/α)</div>
                <div class="ms-v">${a.max_speedup.toFixed(2)}×</div>
              </div>
            </div>
            <div class="table-wrap">
              <table class="results-table">
                <thead>
                  <tr>
                    <th>Threads</th>
                    <th class="num">Measured S(n)</th>
                    <th class="num">Amdahl S(n)</th>
                    <th class="num">Delta</th>
                  </tr>
                </thead>
                <tbody>${rows}</tbody>
              </table>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function drawAmdahlChart() {
    if (typeof Chart === 'undefined' || !DATA) return;
    $('emptyAmdahl').classList.add('hidden');
    destroyChart('amdahl');

    const aC = DATA.amdahl.C;
    const aJ = DATA.amdahl.Java;
    const threadPoints = [1, 2, 4, 8, 16, 32, 64];
    if (!threadPoints.includes(projectedThreads)) {
      threadPoints.push(projectedThreads);
      threadPoints.sort((a, b) => a - b);
    }

    const datasets = [];
    if (aC) {
      datasets.push({
        label: `C (α=${(aC.alpha * 100).toFixed(1)}%, max ${aC.max_speedup.toFixed(1)}×)`,
        data: threadPoints.map((n) => amdahlSpeedup(aC.alpha, n)),
        borderColor: '#60a5fa',
        backgroundColor: 'rgba(96, 165, 250, 0.12)',
        pointRadius: threadPoints.map((n) => (n === projectedThreads ? 6 : 3)),
        borderWidth: 2.2,
        tension: 0.25,
      });
    }
    if (aJ) {
      datasets.push({
        label: `Java (α=${(aJ.alpha * 100).toFixed(1)}%, max ${aJ.max_speedup.toFixed(1)}×)`,
        data: threadPoints.map((n) => amdahlSpeedup(aJ.alpha, n)),
        borderColor: '#fbbf24',
        backgroundColor: 'rgba(251, 191, 36, 0.12)',
        pointRadius: threadPoints.map((n) => (n === projectedThreads ? 6 : 3)),
        borderWidth: 2.2,
        tension: 0.25,
      });
    }

    charts.amdahl = new Chart($('chAmdahl').getContext('2d'), {
      type: 'line',
      data: {
        labels: threadPoints.map((n) => `${n}T`),
        datasets,
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            position: 'top',
            align: 'end',
            labels: { boxWidth: 10, usePointStyle: true, pointStyle: 'circle', font: { size: 11 } },
          },
          tooltip: {
            backgroundColor: '#0f172a',
            borderColor: 'rgba(255,255,255,0.14)',
            borderWidth: 1,
            callbacks: {
              label: (ctx) => ` ${ctx.dataset.label}: ${ctx.parsed.y.toFixed(2)}×`,
            },
          },
        },
        scales: {
          x: {
            grid: { color: 'rgba(255,255,255,0.04)' },
            ticks: { font: { family: '"JetBrains Mono", monospace', size: 11 } },
          },
          y: {
            beginAtZero: true,
            grid: { color: 'rgba(255,255,255,0.06)' },
            ticks: {
              font: { family: '"JetBrains Mono", monospace', size: 11 },
              callback: (v) => `${v}×`,
            },
          },
        },
      },
    });
  }

  /* ============ Output Slide-Over Drawer ============ */
  function openDrawer(key) {
    if (!DATA || !DATA.results[key]) return;
    activeDrawerKey = key;
    const r = DATA.results[key];
    const m = DATA.metrics[key] || {};

    const badge = $('drawerBadge');
    badge.className = `lang-badge ${r.lang === 'C' ? 'c' : 'j'}`;
    badge.textContent = r.lang;
    $('drawerTitle').textContent = `${r.label} — Step-by-Step Output (N=${DATA.n.toLocaleString()})`;

    $('drawerStats').innerHTML = `
      <div class="drawer-stat"><span>Threads</span><span>${r.threads}</span></div>
      <div class="drawer-stat"><span>Avg Time</span><span>${r.time.toFixed(6)}s</span></div>
      <div class="drawer-stat"><span>Speedup</span><span>${m.speedup ? `${m.speedup.toFixed(2)}×` : 'Baseline'}</span></div>
      <div class="drawer-stat"><span>Primes Found</span><span>${r.count.toLocaleString()}</span></div>
    `;

    $('drawerBody').textContent = DATA.outputs[key] || '(no output)';
    $('drawerBackdrop').classList.add('open');
    $('closeDrawerBtn').focus();
  }

  function closeDrawer() {
    $('drawerBackdrop').classList.remove('open');
    activeDrawerKey = null;
  }

  $('closeDrawerBtn').addEventListener('click', closeDrawer);
  $('drawerBackdrop').addEventListener('click', (e) => {
    if (e.target === $('drawerBackdrop')) closeDrawer();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('drawerBackdrop').classList.contains('open')) {
      closeDrawer();
    }
  });
  $('copyDrawerBtn').addEventListener('click', () => {
    if (activeDrawerKey && DATA) {
      copyText(DATA.outputs[activeDrawerKey] || '', $('copyDrawerBtn'), 'Copy output');
    }
  });

  /* ============ Clipboard & CSV Export ============ */
  async function copyText(text, btnEl, defaultLabel) {
    try {
      await navigator.clipboard.writeText(text);
      btnEl.textContent = 'Copied ✓';
      window.setTimeout(() => {
        btnEl.textContent = defaultLabel;
      }, 1500);
    } catch {
      btnEl.textContent = 'Copy unavailable';
      window.setTimeout(() => {
        btnEl.textContent = defaultLabel;
      }, 1500);
    }
  }

  function exportCsv() {
    if (!DATA) return;
    let csv = 'Program,Language,Threads,N,AvgTime_s,Runs,PrimeCount,Speedup,Efficiency%\n';
    for (const r of Object.values(DATA.results)) {
      const m = DATA.metrics[r.key] || {};
      csv += `"${r.label}",${r.lang},${r.threads},${DATA.n},${r.time.toFixed(6)},"${r.times.join('; ')}",${r.count},${(m.speedup ?? 1).toFixed(3)},${(m.efficiency ?? 100).toFixed(2)}\n`;
    }
    for (const [lang, a] of Object.entries(DATA.amdahl)) {
      csv += `\nAmdahl (${lang}),alpha=${a.alpha.toFixed(4)},max_speedup=${a.max_speedup.toFixed(2)}x\n`;
      for (const [t, v] of Object.entries(a.theoretical)) {
        csv += `${lang},theoretical speedup with ${t} threads,${v.toFixed(3)}x\n`;
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `benchmark_N${DATA.n}_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.csv`;
    a.click();
  }

  // Load C & Java source files immediately for the Code Viewer tab
  loadSources();
})();
