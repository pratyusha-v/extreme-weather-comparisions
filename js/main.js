// Loads the data, tracks each chart's step, and handles the story tabs.
import { loadAll } from "./data.js";
import { countChart, pctChart } from "./charts.js";
import { swapAnimated } from "./morph.js";
import { loadStudies, createQ4Chart } from "./q4.js";

// ---- Q1 charts: Plot charts redrawn per step, animated with morph.js ----
function plotChart(el, build) {
  let step = 1;
  let data = null;
  const draw = (animate) => {
    if (!data || !el.offsetParent) return; // not loaded yet, or in a hidden tab
    swapAnimated(el, build(data, step, el.clientWidth, window.innerHeight), { animate });
    // pin the chart centred in the window (narrow screens pin it to the top, see style.css)
    const graphic = el.closest(".scrolly-graphic");
    graphic.style.top = window.innerWidth > 900
      ? `${Math.max(8, (window.innerHeight - graphic.offsetHeight) / 2)}px` : "";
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
  q4: null // created once the studies are loaded
};
let pendingQ4Step = null;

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
    else if (name === "q4") pendingQ4Step = step;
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
  requestAnimationFrame(() => Object.values(charts).forEach((c) => c?.resize()));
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
  if (pendingQ4Step !== null) charts.q4.setStep(pendingQ4Step);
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
