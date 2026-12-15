// Loads the data, tracks each chart's step, and handles the story tabs.
import { loadAll, tornadoRows, hurricaneText } from "./data.js";
import { countChart, pctChart } from "./charts.js";
import { swapAnimated } from "./morph.js";
import { showCallouts, redrawCallouts } from "./callouts.js";
import { loadQ2, createQ2 } from "./q2.js";
import { loadQ3, createQ3 } from "./q3.js";
import { loadStudies, createQ4Chart } from "./q4.js";

// Pin a chart centred in the window (narrow screens pin it to the top, see style.css).
function centrePinned(el) {
  const graphic = el.closest(".scrolly-graphic");
  graphic.style.top = window.innerWidth > 900
    ? `${Math.max(8, (window.innerHeight - graphic.offsetHeight) / 2)}px` : "";
}

// ---- Q1 charts: Plot charts redrawn per step, animated with morph.js ----
function plotChart(el, build) {
  let step = 1;
  let data = null;
  let focus = [], shownFocus = [];
  const spotlight = (keys) => el.querySelectorAll(".chart-row").forEach((row) =>
    row.classList.toggle("is-dim", keys.length > 0 && !keys.includes(row.dataset.key)));
  const draw = (animate) => {
    if (!data || !el.offsetParent) return; // not loaded yet, or in a hidden tab
    swapAnimated(el, build(data, step, el.clientWidth, window.innerHeight), { animate });
    spotlight(shownFocus);         // the rows are new: start from how the old ones looked
    el.getBoundingClientRect();
    spotlight(focus);              // then fade to the new spotlight
    shownFocus = focus;
    centrePinned(el);
  };
  return {
    setData(d) { data = d; draw(false); },
    setState(s, f) {
      focus = f;
      if (s !== step) { step = s; draw(true); }
      else { spotlight(focus); shownFocus = focus; }
    },
    resize() { draw(false); }
  };
}

const charts = {
  count: plotChart(document.getElementById("count-chart"),
    (d, step, width, viewport) => countChart(d.countSeries, { step, width, viewport })),
  pct: plotChart(document.getElementById("pct-chart"),
    (d, step, width, viewport) => pctChart(d.series, d.yDomain, { step, width, viewport })),
  q2: null, // q2 and q3 are created the first time their tab is open
  q3: null,
  q4: null  // created once the studies are loaded
};

// ---- Q2 and Q3 ----
// Both are built the first time their tab is open, because they need a real width.
function lazyChart(name, load, create) {
  const el = document.getElementById(`${name}-chart`);
  let loading = null;
  return async function ensure() {
    if (charts[name] || !el.offsetParent) return;
    try {
      loading ??= load();
      const data = await loading;
      if (charts[name] || !el.offsetParent) return; // tab was switched while loading
      el.replaceChildren();
      const chart = create(el, data);
      charts[name] = {
        setState: chart.setState,
        resize() {
          if (!el.offsetParent) return;
          chart.redraw();
          centrePinned(el);
        }
      };
      centrePinned(el);
      apply(name);
    } catch (err) {
      console.error(err);
      el.textContent = `Couldn't load the data (${err.message}).`;
    }
  };
}

const ensureQ2 = lazyChart("q2", () => loadQ2("data/"), createQ2);
const ensureQ3 = lazyChart("q3",
  () => loadQ3("data/", { tornadoRaw: tornadoRows(), hurricaneText: hurricaneText() }), createQ3);

// ---- Scroll cards ----
// Each card says what the chart should show while it is being read:
//   data-step       which state of the chart
//   data-focus      rows to spotlight (the others fade back); leave out for all rows
//   data-callouts   labels that point at the chart (see callouts.js)
// A card takes over when it crosses the middle of the screen.
const state = {}; // chart name -> what its active card asks for
const words = (text) => (text ?? "").split(" ").filter(Boolean);
const SETTLE = 1600; // ms a chart needs to finish moving before callouts point at it

function apply(name) {
  const chart = charts[name], want = state[name];
  if (!chart || !want) return; // not loaded yet: called again when it is
  const moves = want.step !== chart.shown;
  chart.shown = want.step;
  chart.setState(want.step, want.focus);
  const graphic = document.querySelector(`.scrolly[data-chart="${name}"] .scrolly-graphic`);
  showCallouts(graphic, want.callouts, moves ? SETTLE : 300);
}

const observer = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    const card = entry.target;
    const section = card.closest(".scrolly");
    section.querySelectorAll(".step").forEach((s) => s.classList.toggle("is-active", s === card));
    const { step, focus, callouts } = card.dataset;
    state[section.dataset.chart] = { step: +step, focus: words(focus), callouts: words(callouts) };
    apply(section.dataset.chart);
  }
}, { rootMargin: "-50% 0px -50% 0px" });

document.querySelectorAll(".scrolly .step").forEach((card) => observer.observe(card));

// ---- Tabs (for testing each story on its own) ----
const tabs = [...document.querySelectorAll(".tabs [data-tab]")];
const panels = [...document.querySelectorAll(".tab-panel")];

function showTab(name) {
  if (!panels.some((p) => p.dataset.panel === name)) name = "q1";
  panels.forEach((p) => { p.hidden = p.dataset.panel !== name; });
  tabs.forEach((t) => t.setAttribute("aria-selected", String(t.dataset.tab === name)));
  window.scrollTo(0, 0);
  // back at the top of a story: put its charts back to the start, with nothing pointed out
  document.querySelectorAll(`#panel-${name} .scrolly`).forEach((section) => {
    section.querySelectorAll(".step").forEach((s) => s.classList.remove("is-active"));
    const chart = section.dataset.chart;
    if (!state[chart]) return;
    state[chart] = { step: 1, focus: [], callouts: [] };
    apply(chart);
  });
  // charts in a tab that was hidden have no width yet: draw them now
  requestAnimationFrame(() => {
    Object.values(charts).forEach((c) => c?.resize());
    ensureQ2();
    ensureQ3();
  });
}

// A reload starts at the top, like a tab switch. Otherwise it could land between two
// cards, where no step is active and the chart would not match the text.
history.scrollRestoration = "manual";
window.addEventListener("hashchange", () => showTab(location.hash.slice(1)));
showTab(location.hash.slice(1) || "q1");

// ---- Resize: redraw at the new width, no animation ----
let resizeTimer;
let lastWidth = window.innerWidth;
window.addEventListener("resize", () => {
  // on phones, ignore height-only resizes (the address bar showing and hiding)
  if (window.innerWidth === lastWidth && window.innerWidth <= 900) return;
  lastWidth = window.innerWidth;
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    Object.values(charts).forEach((c) => c?.resize());
    redrawCallouts();
  }, 150);
});

// ---- Load ----
// Q4's data is small, so it doesn't wait for Q1's 16 MB of storm records.
loadStudies().then((studies) => {
  window.__studies = studies; // handy for checking numbers in the console
  const el = document.getElementById("q4-chart");
  charts.q4 = createQ4Chart(el, studies);
  charts.q4.init();
  apply("q4");
}).catch((err) => {
  console.error(err);
  document.getElementById("q4-chart").textContent = `Couldn't load the studies (${err.message}).`;
});

loadAll().then((data) => {
  window.__data = data;
  charts.count.setData(data);
  charts.pct.setData(data);
  apply("count");
  apply("pct");
}).catch((err) => {
  console.error(err);
  document.getElementById("count-chart").textContent =
    `Couldn't load the data (${err.message}). If you opened index.html from disk, serve the folder instead: npx serve`;
});
