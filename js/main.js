// Loads the data once, tracks each chart's step, and redraws (animated) when the step changes.
import { loadAll } from "./data.js";
import { countChart, pctChart } from "./charts.js";
import { swapAnimated } from "./morph.js";

let data = null;

// One entry per scrolly section. The step text cards in index.html drive `step`.
const charts = {
  count: {
    el: document.getElementById("count-chart"),
    step: 1,
    build: (step, width) => countChart(data.countSeries, { step, width })
  },
  pct: {
    el: document.getElementById("pct-chart"),
    step: 1,
    build: (step, width) => pctChart(data.series, data.yDomain, { step, width })
  }
};

function draw(name, { animate }) {
  const c = charts[name];
  if (!data) return;
  swapAnimated(c.el, c.build(c.step, c.el.clientWidth), { animate });
}

// Move one chart to a step (animated).
export function setStep(name, step) {
  const c = charts[name];
  if (c.step === step) return;
  c.step = step;
  draw(name, { animate: true });
}

// Set every chart to the same step (kept as the single entry point from the notebook version).
export function render(step) {
  for (const name of Object.keys(charts)) setStep(name, step);
}

// ---- Scroll steps ----
// A step card becomes active when it crosses the middle of the screen.
const observer = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    const card = entry.target;
    const section = card.closest(".scrolly");
    section.querySelectorAll(".step").forEach((s) => s.classList.toggle("is-active", s === card));
    setStep(section.dataset.chart, +card.dataset.step);
  }
}, { rootMargin: "-50% 0px -50% 0px" });

document.querySelectorAll(".scrolly .step").forEach((card) => observer.observe(card));

// ---- Resize: redraw at the new width, no animation ----
let resizeTimer;
let lastWidth = window.innerWidth;
window.addEventListener("resize", () => {
  if (window.innerWidth === lastWidth) return; // ignore height-only resizes (mobile address bar)
  lastWidth = window.innerWidth;
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => Object.keys(charts).forEach((n) => draw(n, { animate: false })), 150);
});

// ---- Load ----
try {
  data = await loadAll();
  window.__data = data; // handy for checking numbers in the console
  Object.keys(charts).forEach((n) => draw(n, { animate: false }));
} catch (err) {
  console.error(err);
  charts.count.el.textContent =
    `Couldn't load the data (${err.message}). If you opened index.html from disk, serve the folder instead: npx serve`;
}
