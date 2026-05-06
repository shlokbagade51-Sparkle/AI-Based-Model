/* =====================================================================
   Impact Simulator — frontend controller
   ===================================================================== */

const state = {
  config: null,
  data: null,
  countries: [],
  shocks: [],
  country: "global",
  view: "line",
  axis: "score",
  hidden: new Set(),
  chart: null,
  pendingFetch: false,
  queuedFetch: false,
  debounceHandle: null,
  scenarios: [],
  warningsOpen: true,
  shockEnabled: false,
  shockKey: null,
  shockYear: 3,
};

const BUDGET_MAX = 700;
const RING_CIRC = 2 * Math.PI * 52;

const PRESETS = {
  status_quo:    { education:30, green_energy:25, healthcare:35, infrastructure:35, agriculture:40, technology:30, governance:35, social_welfare:35, trade_industry:40, climate_resilience:25 },
  green_push:    { education:45, green_energy:95, healthcare:50, infrastructure:70, agriculture:50, technology:60, governance:55, social_welfare:45, trade_industry:55, climate_resilience:90 },
  human_capital: { education:95, green_energy:40, healthcare:90, infrastructure:50, agriculture:50, technology:55, governance:60, social_welfare:90, trade_industry:50, climate_resilience:35 },
  industrial:    { education:55, green_energy:35, healthcare:45, infrastructure:95, agriculture:55, technology:85, governance:55, social_welfare:40, trade_industry:95, climate_resilience:30 },
  resilience:    { education:60, green_energy:70, healthcare:65, infrastructure:75, agriculture:80, technology:50, governance:70, social_welfare:60, trade_industry:50, climate_resilience:95 },
  all_in:        { education:90, green_energy:90, healthcare:90, infrastructure:90, agriculture:90, technology:90, governance:90, social_welfare:90, trade_industry:90, climate_resilience:90 },
};

/* ------------------------------------------------------------------ */
/* Chart.js plugin: vertical shock line                               */
/* ------------------------------------------------------------------ */
const shockLinePlugin = {
  id: "shockLine",
  afterDraw(chart) {
    if (!state.shockEnabled || !state.shockKey || !state.data?.shock) return;
    const shock = state.data.shock;
    if (!shock || shock.at === null) return;

    const { ctx, chartArea, scales } = chart;
    const xScale = scales.x;
    if (!xScale || !chartArea) return;

    const idx = shock.at;
    const totalPoints = state.data.years.length - 1;
    if (idx < 0 || idx > totalPoints) return;

    const x = xScale.getPixelForValue(state.data.years[idx]);
    if (x === undefined || isNaN(x)) return;

    ctx.save();

    ctx.fillStyle = "rgba(255,95,168,0.04)";
    ctx.fillRect(x, chartArea.top, chartArea.right - x, chartArea.bottom - chartArea.top);

    ctx.beginPath();
    ctx.moveTo(x, chartArea.top);
    ctx.lineTo(x, chartArea.bottom);
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = "rgba(255,95,168,0.8)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.setLineDash([]);
    const labelText = `${shock.icon} ${shock.year}`;
    ctx.font = "bold 11px 'JetBrains Mono', monospace";
    const tw = ctx.measureText(labelText).width;
    const lx = Math.min(x + 6, chartArea.right - tw - 4);
    ctx.fillStyle = "rgba(255,95,168,0.95)";
    ctx.fillText(labelText, lx, chartArea.top + 16);

    ctx.restore();
  },
};

Chart.register(shockLinePlugin);

/* ------------------------------------------------------------------ */
/* Boot                                                               */
/* ------------------------------------------------------------------ */
document.addEventListener("DOMContentLoaded", async () => {
  const [cfg] = await Promise.all([
    fetch("/api/config").then((r) => r.json()),
    fetch("/api/countries").then((r) => r.json()).then((c) => { state.countries = c; }),
    fetch("/api/shocks").then((r) => r.json()).then((s) => { state.shocks = s; }),
  ]);
  state.config = cfg;

  buildMetricCards();
  bindAll();
  await fetchSimulation();
});

function bindAll() {
  bindHorizon();
  bindCountry();
  bindDomainSliders();
  bindDomainSearch();
  bindPresets();
  bindViewToggle();
  bindAxisToggle();
  bindBudget();
  bindShock();
  bindAdvisor();
  bindSaveScenario();
  bindClearScenarios();
  bindChatbot();
  bindWarningsToggle();
}

/* ------------------------------------------------------------------ */
/* Metric cards                                                       */
/* ------------------------------------------------------------------ */
function buildMetricCards() {
  const grid = document.getElementById("metrics-grid");
  grid.innerHTML = "";
  state.config.metrics.forEach((m) => {
    const el = document.createElement("article");
    el.className = "metric";
    el.style.setProperty("--accent", m.color);
    el.dataset.key = m.key;
    el.innerHTML = `
      <span class="metric__label">${m.label}</span>
      <div class="metric__before">
        <span class="metric__before-val" data-role="before">—</span>
        <span class="metric__before-arrow">→</span>
      </div>
      <span class="metric__value" data-role="value">—</span>
      <div class="metric__sub">
        <span class="metric__delta" data-role="delta">—</span>
        <span class="metric__score" data-role="score">—</span>
      </div>
    `;
    grid.appendChild(el);
  });
}

function updateMetricCards(data) {
  state.config.metrics.forEach((m) => {
    const card = document.querySelector(`.metric[data-key="${m.key}"]`);
    if (!card) return;
    const proj = data.metrics[m.key];
    const sum = data.summary[m.key];

    card.querySelector('[data-role="before"]').textContent = formatValue(proj.baseline, m.unit);
    card.querySelector('[data-role="value"]').textContent = formatValue(sum.end, m.unit);

    const deltaEl = card.querySelector('[data-role="delta"]');
    const sign = sum.delta > 0 ? "+" : "";
    deltaEl.textContent = `Δ ${sign}${sum.delta.toFixed(2)}`;
    deltaEl.classList.remove("up", "down");
    if (sum.improvement_pct > 0.1) deltaEl.classList.add("up");
    else if (sum.improvement_pct < -0.1) deltaEl.classList.add("down");

    card.querySelector('[data-role="score"]').textContent = `score ${sum.final_score.toFixed(0)}/100`;
  });
}

function formatValue(v, unit) {
  if (unit === "%") return `${v.toFixed(2)}%`;
  if (unit === "/100" || unit === "x100") return v.toFixed(1);
  if (unit === "Gt") return `${v.toFixed(2)} Gt`;
  if (unit === "yrs") return `${v.toFixed(1)} yrs`;
  return `${v.toFixed(2)}`;
}

/* ------------------------------------------------------------------ */
/* Country                                                            */
/* ------------------------------------------------------------------ */
function bindCountry() {
  const sel = document.getElementById("country-select");
  sel.addEventListener("change", () => {
    state.country = sel.value;
    updateCountryDisplay();
    fetchSimulation();
  });
  document.getElementById("load-defaults-btn").addEventListener("click", () => {
    const c = state.countries.find((x) => x.key === state.country);
    if (!c) return;
    applyValues(c.domain_defaults);
    fetchSimulation();
  });
}

function updateCountryDisplay() {
  const c = state.countries.find((x) => x.key === state.country);
  if (!c) return;
  document.getElementById("country-display").textContent = `${c.flag} ${c.name}`;
}

/* ------------------------------------------------------------------ */
/* Horizon                                                            */
/* ------------------------------------------------------------------ */
function bindHorizon() {
  const num = document.getElementById("horizon");
  const range = document.getElementById("horizon-range");
  const sync = (src) => {
    const val = clamp(parseInt(src.value || "1", 10), state.config.horizon.min, state.config.horizon.max);
    num.value = val; range.value = val;
    document.getElementById("horizon-display").textContent = val;
    const shockRange = document.getElementById("shock-year-range");
    if (shockRange) {
      shockRange.max = Math.max(1, val - 1);
      if (parseInt(shockRange.value, 10) >= val) {
        shockRange.value = Math.max(1, val - 1);
        state.shockYear = parseInt(shockRange.value, 10);
        document.getElementById("shock-year-display").textContent = state.shockYear;
      }
    }
    debouncedFetch();
  };
  num.addEventListener("input", () => sync(num));
  num.addEventListener("change", () => sync(num));
  range.addEventListener("input", () => sync(range));
}

/* ------------------------------------------------------------------ */
/* Domain sliders + search                                            */
/* ------------------------------------------------------------------ */
function bindDomainSliders() {
  state.config.domains.forEach((d) => {
    const slider = document.getElementById(d.key);
    const valEl = document.getElementById(`${d.key}-value`);
    if (!slider) return;
    slider.addEventListener("input", () => {
      if (valEl) valEl.textContent = slider.value;
      updateBudgetBar();
      debouncedFetch();
    });
  });
}

function bindDomainSearch() {
  const input = document.getElementById("domain-search");
  input.addEventListener("input", () => {
    const q = input.value.toLowerCase().trim();
    document.querySelectorAll(".slider-row").forEach((row) => {
      const label = row.dataset.label || "";
      row.style.display = !q || label.includes(q) ? "" : "none";
    });
  });
}

/* ------------------------------------------------------------------ */
/* Presets                                                            */
/* ------------------------------------------------------------------ */
function bindPresets() {
  document.querySelectorAll(".preset").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.preset;
      if (key === "reset") applyValues(uniformValues(50));
      else if (key === "randomize") applyValues(randomValues());
      else if (PRESETS[key]) applyValues(PRESETS[key]);
      updateBudgetBar();
      fetchSimulation();
    });
  });
}

/* ------------------------------------------------------------------ */
/* View / axis toggles                                                */
/* ------------------------------------------------------------------ */
function bindViewToggle() {
  document.querySelectorAll(".seg__btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".seg__btn").forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      state.view = btn.dataset.view;
      renderChart(); updateChartHint();
    });
  });
}

function bindAxisToggle() {
  document.querySelectorAll(".chip[data-axis]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".chip[data-axis]").forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      state.axis = btn.dataset.axis;
      renderChart(); updateChartHint();
    });
  });
}

/* ------------------------------------------------------------------ */
/* Budget                                                             */
/* ------------------------------------------------------------------ */
function bindBudget() {
  const toggle = document.getElementById("budget-toggle");
  const bar = document.getElementById("budget-bar");
  toggle.addEventListener("change", () => {
    bar.style.display = toggle.checked ? "" : "none";
    if (toggle.checked) updateBudgetBar();
  });
}

function updateBudgetBar() {
  const toggle = document.getElementById("budget-toggle");
  if (!toggle.checked) return;
  const used = state.config.domains.reduce((sum, d) => {
    const s = document.getElementById(d.key);
    return sum + (s ? parseInt(s.value, 10) : 50);
  }, 0);
  const pct = Math.min((used / BUDGET_MAX) * 100, 100);
  document.getElementById("budget-used").textContent = used;
  const fill = document.getElementById("budget-fill");
  fill.style.width = `${pct}%`;
  fill.style.background = used > BUDGET_MAX + 200 ? "#fb7185" : used > BUDGET_MAX ? "#ffd166" : "#39ff8a";
  const hint = document.getElementById("budget-hint");
  if (used > BUDGET_MAX + 200) hint.textContent = `⚠ ${used - BUDGET_MAX} pts over budget — significant fiscal stretch.`;
  else if (used > BUDGET_MAX) hint.textContent = `${used - BUDGET_MAX} pts over the 700-pt guideline.`;
  else hint.textContent = `${BUDGET_MAX - used} pts remaining within budget.`;
}

/* ------------------------------------------------------------------ */
/* SHOCK EVENTS                                                        */
/* ------------------------------------------------------------------ */
function bindShock() {
  const toggle = document.getElementById("shock-toggle");
  const config = document.getElementById("shock-config");
  const container = document.getElementById("shock-types");

  state.shocks.forEach((s) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "shock-type-btn";
    btn.dataset.key = s.key;
    btn.innerHTML = `
      <span class="shock-type-btn__icon">${s.icon}</span>
      <span class="shock-type-btn__label">${s.label}</span>
    `;
    btn.addEventListener("click", () => {
      document.querySelectorAll(".shock-type-btn").forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      state.shockKey = s.key;
      highlightRecoveryDomains(s.recovery_domains);
      debouncedFetch();
    });
    container.appendChild(btn);
  });

  if (state.shocks.length > 0) {
    state.shockKey = state.shocks[0].key;
  }

  toggle.addEventListener("change", () => {
    state.shockEnabled = toggle.checked;
    config.style.display = toggle.checked ? "" : "none";
    if (toggle.checked) {
      const firstBtn = container.querySelector(".shock-type-btn");
      if (firstBtn && !container.querySelector(".is-active")) {
        firstBtn.classList.add("is-active");
      }
      highlightRecoveryDomains(
        state.shocks.find((s) => s.key === state.shockKey)?.recovery_domains || []
      );
    } else {
      clearRecoveryHighlights();
    }
    fetchSimulation();
  });

  const yearRange = document.getElementById("shock-year-range");
  const yearDisplay = document.getElementById("shock-year-display");
  yearRange.addEventListener("input", () => {
    state.shockYear = parseInt(yearRange.value, 10);
    yearDisplay.textContent = state.shockYear;
    debouncedFetch();
  });
}

function highlightRecoveryDomains(domains) {
  clearRecoveryHighlights();
  if (!domains) return;
  domains.forEach((d) => {
    const row = document.querySelector(`.slider-row[data-domain="${d}"]`);
    if (row) row.classList.add("is-recovery");
  });
}

function clearRecoveryHighlights() {
  document.querySelectorAll(".slider-row.is-recovery").forEach((r) => r.classList.remove("is-recovery"));
}

/* ------------------------------------------------------------------ */
/* Shock Banner                                                        */
/* ------------------------------------------------------------------ */
function renderShockBanner(shock) {
  const banner = document.getElementById("shock-banner");
  if (!state.shockEnabled || !shock) {
    banner.style.display = "none";
    return;
  }
  banner.style.display = "";
  banner.style.borderColor = `${shock.color}55`;

  document.getElementById("shock-banner-icon").textContent = shock.icon;
  document.getElementById("shock-banner-name").textContent = shock.label;
  document.getElementById("shock-banner-desc").textContent = shock.description;
  document.getElementById("shock-banner-year").textContent = `Strikes ${shock.year} (yr +${shock.at})`;

  const rr = shock.recovery_rating;
  const recEl = document.getElementById("shock-banner-recovery");
  recEl.textContent = `Recovery: ${rr.label}`;
  recEl.className = `shock-banner__recovery ${rr.label.toLowerCase()}`;
  document.getElementById("shock-banner-pct").textContent = rr.detail;

  const hits = document.getElementById("shock-hits");
  hits.innerHTML = "";
  shock.top_hit_metrics.forEach((h) => {
    const li = document.createElement("li");
    li.className = "shock-hit";
    const sign = h.delta > 0 ? "+" : "";
    li.innerHTML = `${escapeHtml(h.metric)} <span class="shock-hit__arrow">→</span> ${sign}${h.delta.toFixed(1)}`;
    hits.appendChild(li);
  });
}

/* ------------------------------------------------------------------ */
/* Warnings                                                           */
/* ------------------------------------------------------------------ */
function bindWarningsToggle() {
  document.getElementById("warnings-toggle").addEventListener("click", () => {
    const list = document.getElementById("warnings-list");
    state.warningsOpen = !state.warningsOpen;
    list.style.display = state.warningsOpen ? "" : "none";
    document.getElementById("warnings-toggle").textContent = state.warningsOpen ? "Hide" : "Show";
  });
}

function renderWarnings(warnings) {
  const wrap = document.getElementById("warnings-wrap");
  const list = document.getElementById("warnings-list");
  if (!warnings || warnings.length === 0) { wrap.style.display = "none"; return; }
  wrap.style.display = "";
  document.getElementById("warnings-count").textContent = warnings.length;
  list.innerHTML = "";
  warnings.forEach((w) => {
    const li = document.createElement("li");
    li.className = `warning-item ${w.level}`;
    li.innerHTML = `<span class="warning-dot"></span><span>${escapeHtml(w.text)}</span>`;
    list.appendChild(li);
  });
}

/* ------------------------------------------------------------------ */
/* AI Advisor                                                         */
/* ------------------------------------------------------------------ */
function bindAdvisor() {
  document.getElementById("advisor-btn").addEventListener("click", () => {
    if (!state.data || !state.data.suggestions) return;
    renderAdvisor(state.data.suggestions);
  });
}

function renderAdvisor(suggestions) {
  const out = document.getElementById("advisor-output");
  if (!suggestions || suggestions.length === 0) {
    out.innerHTML = `<p class="advisor-placeholder" style="color:var(--green)">Your current configuration looks well-balanced. Try adjusting sliders to explore trade-offs.</p>`;
    return;
  }
  out.innerHTML = "";
  const ul = document.createElement("ul");
  ul.className = "advisor-list";
  suggestions.forEach((s, i) => {
    const li = document.createElement("li");
    const isShock = s.metric && s.metric.includes("Recovery");
    li.className = `advisor-item${isShock ? " advisor-item--shock" : ""}`;
    li.innerHTML = `
      <span class="advisor-item__num">${i + 1}</span>
      <div>
        <div class="advisor-item__action">
          Raise <strong>${escapeHtml(s.domain_label)}</strong> ${s.current} → ${s.suggested}
        </div>
        <div class="advisor-item__impact">${escapeHtml(s.impact)}</div>
        <div class="advisor-item__domain">Affects: ${escapeHtml(s.metric)}</div>
      </div>
    `;
    ul.appendChild(li);
  });
  out.appendChild(ul);
}

/* ------------------------------------------------------------------ */
/* Impact Stories                                                     */
/* ------------------------------------------------------------------ */
function renderStories(stories) {
  const card = document.getElementById("stories-card");
  const list = document.getElementById("stories-list");
  if (!stories || stories.length === 0) { card.style.display = "none"; return; }
  card.style.display = "";
  list.innerHTML = "";
  stories.forEach((s) => {
    const li = document.createElement("li");
    li.className = "story-item";
    li.innerHTML = `<span class="story-quote">"</span><p class="story-text">${escapeHtml(s)}</p>`;
    list.appendChild(li);
  });
}

/* ------------------------------------------------------------------ */
/* Scenario comparison                                                */
/* ------------------------------------------------------------------ */
function bindSaveScenario() {
  document.getElementById("save-scenario-btn").addEventListener("click", () => {
    if (!state.data) return;
    if (state.scenarios.length >= 3) { alert("Max 3 scenarios. Clear one to continue."); return; }
    const label = prompt("Name this scenario:", `Scenario ${state.scenarios.length + 1}`);
    if (!label) return;
    const shockLabel = state.shockEnabled && state.data.shock ? ` [${state.data.shock.icon}${state.data.shock.label}]` : "";
    state.scenarios.push({ name: label + shockLabel, data: JSON.parse(JSON.stringify(state.data)) });
    renderCompareTable();
  });
}

function bindClearScenarios() {
  document.getElementById("clear-scenarios-btn").addEventListener("click", () => {
    state.scenarios = [];
    document.getElementById("compare-card").style.display = "none";
  });
}

function deleteScenario(idx) {
  state.scenarios.splice(idx, 1);
  renderCompareTable();
}

function renderCompareTable() {
  const card = document.getElementById("compare-card");
  if (state.scenarios.length === 0) { card.style.display = "none"; return; }
  card.style.display = "";
  const tbl = document.getElementById("compare-table");
  tbl.innerHTML = "";

  const hdr = document.createElement("tr");
  hdr.innerHTML = `<th>Metric</th><th>Baseline</th>`;
  state.scenarios.forEach((sc, i) => {
    const th = document.createElement("th");
    th.className = "scenario-head";
    th.innerHTML = `${escapeHtml(sc.name)} <button onclick="deleteScenario(${i})" title="Remove">✕</button>`;
    hdr.appendChild(th);
  });
  tbl.appendChild(hdr);

  state.config.metrics.forEach((m) => {
    const row = document.createElement("tr");
    const baseVal = state.scenarios[0].data.summary[m.key].start;
    row.innerHTML = `<td class="metric-name">${m.label}</td><td class="baseline-val">${formatValue(baseVal, m.unit)}</td>`;
    state.scenarios.forEach((sc) => {
      const sum = sc.data.summary[m.key];
      const cls = sum.improvement_pct > 0.1 ? "better" : sum.improvement_pct < -0.1 ? "worse" : "";
      const td = document.createElement("td");
      td.className = cls;
      td.textContent = formatValue(sum.end, m.unit);
      row.appendChild(td);
    });
    tbl.appendChild(row);
  });

  const scoreRow = document.createElement("tr");
  scoreRow.innerHTML = `<td class="metric-name" style="font-weight:600;color:var(--text-0)">Composite Score</td><td class="baseline-val">—</td>`;
  state.scenarios.forEach((sc) => {
    const td = document.createElement("td");
    td.style.fontWeight = "700";
    const s = sc.data.overall_score;
    td.style.color = s >= 70 ? "var(--green)" : s >= 50 ? "var(--blue)" : "var(--magenta)";
    td.textContent = `${s}/100`;
    scoreRow.appendChild(td);
  });
  tbl.appendChild(scoreRow);
}

/* ------------------------------------------------------------------ */
/* Fetch & apply                                                      */
/* ------------------------------------------------------------------ */
function debouncedFetch() {
  clearTimeout(state.debounceHandle);
  state.debounceHandle = setTimeout(fetchSimulation, 90);
}

async function fetchSimulation() {
  if (state.pendingFetch) { state.queuedFetch = true; return; }
  state.pendingFetch = true;
  try {
    const params = new URLSearchParams();
    state.config.domains.forEach((d) => {
      const slider = document.getElementById(d.key);
      params.set(d.key, slider ? slider.value : 50);
    });
    params.set("horizon", document.getElementById("horizon").value);
    params.set("country", state.country);
    if (state.shockEnabled && state.shockKey) {
      params.set("shock", state.shockKey);
      params.set("shock_at", state.shockYear);
    }
    const res = await fetch(`/api/simulate?${params.toString()}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.data = await res.json();
    applyResults(state.data);
  } catch (err) {
    console.error(err);
  } finally {
    state.pendingFetch = false;
    if (state.queuedFetch) { state.queuedFetch = false; fetchSimulation(); }
  }
}

function applyResults(data) {
  document.getElementById("horizon-display").textContent = data.horizon;
  document.getElementById("overall-window").textContent =
    `${data.years[0]} — ${data.years[data.years.length - 1]}`;

  updateCountryDisplay();
  updateMetricCards(data);
  updateOverall(data.overall_score);
  renderShockBanner(data.shock);
  renderWarnings(data.warnings);
  renderSynergies(data.synergies);
  renderStories(data.stories);
  renderChart();
  renderLegend();
}

function updateOverall(score) {
  document.getElementById("overall-score").textContent = score.toFixed(0);
  const arc = document.getElementById("overall-arc");
  const pct = clamp(score, 0, 100) / 100;
  arc.style.strokeDasharray = `${RING_CIRC}`;
  arc.style.strokeDashoffset = `${RING_CIRC * (1 - pct)}`;
  arc.style.stroke = score >= 75 ? "#39ff8a" : score >= 55 ? "#4ad6ff" : score >= 35 ? "#ffd166" : "#fb7185";
}

/* ------------------------------------------------------------------ */
/* Chart                                                              */
/* ------------------------------------------------------------------ */
function visibleMetrics() {
  return state.config.metrics.filter((m) => !state.hidden.has(m.key));
}

function renderChart() {
  if (!state.data) return;
  const ctx = document.getElementById("chart").getContext("2d");
  if (state.chart) { state.chart.destroy(); state.chart = null; }
  if (state.view === "line") renderLineChart(ctx);
  else if (state.view === "bar") renderBarChart(ctx);
  else renderPieChart(ctx);
}

function updateChartHint() {
  const title = document.getElementById("chart-title");
  const hint = document.getElementById("chart-hint");
  const isPie = state.view === "pie";
  document.querySelectorAll(".chip[data-axis]").forEach((b) => {
    b.disabled = isPie; b.style.opacity = isPie ? .4 : 1;
  });
  const shockNote = state.shockEnabled && state.shockKey ? " Dashed line marks shock event." : "";
  if (state.view === "line") {
    title.textContent = "Trajectory across the horizon";
    hint.textContent = (state.axis === "score"
      ? "Normalized 0–100 outlook score per metric (higher = better)."
      : "Raw projected values per year.") + shockNote;
  } else if (state.view === "bar") {
    title.textContent = `Final-year snapshot (${lastYear()})`;
    hint.textContent = (state.axis === "score" ? "Final-year outlook score per metric." : "Final-year raw values.") + shockNote;
  } else {
    title.textContent = `Metric share at ${lastYear()}`;
    hint.textContent = "Each slice shows a metric's outlook score as a share of total composite outlook.";
  }
}

function lastYear() {
  return state.data ? state.data.years[state.data.years.length - 1] : "";
}

function renderLineChart(ctx) {
  const datasets = visibleMetrics().map((m) => {
    const s = state.data.metrics[m.key];
    return {
      label: m.label, data: state.axis === "score" ? s.scores : s.data,
      borderColor: m.color, backgroundColor: hexToRgba(m.color, .07),
      pointBackgroundColor: m.color, pointBorderColor: "#0c1016",
      pointRadius: 2, pointHoverRadius: 5, borderWidth: 2, tension: .32, fill: false,
    };
  });
  state.chart = new Chart(ctx, {
    type: "line",
    data: { labels: state.data.years, datasets },
    options: baseChartOptions({
      yMin: state.axis === "score" ? 0 : undefined,
      yMax: state.axis === "score" ? 100 : undefined,
    }),
  });
  updateChartHint();
}

function renderBarChart(ctx) {
  const metrics = visibleMetrics();
  const values = metrics.map((m) => {
    const s = state.data.metrics[m.key];
    return state.axis === "score" ? s.scores[s.scores.length - 1] : s.data[s.data.length - 1];
  });
  state.chart = new Chart(ctx, {
    type: "bar",
    data: {
      labels: metrics.map((m) => m.label),
      datasets: [{
        label: state.axis === "score" ? "Outlook score" : "Final value",
        data: values,
        backgroundColor: metrics.map((m) => hexToRgba(m.color, .55)),
        borderColor: metrics.map((m) => m.color),
        borderWidth: 1.5, borderRadius: 8, maxBarThickness: 48,
      }],
    },
    options: baseChartOptions({
      yMin: state.axis === "score" ? 0 : undefined,
      yMax: state.axis === "score" ? 100 : undefined,
      tickRotate: true,
    }),
  });
  updateChartHint();
}

function renderPieChart(ctx) {
  const metrics = visibleMetrics();
  const values = metrics.map((m) => {
    const s = state.data.metrics[m.key];
    return s.scores[s.scores.length - 1];
  });
  state.chart = new Chart(ctx, {
    type: "doughnut",
    data: {
      labels: metrics.map((m) => m.label),
      datasets: [{ data: values, backgroundColor: metrics.map((m) => hexToRgba(m.color, .85)), borderColor: "#0b0e14", borderWidth: 2, hoverOffset: 8 }],
    },
    options: {
      responsive: true, maintainAspectRatio: false, cutout: "60%",
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: "rgba(7,9,13,.96)", borderColor: "rgba(255,255,255,.08)", borderWidth: 1,
          titleColor: "#f3f5f9", bodyColor: "#c2c8d4", padding: 12,
          callbacks: {
            label: (ctx) => {
              const total = ctx.dataset.data.reduce((a, b) => a + b, 0);
              const pct = total ? ((ctx.parsed / total) * 100).toFixed(1) : "0";
              return `${ctx.label}: ${ctx.parsed.toFixed(1)} (${pct}%)`;
            },
          },
        },
      },
    },
  });
  updateChartHint();
}

function baseChartOptions({ yMin, yMax, tickRotate } = {}) {
  return {
    responsive: true, maintainAspectRatio: false,
    animation: { duration: 400, easing: "easeOutQuart" },
    interaction: { mode: "index", intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: "rgba(7,9,13,.96)", borderColor: "rgba(255,255,255,.08)", borderWidth: 1,
        titleColor: "#f3f5f9", bodyColor: "#c2c8d4", padding: 12,
        titleFont: { family: "JetBrains Mono", size: 11 },
        bodyFont: { family: "Inter", size: 13 },
        callbacks: {
          label: (ctx) => {
            const v = ctx.parsed.y ?? ctx.parsed;
            return `${ctx.dataset.label || ctx.label}: ${typeof v === "number" ? v.toFixed(2) : v}`;
          },
          afterBody: (items) => {
            if (state.shockEnabled && state.data?.shock) {
              const shock = state.data.shock;
              const yr = state.data.years[items[0]?.dataIndex];
              if (yr === shock.year) return [`⚡ ${shock.label} strikes here`];
            }
            return [];
          },
        },
      },
    },
    scales: {
      x: {
        ticks: { color: "#8b91a0", font: { family: "JetBrains Mono", size: 11 }, maxRotation: tickRotate ? 35 : 0, autoSkip: true },
        grid: { color: "rgba(255,255,255,.04)" }, border: { color: "rgba(255,255,255,.08)" },
      },
      y: {
        min: yMin, max: yMax,
        ticks: { color: "#8b91a0", font: { family: "JetBrains Mono", size: 11 } },
        grid: { color: "rgba(255,255,255,.04)" }, border: { color: "rgba(255,255,255,.08)" },
      },
    },
  };
}

/* ------------------------------------------------------------------ */
/* Legend                                                             */
/* ------------------------------------------------------------------ */
function renderLegend() {
  const wrap = document.getElementById("legend");
  wrap.innerHTML = "";
  state.config.metrics.forEach((m) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "legend__item" + (state.hidden.has(m.key) ? " is-off" : "");
    btn.style.setProperty("--swatch", m.color);
    btn.innerHTML = `<span class="legend__swatch"></span>${m.label}`;
    btn.addEventListener("click", () => {
      state.hidden.has(m.key) ? state.hidden.delete(m.key) : state.hidden.add(m.key);
      renderLegend(); renderChart();
    });
    wrap.appendChild(btn);
  });
}

/* ------------------------------------------------------------------ */
/* Synergies                                                          */
/* ------------------------------------------------------------------ */
function renderSynergies(list) {
  const ul = document.getElementById("synergies");
  if (!list || list.length === 0) {
    ul.innerHTML = `<li class="synergies__empty">Increase complementary domain pairs to activate synergies.</li>`;
    return;
  }
  ul.innerHTML = "";
  list.forEach((s) => {
    const li = document.createElement("li");
    li.className = "synergy";
    li.innerHTML = `
      <div class="synergy__head">
        <span class="synergy__title">${escapeHtml(s.label)}</span>
        <span class="synergy__pct">${s.strength_pct.toFixed(0)}%</span>
      </div>
      <span class="synergy__pair">${escapeHtml(s.domains[0])} × ${escapeHtml(s.domains[1])}</span>
      <span class="synergy__metric">→ ${escapeHtml(s.metric_label)}</span>
      <div class="synergy__bar"><div class="synergy__bar-fill" style="width:${Math.min(100,s.strength_pct)}%"></div></div>
    `;
    ul.appendChild(li);
  });
}

/* ------------------------------------------------------------------ */
/* Chatbot (rule-based)                                               */
/* ------------------------------------------------------------------ */
const DOMAIN_EXPLAIN = {
  education: "Education Investment drives Literacy Rate, reduces Poverty, and powers the Innovation Index long-term. It compounds strongly with Technology (talent + tooling) and Healthcare (health literacy).",
  green_energy: "Green Energy Transition is the primary lever for reducing Carbon Emissions. It pairs with Infrastructure to unlock the 'Clean Grid Build-out' synergy.",
  healthcare: "Healthcare Funding raises Life Expectancy and reduces Inequality. Combined with Education it creates the 'Health Literacy' synergy. It's a key recovery domain after a Pandemic shock.",
  infrastructure: "Infrastructure investment improves Infrastructure Quality and GDP Growth. It synergises with Trade & Industry for supply-chain uplift. Key recovery domain for Conflict and Climate Disaster shocks.",
  agriculture: "Agriculture & Food directly drives Food Security. It works with Technology (AgriTech yields) and Climate Resilience (climate-proof yields). Critical recovery domain for Climate Disaster.",
  technology: "Tech & Innovation raises the Innovation Index and GDP Growth. It has the most synergies — with Agriculture, Education, and Healthcare. Also helps recovery from Economic Crash.",
  governance: "Governance & Anti-Corruption is a systemic multiplier. Even modest increases improve effectiveness of every other policy. Key recovery domain for Banking Crisis and Conflict.",
  social_welfare: "Social Welfare reduces Inequality and Poverty Rate. It synergises with Healthcare (Universal Safety Net) and Governance (Effective Redistribution). Critical for Pandemic and Crash recovery.",
  trade_industry: "Trade & Industry grows GDP and reduces Unemployment. It pairs with Infrastructure for supply-chain uplift and with Education to match skills to jobs. Top recovery domain for Economic Crash.",
  climate_resilience: "Climate Resilience protects Agriculture from extreme weather and pairs with Green Energy to accelerate emissions reduction. The top recovery domain for Climate Disaster shock.",
};

const METRIC_EXPLAIN = {
  poverty_rate: "Poverty Rate (%) — lower is better. Tracks the share of population below a national poverty line. Key drivers: Social Welfare, Education, Healthcare, Trade.",
  carbon_emissions: "Carbon Emissions (Gt CO₂) — lower is better. Measures annual greenhouse-gas output. Primary driver: Green Energy (weight 1.6).",
  literacy_rate: "Literacy Rate (%) — higher is better. Primary driver: Education (weight 1.8). Compound gains with Technology.",
  life_expectancy: "Life Expectancy (years) — higher is better. Primary driver: Healthcare (weight 1.5). A Pandemic shock directly hits this metric (-3.5 yrs).",
  gdp_growth: "GDP Growth (%) — higher is better. Key drivers: Trade, Infrastructure, Technology. Economic Crash is the hardest shock on this metric.",
  food_security: "Food Security Index (0–100) — higher is better. Primary driver: Agriculture (weight 1.6). Climate Disaster hits this metric the hardest (-22 points).",
  unemployment: "Unemployment (%) — lower is better. Key drivers: Trade & Industry, Education, Infrastructure. Conflict and Pandemic both spike unemployment.",
  inequality_index: "Inequality Index (Gini x100) — lower is better. Key drivers: Social Welfare, Governance. Banking Crisis causes the largest inequality spike.",
  infrastructure_quality: "Infrastructure Quality (0–100) — higher is better. Primary driver: Infrastructure domain (weight 1.7). Conflict hits this the hardest (-20 points).",
  innovation_index: "Innovation Index (0–100) — higher is better. Primary drivers: Technology (1.7), Education (1.1). All major shocks damage this metric.",
};

const SHOCK_EXPLAIN = {
  pandemic: "A Pandemic hits Life Expectancy (-3.5 yrs), Unemployment (+8.5%), Food Security (-12), GDP (-3.8%), and Poverty (+7%). Recovery is fastest with high Healthcare, Social Welfare, Technology, and Governance investment.",
  economic_crash: "An Economic Crash devastates GDP (-5.5%), Unemployment (+10%), Inequality (+8.5), and Innovation (-9%). Recovery requires strong Trade, Governance, Infrastructure, and Education.",
  climate_disaster: "A Climate Disaster hammers Food Security (-22 pts), Infrastructure Quality (-12), Poverty (+10%), and Emissions (+3.5 Gt). Recovery domains: Climate Resilience, Agriculture, Infrastructure, Green Energy.",
  financial_crisis: "A Banking Crisis tanks GDP (-4.2%), spikes Inequality (+9.5), and crushes Innovation (-7%). Recovery domains: Governance, Trade, Education, Social Welfare.",
  conflict: "Armed Conflict is the most destructive shock: Infrastructure -20 pts, Poverty +13%, Life Expectancy -5.5 yrs, GDP -6.5%, Unemployment +11%. Recovery is slowest and requires Governance, Infrastructure, Healthcare.",
};

const IMPROVE_TIPS = {
  poverty: "Raise Social Welfare (weight 1.4) and Education (1.3). The 'Generational mobility' synergy (Education x Social Welfare) is very powerful for sustained poverty reduction.",
  carbon: "Raise Green Energy (weight 1.6). The 'Clean Grid Build-out' synergy (Green Energy x Infrastructure) is the fastest lever.",
  literacy: "Education is the dominant driver (weight 1.8). Combine with Technology for wider digital access.",
  life: "Raise Healthcare (1.5). The 'Health Literacy' synergy (Education x Healthcare) adds a further compound boost.",
  gdp: "Raise Technology and Trade & Industry (both weight 1.0). Infrastructure x Trade unlocks 'Supply-chain uplift'.",
  food: "Raise Agriculture (1.6). Technology x Agriculture unlocks 'AgriTech yields'; Climate Resilience x Agriculture gives 'Climate-proof yields'.",
  unemployment: "Raise Trade & Industry (1.1). Combine with Education to activate 'Skills match the job market' synergy.",
  inequality: "Raise Social Welfare (1.3) and Governance (1.0). Healthcare x Social Welfare unlocks 'Universal Safety Net'.",
  infrastructure: "The Infrastructure domain has weight 1.7 — it's the single biggest lever for this metric.",
  innovation: "Raise Technology (1.7) and Education (1.1). Education x Technology activates 'Talent meets tooling', the strongest synergy in the model.",
};

function chatbotRespond(msg) {
  const q = msg.toLowerCase();

  for (const [key, text] of Object.entries(SHOCK_EXPLAIN)) {
    if (q.includes(key.replace("_", " ")) || (key === "economic_crash" && q.includes("crash")) || (key === "financial_crisis" && q.includes("banking")) || (key === "climate_disaster" && (q.includes("climate") || q.includes("flood") || q.includes("disaster"))) || (key === "conflict" && (q.includes("war") || q.includes("conflict")))) {
      return text;
    }
  }
  if (q.includes("shock") || q.includes("crisis") || q.includes("disaster")) {
    if (state.shockEnabled && state.data?.shock) {
      const sh = state.data.shock;
      return `Active shock: ${sh.icon} ${sh.label} — strikes year ${sh.year}. Recovery rating: ${sh.recovery_rating.label} (${sh.recovery_rating.pct}%). ${sh.recovery_rating.detail}`;
    }
    return "Enable Shock Events in the sidebar to simulate a crisis mid-projection. Choose from Pandemic, Economic Crash, Climate Disaster, Banking Crisis, or Armed Conflict. Each applies an immediate jolt and then enters a recovery phase — the strength of which depends on your recovery-domain investments.";
  }

  for (const [key, text] of Object.entries(DOMAIN_EXPLAIN)) {
    const label = (state.config?.domains.find((d) => d.key === key)?.label || key).toLowerCase();
    if (q.includes(label) || q.includes(key.replace(/_/g, " "))) return text;
  }

  for (const [key, text] of Object.entries(METRIC_EXPLAIN)) {
    const label = (state.config?.metrics.find((m) => m.key === key)?.label || key).toLowerCase();
    if (q.includes(label.split(" ")[0]) || q.includes(key.replace(/_/g, " "))) return text;
  }

  for (const [kw, tip] of Object.entries(IMPROVE_TIPS)) {
    if (q.includes(kw)) return `To improve ${kw}: ${tip}`;
  }

  if ((q.includes("current") || q.includes("result") || q.includes("score") || q.includes("now")) && state.data) {
    const s = state.data.overall_score;
    const entries = Object.entries(state.data.summary);
    const top = entries.sort((a, b) => b[1].final_score - a[1].final_score)[0];
    const bot = entries.sort((a, b) => a[1].final_score - b[1].final_score)[0];
    return `Composite outlook: ${s}/100. Strongest: ${top[0].replace(/_/g," ")} (${top[1].final_score.toFixed(0)}/100). Weakest: ${bot[0].replace(/_/g," ")} (${bot[1].final_score.toFixed(0)}/100).`;
  }

  if (q.includes("synerg")) return "Synergies activate when two related domains both have high investment, multiplying their combined effect. Example: Education x Technology -> 'Talent meets tooling' boosts the Innovation Index. Check the Synergies panel.";

  if (q.includes("how") && (q.includes("work") || q.includes("model") || q.includes("simulate"))) {
    return "The simulator takes 10 policy domain sliders (0-100), runs them through a weighted non-linear model per metric with country-specific baselines, applies 15 cross-domain synergy multipliers, and projects N years forward with diminishing-returns math. Shock Events add a one-time jolt at a chosen year, then recovery momentum based on your policy mix.";
  }

  if (q.includes("recover")) return "Recovery speed after a shock depends on how heavily you invest in the shock's recovery domains. Each shock type has 4 key domains — e.g. Pandemic -> Healthcare, Social Welfare, Technology, Governance. The highlighted sliders (pink) show which domains to boost.";

  if (q.match(/^(hi|hello|hey|yo)/)) return "Hello! I can explain any domain, metric, or shock event — or how to improve a specific outcome. What would you like to know?";

  if (q.includes("country") || q.includes("baseline")) {
    const c = state.countries.find((x) => x.key === state.country);
    return `Currently simulating ${c ? c.name : "Global Average"}. Each country has unique real-world baselines for all 10 metrics. Use the Country selector to switch, and 'Load country policy defaults' to apply its typical investment levels.`;
  }

  return "I can answer: domain explanations, metric definitions, how to improve outcomes, shock event details, current results, synergies, or how the model works. Try asking about a specific shock like 'what does a pandemic do?' or a metric like 'explain inequality'.";
}

function bindChatbot() {
  const trigger = document.getElementById("chatbot-trigger");
  const panel = document.getElementById("chatbot-panel");
  const closeBtn = document.getElementById("chatbot-close");
  const input = document.getElementById("chatbot-input");
  const sendBtn = document.getElementById("chatbot-send");

  panel.style.display = "none";
  trigger.addEventListener("click", () => { panel.style.display = panel.style.display === "none" ? "" : "none"; });
  closeBtn.addEventListener("click", () => { panel.style.display = "none"; });

  const send = () => {
    const text = input.value.trim();
    if (!text) return;
    appendMsg(text, "user");
    input.value = "";
    setTimeout(() => appendMsg(chatbotRespond(text), "bot"), 160);
  };
  sendBtn.addEventListener("click", send);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") send(); });
}

function appendMsg(text, who) {
  const msgs = document.getElementById("chatbot-messages");
  const div = document.createElement("div");
  div.className = `chat-msg chat-msg--${who}`;
  div.textContent = text;
  msgs.appendChild(div);
  msgs.scrollTop = msgs.scrollHeight;
}

/* ------------------------------------------------------------------ */
/* Utils                                                              */
/* ------------------------------------------------------------------ */
function applyValues(map) {
  Object.entries(map).forEach(([k, v]) => {
    const slider = document.getElementById(k);
    const valEl = document.getElementById(`${k}-value`);
    if (!slider) return;
    slider.value = v;
    if (valEl) valEl.textContent = String(v);
  });
}

function uniformValues(v) {
  const out = {};
  state.config.domains.forEach((d) => (out[d.key] = v));
  return out;
}

function randomValues() {
  const out = {};
  state.config.domains.forEach((d) => { out[d.key] = Math.round(15 + Math.random() * 75); });
  return out;
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, isNaN(v) ? lo : v)); }

function hexToRgba(hex, alpha) {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );
}