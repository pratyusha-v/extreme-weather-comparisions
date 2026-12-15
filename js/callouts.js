// Callouts: short labels with a pointer that explain how to read a chart.
// A card lists the ones it needs in data-callouts="name name". They fade in once the chart has
// settled and fade away when the next card takes over.
//
// Each callout has:
//   at(root)  the thing it points to: { x, y } in window pixels, or null if it isn't on screen
//   dx, dy    where the label sits, measured from that point
//   text
const SVG = "http://www.w3.org/2000/svg";

// ---- Finding the thing to point at ----

// a point on an element's box: fx, fy = 0 (left/top) to 1 (right/bottom)
const on = (el, fx = 0.5, fy = 0) => {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width * fx, y: r.top + r.height * fy };
};
const pick = (root, selector, test = () => true) => [...root.querySelectorAll(selector)].find((el) => test(el.__data__, el));
// the matching element whose box scores highest, e.g. the rightmost or topmost one
const furthest = (root, selector, test, score) => [...root.querySelectorAll(selector)]
  .filter((el) => test(el.__data__, el))
  .sort((a, b) => score(b.getBoundingClientRect()) - score(a.getBoundingClientRect()))[0];
const isPeeled = (d, el) => el.getAttribute("opacity") === "0.35"; // Q2 squares that left their pile

// Q1's rows are Observable Plot charts, so ask Plot's own scales for positions.
const plotOf = (root, key) => root.querySelector(`.chart-row[data-key="${key}"] svg`);
const toWindow = (svg, x, y) => {
  const r = svg.getBoundingClientRect(), k = r.width / +svg.getAttribute("width");
  return { x: r.left + x * k, y: r.top + y * k };
};
const plotX = (svg, value) => {
  const s = svg.scale("x");
  return s.apply(value) + (s.bandwidth ?? 0) / 2;
};
function plotBar(root, key, value, mark, fromEnd) {  // the bar drawn at an x value
  const svg = plotOf(root, key);
  if (!svg?.scale) return null;
  const x = toWindow(svg, plotX(svg, value), 0).x;
  const group = [...svg.querySelectorAll(`g[aria-label="${mark}"]`)].at(fromEnd);
  return [...(group?.children ?? [])].find((b) => {
    const r = b.getBoundingClientRect();
    return r.left - 1 <= x && r.right + 1 >= x;
  });
}
function plotPoint(root, key, xValue, yValue) {
  const svg = plotOf(root, key);
  return svg?.scale ? toWindow(svg, plotX(svg, xValue), svg.scale("y").apply(yValue)) : null;
}

// ---- The callouts ----
const CALLOUTS = {
  // Intro map
  "map-shade": { text: "Darker = more kinds", dx: -40, dy: 10,
    at: (r) => on(pick(r, ".intro-state", (d) => d.properties.name === "Texas"), 0.3, 0.62) },
  "map-dot": { text: "One dot = one tornado", dx: 0, dy: 46,
    at: (r) => on(pick(r, ".intro-state", (d) => d.properties.name === "Louisiana"), 0.35, 0.8) },
  "map-track": { text: "One line = one hurricane's path. Hover to see its name", dx: -60, dy: 0,
    at: (r) => on(pick(r, ".intro-state", (d) => d.properties.name === "Louisiana"), 0.35, 0.9) },
  "map-wind": { text: "Wyoming: 822 reports, no hurricanes", dx: 0, dy: -36,
    at: (r) => on(pick(r, ".intro-state", (d) => d.properties.name === "Wyoming"), 0.5, 0.4) },

  // Q1, yearly counts
  "count-grey": { text: "Grey band: no records yet", dx: -24, dy: 0,
    at: (r) => plotPoint(r, "heat", 1957, 0.9) },
  "count-average": { text: "Dark line: that decade's average", dx: -14, dy: 0,
    at: (r) => on((plotOf(r, "tornado")?.querySelectorAll('g[aria-label="rule"] line') ?? [])[0], 0.1, 0) },
  "count-year": { text: "One thin bar is one year", dx: -20, dy: -34,
    at: (r) => on(plotBar(r, "hurricane", 1933.5, "rect", -1)) },
  "count-scale": { text: "Each row has its own scale", dx: 60, dy: 0,
    at: (r) => plotPoint(r, "acres", 1901, 5e6) },
  "count-raw": { text: "Grey: every event in the original record", dx: -24, dy: -6,
    at: (r) => on(plotBar(r, "tornado", 1957.5, "rect", -2), 0.5, 0.15) },
  "count-clean": { text: "Colour: only events we can compare fairly", dx: 0, dy: 74,
    at: (r) => on(plotBar(r, "hurricane", 1933.5, "rect", -1), 0.5, 0.6) },

  // Q1, % change
  "pct-base": { text: "Every bar is compared with the 1960s", dx: 46, dy: -48,
    at: (r) => plotPoint(r, "heat", "1960s", 0) },
  "pct-bar": { text: "+26% = 26% more than in the 1960s", dx: 34, dy: -44,
    at: (r) => on(plotBar(r, "tornado", "1970s", "bar", 1), 0.5, 0.4) },
  "pct-base90": { text: "Wildfire rows start from the 1990s", dx: 0, dy: -34,
    at: (r) => plotPoint(r, "wildfire", "1990s", 0) },
  "pct-partial": { text: "Dashed: this decade isn't finished", dx: -20, dy: -26,
    at: (r) => on(plotBar(r, "hurricane", "2020s", "bar", 1), 0.85, 0) },
  "pct-ghost": { text: "Grey: the raw count from before", dx: -24, dy: -10,
    at: (r) => on(plotBar(r, "tornado", "1990s", "bar", 0), 0.1, 0.2) },

  // Q2
  "q2-square": { text: "One square = $1 billion of damage a year", dx: 36, dy: 0,
    at: (r) => on(furthest(r, ".q2-hurricane .q2-sq", (d) => d.pi === 2, (b) => b.right), 0.5, 0.5) },
  "q2-part": { text: "A part square is less than $1 billion", dx: 36, dy: 0,
    at: (r) => on(pick(r, ".q2-wildfire .q2-sq", (d) => d.pi === 2 && d.i === Math.floor(d.p.v[1])), 0.5, 0.5) },
  "q2-period": { text: "One pile per period, as a yearly average", dx: 60, dy: 0,
    at: (r) => on(pick(r, ".q2-tornado .q2-under", (d) => d.g === 2), 1.05, 0.5) },
  "q2-inflation": { text: "Faded squares: gone once we use 2000s prices", dx: 100, dy: -26,
    at: (r) => on(furthest(r, ".q2-hurricane .q2-sq", isPeeled, (b) => -b.top), 0.5, 0.3) },
  "q2-homes": { text: "Gone once we use the 2000s number of homes", dx: 40, dy: -60,
    at: (r) => {
      const left = r.querySelector(".q2-hurricane .q2-heap-homes").getBoundingClientRect().left - 4;
      return on(furthest(r, ".q2-hurricane .q2-sq",
        (d, el) => isPeeled(d, el) && el.getBoundingClientRect().left > left, (b) => -b.top), 0.5, 0.3);
    } },
  "q2-big": { text: "Darker: the single worst year", dx: 40, dy: -112,
    at: (r) => on(pick(r, ".q2-hurricane .q2-sq", (d) => d.pi === 0 && d.i === 4), 0.5, 0.5) },
  "q2-dot": { text: "One dot = 5 deaths a year", dx: 0, dy: 26,
    at: (r) => on(pick(r, ".q2-heat .q2-dot", (d) => d === 4), 0.5, 1) },

  // Q3
  "q3-bar": { text: "One bar is one year. Taller means more acres burned", dx: 60, dy: -10,
    at: (r) => on(pick(r, ".q3-wildfire .q3-bar", (d) => d.year === 1943), 0.5, 0) },
  "q3-faded": { text: "Faded: can't be compared with today", dx: -30, dy: -16,
    at: (r) => on(pick(r, ".q3-wildfire .q3-bar", (d) => d.year === 1927), 0.5, 0.2) },
  "q3-cut": { text: "Dashed line: the way of counting changes here", dx: 0, dy: 52,
    at: (r) => on(r.querySelector(".q3-wildfire .q3-cutoff line"), 0.5, 1) },
  "q3-solid": { text: "Solid all the way back: these years can be compared", dx: 40, dy: -34,
    at: (r) => on(pick(r, ".q3-heat .q3-bar", (d) => d.year === 1954), 0.5, 0) },
  "q3-hollow": { text: "Hollow dot: a higher year, from records we can't compare", dx: -24, dy: 0,
    at: (r) => on(pick(r, ".q3-tornado .q3-record text", (d) => !d.solid), -0.03, 0.5) },
  "q3-filled": { text: "Filled dot: the highest year we can compare", dx: 0, dy: -48,
    at: (r) => on(pick(r, ".q3-tornado .q3-record text", (d) => d.solid), 0.5, 0) },
  "q3-worst": { text: "One dot = one of the 10 worst years", dx: 10, dy: -32,
    at: (r) => on(pick(r, ".q3-heat .q3-worst", (d) => d.year === 1954), 0.5, 0) },

  // Q4
  "q4-square": { text: "One square = one study. Click it to read more", dx: 60, dy: -26,
    at: (r) => on(pick(r, "rect.study", (d, el) => d.kind === "heat" && d.outcome === "more"), 0.5, 0) },
  "q4-none": { text: "Light grey: no human influence found", dx: 50, dy: 0,
    at: (r) => on(pick(r, "rect.study", (d) => d.kind === "wildfire" && d.outcome === "none"), 1, 0.5) },
  "q4-empty": { text: "Dashed: no studies at all", dx: 50, dy: 0,
    at: (r) => on([...r.querySelectorAll(".ghosts rect")].at(-1), 1, 0.5) },
  "q4-inconclusive": { text: "White: not enough data to say", dx: 50, dy: 0,
    at: (r) => on(pick(r, "rect.study", (d) => d.kind === "hurricane" && d.outcome === "inconclusive"), 1, 0.5) },
  "q4-stack": { text: "One stack = one storm, studied again and again", dx: 40, dy: 0,
    at: (r) => on(furthest(r, "rect.study", (d) => d.kind === "hurricane", (b) => -b.top), 0.5, 0.5) },
  "q4-year": { text: "Each column is the year a study came out", dx: -20, dy: -40,
    at: (r) => on(pick(r, "rect.study", (d) => d.kind === "hurricane" && d.pub === 2007), 0.5, 0) },
  "q4-often": { text: "How often it happens in a year", dx: 40, dy: 0,
    at: (r) => on(r.querySelector('.step-labels [data-row="tornado"] .q4-freq-caption'), 1.05, 0.3) }
};

// ---- Showing and hiding ----
const live = new Map(); // graphic element -> { layer, names, timer }
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function fadeOut(graphic) {
  const now = live.get(graphic);
  if (!now) return;
  clearTimeout(now.timer);
  now.layer.querySelectorAll(".callout, .callout-line").forEach((el) => el.classList.remove("is-on"));
  setTimeout(() => now.layer.remove(), 450);
  live.delete(graphic);
}

// Put every label in place. Runs when they appear and again after a resize.
function draw(graphic) {
  const now = live.get(graphic);
  if (!now) return;
  const { layer, names } = now;
  const box = graphic.getBoundingClientRect();
  if (!box.width) return;
  const lines = document.createElementNS(SVG, "svg");
  layer.replaceChildren(lines);
  names.forEach((name, i) => {
    const c = CALLOUTS[name];
    const target = c?.at(graphic);
    if (!target) return;
    const label = document.createElement("div");
    label.className = "callout";
    label.textContent = c.text;
    layer.append(label);

    const w = label.offsetWidth, h = label.offsetHeight;
    const tx = target.x - box.left, ty = target.y - box.top;
    const sideways = Math.abs(c.dx) > Math.abs(c.dy);
    const x = clamp(sideways ? tx + c.dx - (c.dx < 0 ? w : 0) : tx + c.dx - w / 2, 0, Math.max(0, box.width - w));
    const y = Math.max(0, sideways ? ty + c.dy - h / 2 : ty + c.dy - (c.dy < 0 ? h : 0));
    label.style.left = `${x}px`;
    label.style.top = `${y}px`;

    const line = document.createElementNS(SVG, "g");
    line.setAttribute("class", "callout-line");
    line.innerHTML = `<line x1="${tx}" y1="${ty}" x2="${clamp(tx, x, x + w)}" y2="${clamp(ty, y, y + h)}"/><circle cx="${tx}" cy="${ty}" r="3.5"/>`;
    lines.append(line);

    for (const el of [label, line]) el.style.transitionDelay = `${i * 250}ms`; // one after another
  });
}

// names: callouts for the active card. delay: time for the chart to finish moving.
export function showCallouts(graphic, names, delay) {
  if (live.get(graphic)?.names.join() === names.join()) return;
  fadeOut(graphic);
  if (!names.length) return;
  const layer = document.createElement("div");
  layer.className = "callouts";
  layer.setAttribute("aria-hidden", "true"); // the cards say the same thing in words
  graphic.append(layer);
  const now = { layer, names, timer: setTimeout(() => {
    draw(graphic);
    layer.getBoundingClientRect(); // start from invisible, so the fade runs
    layer.querySelectorAll(".callout, .callout-line").forEach((el) => el.classList.add("is-on"));
  }, delay) };
  live.set(graphic, now);
}

export function redrawCallouts() {
  for (const [graphic, { layer }] of live) {
    if (!layer.querySelector(".is-on")) continue; // not shown yet: it will be placed when it appears
    draw(graphic);
    layer.querySelectorAll(".callout, .callout-line").forEach((el) => el.classList.add("is-on"));
  }
}
