// q2.js — "Why are costs rising?" The shrinking money pile.
// Usage:
//   const q2 = createQ2(document.querySelector("#q2-chart"), await loadQ2("data/"));
//   q2.setState(1, ["hurricane"]);   // step 1–5, and the rows to spotlight ([] = all)
import * as d3 from "https://cdn.jsdelivr.net/npm/d3@7/+esm";

const INK = "#222";
const MUTED = "#6b6b6b";
const MOVE = 900;          // ms
const UNDER = 46;          // room below each row for its labels
const KEYS = ["heat", "wildfire", "tornado", "hurricane"];
const ROWS = {
  heat: { label: "Heat waves", color: "#d6604d" },
  wildfire: { label: "Wildfire", color: "#c08a2b" },
  tornado: { label: "Tornadoes", color: "#5e7fa8" },
  hurricane: { label: "Hurricanes", color: "#3f9c8f" }
};
const HEAPS = [
  { key: "inflation", label: "inflation", fromStep: 2 },
  { key: "homes", label: "more homes", fromStep: 3 }
];

// ---------- data ----------

export async function loadQ2(base = "data/") {
  const table = await d3.csv(base + "costsq2.csv", d3.autoType);
  const money = [...table.map((d) => d.raw_per_year), ...table.map((d) => d.prices_per_year)];
  const unit = [0.5e9, 1e9, 2e9, 5e9, 10e9].find((u) => d3.max(money) / u <= 90) ?? 10e9;

  const rows = KEYS.map((key) => {
    const periods = table.filter((d) => d.disaster === key).sort((a, b) => a.start - b.start)
      .map((d) => ({
        ...d,
        // pile size, in squares, at each money step (1 raw, 2 prices, 3+ homes)
        v: [null, d.raw_per_year / unit, d.prices_per_year / unit, d.homes_per_year / unit]
      }));
    const years = d3.sum(periods, (p) => p.years);
    const deaths = d3.sum(periods, (p) => p.deaths_per_year * p.years) / years;
    return { key, ...ROWS[key], periods, deaths };
  });

  const deathsRank = d3.sort(rows, (r) => -r.deaths).map((r) => r.key);
  rows.forEach((row) => (row.verdict = verdictFor(row, unit, deathsRank)));
  const deathUnit = [1, 2, 5, 10, 20, 50].find((u) => d3.max(rows, (r) => r.deaths) / u <= 40) ?? 50;
  return { rows, unit, deathUnit };
}

// Verdicts come from the data, so they stay honest if the numbers change.
function verdictFor(row, unit, deathsRank) {
  const first = row.periods[0].homes_per_year;
  const last = row.periods[row.periods.length - 1].homes_per_year;
  const tiny = d3.max(row.periods, (p) => p.raw_per_year) < unit;
  if (row.key === "heat" && tiny) {
    return deathsRank[0] === "heat" ? "Fewest dollars, most deaths" : "Costs barely register heat";
  }
  if (first === 0) return "Too little damage to compare";
  const ratio = last / first;
  if (ratio >= 1.25) return `Still higher than the 2000s (×${ratio.toFixed(1)})`;
  if (ratio <= 0.8) return "Lower than the 2000s";
  return "No clear rise after adjustments";
}

// ---------- chart ----------

export function createQ2(container, data) {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let step = 1;
  let width = 0;
  let view = null;
  let focus = [];   // rows in the spotlight; empty = all of them

  const spotlight = () => d3.select(container).selectAll(".q2-row")
    .classed("is-dim", (d) => focus.length > 0 && !focus.includes(d.key));

  function build() {
    if (!container.clientWidth) return;   // hidden tab: keep the last drawing
    width = container.clientWidth;
    view = drawQ2(container, data, width);
    view.update(step, 0);
    spotlight();
  }

  build();
  new ResizeObserver(() => {
    if (container.clientWidth && container.clientWidth !== width) build();   // redraw at the current step, no animation
  }).observe(container);

  return {
    redraw: build,   // for height changes, which the ResizeObserver does not see
    setState(next, nextFocus) {
      focus = nextFocus;
      spotlight();
      if (next === step) return;
      step = next;
      view.update(step, reduceMotion.matches ? 0 : MOVE);
    }
  };
}

const fmtMoney = (v) => (v >= 1e9 ? `$${(v / 1e9).toFixed(1)}B` : `$${Math.round(v / 1e6)}M`);
const pileValue = (p, step) => p.v[Math.min(step, 3)];

// Square i of a pile: where it sits at a given step.
// "pile" = still counted, "inflation"/"homes" = peeled off, "hidden" = not there.
function placeOf(p, i, step) {
  const v = pileValue(p, step);
  if (i < v) return "pile";
  if (i >= Math.ceil(p.v[1])) return "hidden";   // squares that only exist at later steps
  if (step >= 2 && i >= p.v[2]) return "inflation";
  if (step >= 3 && i >= p.v[3]) return "homes";
  return "hidden";
}

function drawQ2(container, data, width) {
  const { rows, unit, deathUnit } = data;
  const narrow = width < 600;
  const margin = { top: 40, right: 8, bottom: 16, left: 8 };
  const gapUnits = 1.6;                  // gap between groups, in squares
  const groups = 5;                      // three piles + two heaps
  const maxHeight = Math.max(500, window.innerHeight - 190)   // leaves room for the note below;

  // How many squares each pile and heap can need.
  const needs = rows.map((row) => {
    const pile = d3.max(row.periods, (p) => Math.ceil(d3.max(p.v.slice(1))));
    const heap = (k) => d3.max([2, 3, 4, 5], (s) =>
      d3.sum(row.periods, (p) => d3.range(Math.ceil(d3.max(p.v.slice(1))))
        .filter((i) => placeOf(p, i, s) === k).length));
    const deathDots = Math.ceil(row.deaths / deathUnit);
    return { pile, inflation: heap("inflation"), homes: heap("homes"), deathDots };
  });

  // Pick the narrowest piles that still fit the screen height.
  let layout;
  for (const cols of narrow ? [4, 5, 6, 8, 10] : [6, 8, 10, 12]) {
    const size = Math.min(22, (width - margin.left - margin.right) / (groups * cols + (groups - 1) * gapUnits));
    const rowsOf = (n) => Math.ceil(n / cols);
    const rowSquares = needs.map((n) => Math.max(3, rowsOf(n.pile), rowsOf(n.inflation), rowsOf(n.homes),
      rowsOf(n.deathDots / 2)));
    const heights = rowSquares.map((r) => 46 + r * size + UNDER);
    layout = { cols, size, heights };
    if (margin.top + d3.sum(heights) + margin.bottom <= maxHeight) break;
  }
  const { cols, size: s, heights } = layout;
  const pad = Math.max(1, s * 0.12);
  const groupW = cols * s;
  const groupX = (g) => margin.left + g * (groupW + gapUnits * s);
  const rowTop = d3.cumsum([margin.top, ...heights]);
  const baseline = (r) => rowTop[r] + heights[r] - UNDER;
  const height = rowTop[rows.length] + margin.bottom;

  // grid position of square number n in a group (fills bottom-up, left to right)
  const cell = (g, r, n) => ({ x: groupX(g) + (n % cols) * s, y: baseline(r) - (Math.floor(n / cols) + 1) * s });

  d3.select(container).selectAll("svg").remove();
  const svg = d3.select(container).append("svg")
    .attr("width", width).attr("height", height)
    .attr("viewBox", [0, 0, width, height])
    .attr("role", "img")
    .attr("aria-label", "Average yearly damage from heat waves, wildfire, tornadoes and hurricanes, 2000 to 2024, before and after adjusting for inflation and the number of homes")
    .style("display", "block").style("font-family", "inherit");

  const key = svg.append("g").attr("class", "q2-key");
  key.append("rect").attr("x", margin.left).attr("y", 8).attr("width", 12).attr("height", 12).attr("fill", MUTED);
  key.append("text").attr("x", margin.left + 18).attr("y", 18).attr("font-size", 13).attr("fill", INK)
    .text(`= $${unit / 1e9} billion of damage a year`);
  const deathKey = svg.append("g").attr("class", "q2-death-key").attr("opacity", 0);
  deathKey.append("circle").attr("cx", margin.left + 6).attr("cy", 14).attr("r", 5).attr("fill", INK);
  deathKey.append("text").attr("x", margin.left + 18).attr("y", 18).attr("font-size", 13).attr("fill", INK)
    .text(`= ${deathUnit} death${deathUnit === 1 ? "" : "s"} a year`);

  const rowG = svg.selectAll(".q2-row").data(rows, (d) => d.key).join("g").attr("class", (d) => `q2-row q2-${d.key}`);

  rowG.each(function (row, r) {
    const g = d3.select(this);
    const top = rowTop[r];

    g.append("text").attr("class", "q2-name").attr("x", margin.left).attr("y", top + 16).attr("font-size", 15)
      .attr("font-weight", 700).attr("fill", INK).text(row.label);
    g.append("text").attr("class", "q2-verdict").attr("x", margin.left).attr("y", top + 35)
      .attr("font-size", 14).attr("font-weight", 700).attr("fill", INK).attr("opacity", 0).text(row.verdict);

    // labels under each pile and heap
    const under = [...row.periods.map((p, i) => ({ g: i, text: p.period, cls: "q2-under" })),
      ...HEAPS.map((h, i) => ({ g: 3 + i, text: narrow ? h.label.replace("more ", "+ ") : h.label, cls: `q2-under q2-heap-label q2-heap-${h.key}` }))];
    g.selectAll(".q2-under").data(under).join("text")
      .attr("class", (d) => d.cls)
      .attr("x", (d) => groupX(d.g)).attr("y", baseline(r) + 15)
      .attr("font-size", 12).attr("fill", MUTED).text((d) => d.text);

    g.append("line").attr("x1", groupX(0)).attr("x2", groupX(2) + groupW)
      .attr("y1", baseline(r) + 0.5).attr("y2", baseline(r) + 0.5).attr("stroke", "#bbb");

    // value above each pile
    g.selectAll(".q2-value").data(row.periods).join("text")
      .attr("class", "q2-value")
      .attr("x", (d, i) => groupX(i)).attr("font-size", 12).attr("fill", INK);

    // the squares: one per whole or part unit a pile ever holds, keyed so each keeps its identity
    const squares = row.periods.flatMap((p, pi) =>
      d3.range(Math.ceil(d3.max(p.v.slice(1)))).map((i) => ({ id: `${row.key}-${pi}-${i}`, p, pi, i })));
    g.selectAll(".q2-sq").data(squares, (d) => d.id).join("rect")
      .attr("class", "q2-sq")
      .attr("rx", Math.min(2, s * 0.15))
      .attr("fill", row.color)
      .append("title");

    // deaths: dots in the heap area
    const dots = d3.range(Math.ceil(row.deaths / deathUnit));
    const dotRows = Math.ceil(dots.length / (cols * 2));
    g.selectAll(".q2-dot").data(dots).join("circle")
      .attr("class", "q2-dot")
      .attr("cx", (n) => groupX(3) + (n % (cols * 2)) * s + s / 2)
      .attr("cy", (n) => baseline(r) - Math.floor(n / (cols * 2)) * s - s / 2)
      .attr("r", Math.max(2, s / 2 - pad)).attr("fill", INK).attr("opacity", 0);
    g.append("text").attr("class", "q2-deaths").attr("x", groupX(3)).attr("y", baseline(r) - dotRows * s - 8)
      .attr("font-size", 13).attr("fill", INK).attr("opacity", 0)
      .text(`${row.deaths < 10 ? row.deaths.toFixed(1) : Math.round(row.deaths)} deaths a year`);
  });

  // Move everything to the state for `step`. ms = 0 jumps straight there.
  function update(step, ms) {
    const ease = d3.easeCubicInOut;
    const after = ms * 0.8;

    rowG.each(function (row, r) {
      const g = d3.select(this);

      // where each square goes: piles keep order; peeled squares queue up in their heap
      const heapCount = { inflation: 0, homes: 0 };
      const pos = new Map();
      for (const [pi, p] of row.periods.entries()) {
        const n = Math.ceil(d3.max(p.v.slice(1)));
        for (let i = 0; i < n; i++) {
          const place = placeOf(p, i, step);
          const v = pileValue(p, step);
          const part = place === "pile" ? Math.min(1, v - i) : 1;       // last square can be partial
          const c = place === "inflation" || place === "homes"
            ? cell(place === "inflation" ? 3 : 4, r, heapCount[place]++)
            : cell(pi, r, i);
          const big = step === 4 && place === "pile" && v >= 1 && i < Math.round(p.biggest_share * v);
          pos.set(`${row.key}-${pi}-${i}`, { ...c, part, place, big });
        }
      }

      const final = step === 5;
      g.selectAll(".q2-sq").each(function (d) {
        const q = pos.get(d.id);
        const h = (s - pad) * q.part;
        d3.select(this).select("title").text(q.place === "pile" ? `${d.p.period}: ${fmtMoney(unit)}` : `removed by ${q.place === "homes" ? "more homes" : "inflation"}`);
        d3.select(this).transition().duration(ms).ease(ease)
          .attr("x", q.x).attr("y", q.y + (s - pad) - h)
          .attr("width", s - pad).attr("height", Math.max(0, h))
          .attr("fill", q.big ? d3.color(row.color).darker(1.1) : row.color)
          .attr("opacity", q.place === "hidden" ? 0 : final ? (q.place === "pile" ? 0.15 : 0)
            : q.place === "pile" ? 1 : 0.35);
      });

      g.selectAll(".q2-value").transition().duration(ms / 2).attr("opacity", 0)
        .on("end", function (p) {
          const v = pileValue(p, step) * unit;
          const tallest = Math.ceil(pileValue(p, step) / cols);
          d3.select(this).attr("y", baseline(r) - tallest * s - 6)
            .text(step === 4 && p.biggest_share >= 0.3 && pileValue(p, step) >= 1 ? `${p.biggest_year} = ${Math.round(p.biggest_share * 100)}%` : fmtMoney(v));
        })
        .transition().duration(ms / 2).attr("opacity", final ? 0 : 1);

      HEAPS.forEach((h) => g.selectAll(`.q2-heap-${h.key}`).transition().duration(ms / 2)
        .delay(step >= h.fromStep && !final ? after : 0)
        .attr("opacity", step >= h.fromStep && !final ? 1 : 0));

      g.selectAll(".q2-verdict").transition().duration(ms / 2).delay(final ? after : 0).attr("opacity", final ? 1 : 0);
      g.selectAll(".q2-dot").transition().duration(ms / 2).delay((n) => (final ? after + n * 12 : 0))
        .attr("opacity", final ? 1 : 0);
      g.selectAll(".q2-deaths").transition().duration(ms / 2).delay(final ? after : 0).attr("opacity", final ? 1 : 0);
    });

    svg.select(".q2-key").transition().duration(ms / 2).attr("opacity", step === 5 ? 0 : 1);
    svg.select(".q2-death-key").transition().duration(ms / 2).attr("opacity", step === 5 ? 1 : 0);
  }

  return { update };
}
