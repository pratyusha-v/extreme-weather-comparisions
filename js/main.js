// Loads the data, tracks each chart's step, and runs the line at the top.
import { loadAll, tornadoRows, hurricaneText } from "./data.js";
import { countChart, pctChart } from "./charts.js";
import { swapAnimated } from "./morph.js";
import { showCallouts, redrawCallouts } from "./callouts.js";
import { loadIntro, createIntro, bindHero } from "./intro.js";
import { createCalls, createCallCard, createScoreboard, ANSWER_KEY, keyFromQ2 } from "./game.js";
import { loadQ2, createQ2 } from "./q2.js";
import { loadQ3, createQ3 } from "./q3.js";
import { createProgress } from "./progress.js";
import { createPages } from "./pages.js";
import { loadStudies, createQ4Chart } from "./q4.js";

const state = {}; // chart name -> what its active card asks for

// Height left for a chart under the line at the top.
const nav = document.querySelector(".progress");
const room = () => window.innerHeight - nav.offsetHeight;

// Pin a figure centred in that space. A figure taller than the space (small windows, phones) starts
// at the top, and slides up when the active card talks about a row that would be cut off.
const FOCUS_ROWS = (key) => `[data-key="${key}"], [data-row="${key}"], .q2-${key}, .q3-${key}`;
function pin(graphic) {
  const name = graphic.closest(".scrolly").dataset.chart;
  const wide = window.innerWidth > 900, gap = wide ? 12 : 0;
  const spare = room() - graphic.offsetHeight;
  let top = gap;
  const focused = !wide && name !== "intro" && state[name]?.focus?.length; // phones: keep these rows above the card
  if (spare >= gap * 2 && !focused) {
    // Q4 sits higher, to leave room for the study details that open under it
    if (wide) top = name === "q4" ? Math.min(spare / 2, Math.max(14, (window.innerHeight - 800) * 0.35)) : spare / 2;
  } else if (graphic.querySelector(".q4-detail:not(.is-empty)")) {
    top = spare - gap; // show the open study details
  } else {
    const box = graphic.getBoundingClientRect();
    const rows = (state[name]?.focus ?? []).flatMap((key) => [...graphic.querySelectorAll(FOCUS_ROWS(key))])
      .map((el) => el.getBoundingClientRect()).filter((r) => r.height);
    if (rows.length) {
      const middle = (Math.min(...rows.map((r) => r.top)) + Math.max(...rows.map((r) => r.bottom))) / 2 - box.top;
      top = wide ? Math.min(gap, Math.max(spare - gap, room() / 2 - middle)) : Math.min(gap, room() * 0.3 - middle);
    } else if (name === "q2") top = spare - gap; // the hurricane piles at the bottom are the biggest
  }
  graphic.style.top = `${Math.round(nav.offsetHeight + top)}px`;
}
const resized = new ResizeObserver((entries) => entries.forEach((e) => pin(e.target)));
document.querySelectorAll(".scrolly:not(.scrolly-intro) .scrolly-graphic").forEach((g) => resized.observe(g));

// ---- Q1 charts: Plot charts redrawn per step, animated with morph.js ----
function plotChart(el, build) {
  let step = 1;
  let data = null;
  let focus = [], shownFocus = [];
  const spotlight = (keys) => el.querySelectorAll(".chart-row").forEach((row) =>
    row.classList.toggle("is-dim", keys.length > 0 && !keys.includes(row.dataset.key)));
  const draw = (animate) => {
    if (!data) return; // not loaded yet
    swapAnimated(el, build(data, step, el.clientWidth, room()), { animate });
    spotlight(shownFocus);         // the rows are new: start from how the old ones looked
    el.getBoundingClientRect();
    spotlight(focus);              // then fade to the new spotlight
    shownFocus = focus;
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
  intro: null, // these are created once their data has loaded
  count: plotChart(document.getElementById("count-chart"),
    (d, step, width, viewport) => countChart(d.countSeries, { step, width, viewport })),
  pct: plotChart(document.getElementById("pct-chart"),
    (d, step, width, viewport) => pctChart(d.series, d.yDomain, { step, width, viewport })),
  q2: null,
  q3: null,
  q4: null
};

// ---- Q2 and Q3 ----
async function loadChart(name, data, create) {
  const el = document.getElementById(`${name}-chart`);
  try {
    const loaded = await data;
    el.replaceChildren();
    const chart = create(el, loaded);
    charts[name] = {
      setState: chart.setState,
      resize() { chart.redraw(); }
    };
    apply(name);
  } catch (err) {
    console.error(err);
    el.textContent = `Couldn't load the data (${err.message}).`;
  }
}

const q2Data = loadQ2("data/"); // the scoreboard needs it too
loadChart("q2", q2Data, createQ2);
loadChart("q3", loadQ3("data/", { tornadoRaw: tornadoRows(), hurricaneText: hurricaneText() }), createQ3);

// ---- Intro map ----
(async function startIntro() {
  const el = document.getElementById("intro-map");
  try {
    const intro = createIntro(el, await loadIntro("data/"));
    const onScroll = bindHero(document.getElementById("hero"), intro,
      document.getElementById("hero-title"), document.querySelector(".intro-notes"));
    charts.intro = {
      setState: intro.setState,
      resize() { intro.redraw(); onScroll(); }
    };
    apply("intro");
    // the dots and tracks come from Q1's two big files, so the map doesn't wait for them
    intro.addStorms(await tornadoRows(), await hurricaneText());
  } catch (err) {
    console.error(err);
    if (!charts.intro) el.textContent = `Couldn't load the map (${err.message}).`;
  }
})();

// ---- Make your call ----
const calls = createCalls();
for (const id of ["q1", "q2", "q3", "q4"]) createCallCard(document.getElementById(`${id}-call`), id, calls);
q2Data.then((data) => {
  const key = { ...ANSWER_KEY, q2: keyFromQ2(data) };
  for (const id of ["q1", "q2", "q3", "q4"]) createScoreboard(document.getElementById(`${id}-result`), calls, key, id);
}).catch((err) => {
  console.error(err);
  document.querySelectorAll(".result").forEach((el) => { el.textContent = `Couldn't load the answers (${err.message}).`; });
});

// ---- Scroll cards ----
// Each card says what the chart should show while it is being read:
//   data-step       which state of the chart
//   data-focus      rows to spotlight (the others fade back); leave out for all rows
//   data-callouts   labels that point at the chart (see callouts.js)
// A card takes over when it crosses the middle of the screen.
const words = (text) => (text ?? "").split(" ").filter(Boolean);
const SETTLE = 1600; // ms a chart needs to finish moving before callouts point at it

function apply(name) {
  const chart = charts[name], want = state[name];
  if (!chart || !want) return; // not loaded yet: called again when it is
  const moves = want.step !== chart.shown;
  chart.shown = want.step;
  chart.setState(want.step, want.focus);
  const graphic = document.querySelector(`.scrolly[data-chart="${name}"] .scrolly-graphic`);
  if (name !== "intro") pin(graphic);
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

document.querySelectorAll(".scrolly .step, #hero").forEach((card) => observer.observe(card));

// ---- The line at the top, and the pages ----
// Jumping into a part puts its charts back to the start, so they match the text you land on.
function resetPart(name) {
  document.querySelectorAll(`#${name} .scrolly`).forEach((section) => {
    section.querySelectorAll(".step").forEach((s) => s.classList.remove("is-active"));
    const chart = section.dataset.chart;
    if (!state[chart]) return;
    state[chart] = { step: +(section.dataset.first ?? 1), focus: [], callouts: [] };
    apply(chart);
  });
}
createProgress(nav, [["intro", "Intro", 0], ["q1", "More often?", 0.17], ["q2", "Why are costs rising?", 0.38],
  ["q3", "Worse in the past?", 0.59], ["q4", "Can we blame climate?", 0.8], ["sources", "Sources", 1]]
  .map(([name, label, at]) => ({ name, label, at, small: name === "sources", el: document.getElementById(name) })),
  { onJump: resetPart });
createPages(nav);

// A reload starts at the top (or at the part named in the link). Otherwise it could land between
// two cards, where no step is active and the chart would not match the text.
history.scrollRestoration = "manual";
const linked = location.hash.length > 1 && document.getElementById(location.hash.slice(1));
if (linked) {
  // the page grows while fonts and charts load, so keep landing on the part until the reader takes over
  const land = new ResizeObserver(() => linked.scrollIntoView());
  land.observe(document.body);
  for (const type of ["wheel", "touchstart", "pointerdown", "keydown"]) {
    window.addEventListener(type, () => land.disconnect(), { once: true, passive: true });
  }
  setTimeout(() => land.disconnect(), 15000);
}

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
    document.querySelectorAll(".scrolly:not(.scrolly-intro) .scrolly-graphic").forEach(pin);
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
