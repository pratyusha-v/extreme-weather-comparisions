// Loads the data once, tracks the current step, and redraws both charts.
import { loadAll } from "./data.js";
import { countChart, pctChart } from "./charts.js";

const countEl = document.getElementById("count-chart");
const pctEl = document.getElementById("pct-chart");
const stepInputs = document.querySelectorAll('input[name="step"]');

let data = null;
let step = 1;

// Single entry point: the radio buttons call it now; scroll triggers can call it later.
export function render(newStep = step) {
  step = newStep;
  if (!data) return;
  const width = countEl.clientWidth;
  countEl.replaceChildren(countChart(data.countSeries, { step, width }));
  pctEl.replaceChildren(pctChart(data.series, data.yDomain, { step, width }));
}

stepInputs.forEach((input) =>
  input.addEventListener("change", () => render(+input.value))
);

let resizeTimer;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => render(), 150);
});

try {
  data = await loadAll();
  window.__data = data; // handy for checking numbers in the console
  render(+document.querySelector('input[name="step"]:checked').value);
} catch (err) {
  console.error(err);
  const msg = `Couldn't load the data (${err.message}). If you opened index.html from disk, serve the folder instead: npx serve`;
  countEl.textContent = msg;
  pctEl.textContent = "";
}
