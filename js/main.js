// Loads the data, tracks each chart's step, and handles the story tabs.
import { loadAll, tornadoRows, hurricaneText } from "./data.js";
import { countChart, pctChart } from "./charts.js";
import { swapAnimated } from "./morph.js";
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
  const draw = (animate) => {
    if (!data || !el.offsetParent) return; // not loaded yet, or in a hidden tab
    swapAnimated(el, build(data, step, el.clientWidth, window.innerHeight), { animate });
    centrePinned(el);
  };
  return {
    setData(d) { data = d; draw(false); },
    setStep(s) {
      if (s === step) return;
      step = s;
      draw(true);
    },
    resize() { draw(false); }
  };
}

const charts = {
  count: plotChart(document.getElementById("count-chart"),
    (d, step, width, viewport) => countChart(d.countSeries, { step, width, viewport })),
  pct: plotChart(document.getElementById("pct-chart"),
    (d, step, width, viewport) => pctChart(d.series, d.yDomain, { step, width, viewport })),
  q3: null, // created the first time its tab is open (it needs a real width)
  q4: null  // created once the studies are loaded
};
const pendingStep = {}; // step reached before a chart existed

// ---- Q3 ----
const q3El = document.getElementById("q3-chart");
let q3Rows = null;

async function ensureQ3() {
  if (charts.q3 || !q3El.offsetParent) return;
  try {
    q3Rows ??= loadQ3("data/", { tornadoRaw: tornadoRows(), hurricaneText: hurricaneText() });
    const rows = await q3Rows;
    if (charts.q3 || !q3El.offsetParent) return; // tab was switched while loading
    q3El.replaceChildren();
    const q3 = createQ3(q3El, rows);
    charts.q3 = {
      setStep: q3.setStep,
      resize() {
        if (!q3El.offsetParent) return;
        q3.redraw();
        centrePinned(q3El);
      }
    };
    centrePinned(q3El);
    if (pendingStep.q3) q3.setStep(pendingStep.q3);
  } catch (err) {
    console.error(err);
    q3El.textContent = `Couldn't load the data (${err.message}).`;
  }
}

// ---- Scroll steps ----
// A step card becomes active when it crosses the middle of the screen.
const observer = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    const card = entry.target;
    const section = card.closest(".scrolly");
    section.querySelectorAll(".step").forEach((s) => s.classList.toggle("is-active", s === card));
    const name = section.dataset.chart;
    const step = +card.dataset.step;
    if (charts[name]) charts[name].setStep(step);
    else pendingStep[name] = step;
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
  // charts in a tab that was hidden have no width yet: draw them now
  requestAnimationFrame(() => {
    Object.values(charts).forEach((c) => c?.resize());
    ensureQ3();
  });
}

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
  resizeTimer = setTimeout(() => Object.values(charts).forEach((c) => c?.resize()), 150);
});

// ---- Load ----
// Q4's data is small, so it doesn't wait for Q1's 16 MB of storm records.
loadStudies().then((studies) => {
  window.__studies = studies; // handy for checking numbers in the console
  const el = document.getElementById("q4-chart");
  charts.q4 = createQ4Chart(el, studies);
  charts.q4.init();
  if (pendingStep.q4) charts.q4.setStep(pendingStep.q4);
}).catch((err) => {
  console.error(err);
  document.getElementById("q4-chart").textContent = `Couldn't load the studies (${err.message}).`;
});

loadAll().then((data) => {
  window.__data = data;
  charts.count.setData(data);
  charts.pct.setData(data);
}).catch((err) => {
  console.error(err);
  document.getElementById("count-chart").textContent =
    `Couldn't load the data (${err.message}). If you opened index.html from disk, serve the folder instead: npx serve`;
});
