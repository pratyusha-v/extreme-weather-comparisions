// Q4 · Can we blame climate change?
// One chart, five layouts. Every square is one attribution study (Carbon Brief database, USA).
// The SVG is built once; each step moves the same squares (keyed by id) to new positions.
import * as d3 from "https://cdn.jsdelivr.net/npm/d3@7/+esm";

// ---- Rows (order = top to bottom) ----
export const ROWS = [
  { key: "heat", label: "Heat waves", color: "#d6604d" },
  { key: "wildfire", label: "Wildfire", color: "#c08a2b" },
  { key: "tornado", label: "Tornadoes", color: "#5e7fa8" },
  { key: "hurricane", label: "Hurricanes", color: "#3f9c8f" }
];

// How often each disaster happens, from the Q1 datasets (2010s decade averages).
// If the Q1 data files change, recheck these numbers.
const FREQUENCY = {
  heat: { value: 6, caption: ["heat waves a year,", "typical big US city"] },
  wildfire: { value: 64072, caption: ["wildfires a year", "in the US"] },
  tornado: { value: 1207, caption: ["tornadoes a year", "in the US"] },
  hurricane: { value: 7, caption: ["Atlantic hurricanes", "a year"] }
};

const OUTCOMES = {
  "More severe or more likely to occur": { key: "more", label: "More likely or more severe", order: 0 },
  "Decrease, less severe or less likely to occur": { key: "less", label: "Less likely or less severe", order: 1 },
  "No discernible human influence": { key: "none", label: "No discernible human influence", order: 2 },
  "Insufficient data/inconclusive": { key: "inconclusive", label: "Insufficient data / inconclusive", order: 3 }
};

// ---- Data ----

// Which row a study belongs to (null = not one of our four disasters).
// Heat and wildfire use Carbon Brief's own event_type. Hurricanes and tornadoes are found by name,
// because Carbon Brief files hurricane studies under several types (Storm, Rain & flooding, Impact).
function kindOf(r) {
  const name = r.event_name.toLowerCase();
  if (name.includes("hurricane")) return "hurricane";
  if (name.includes("tornado")) return "tornado";
  if (r.event_type === "Heat") return "heat";
  if (r.event_type === "Wildfire") return "wildfire";
  return null;
}

// Which real-world event a study is about, for the "grouped by storm" step.
function groupOf(r, kind) {
  if (kind === "hurricane") {
    const m = r.event_name.match(/Hurricanes? ([A-Z][a-z]+(?: & [A-Z][a-z]+)?)/);
    if (m) return m[1]; // "Harvey", "Sandy", "Ivan & Katrina" ...
  }
  return `${r.event_name} (${r.event_period})`;
}

export async function loadStudies(url = "data/attribution_studiesq4.csv") {
  const raw = await d3.csv(url);
  return raw
    .map((r, i) => {
      const kind = kindOf(r);
      const outcome = OUTCOMES[r.classification] ?? { key: "other", label: r.classification, order: 9 };
      return {
        id: `study-${i}`, // row number in the CSV: stable across steps
        kind,
        isUS: r.iso_country_code.split(",").includes("USA"),
        name: r.event_name,
        period: r.event_period,
        pub: /^\d{4}$/.test(r.publication_year) ? +r.publication_year : null,
        focus: r.study_focus, // "Event" or "Trend"
        outcome: outcome.key,
        outcomeLabel: outcome.label,
        outcomeOrder: outcome.order,
        summary: r.summary_statement,
        citation: r.citation,
        link: /^https?:/.test(r.link) ? r.link : null,
        group: kind ? groupOf(r, kind) : null
      };
    })
    .filter((d) => d.isUS && d.kind);
}

// ---- Layout ----
const LABEL_W = 170;          // left column: row names
const ROOMY = window.innerWidth > 900 && window.innerHeight >= 700;
const S = ROOMY ? 15 : 14, G = 3, P = S + G; // square size, gap, pitch
const TOP = 12, BELOW = 30, AXIS = 6;
const ROW_MIN = 46;           // shortest a row can be, so neighbours never touch
const YEARS = d3.range(2007, 2025);
const GHOSTS = 10;            // dashed placeholder squares in the empty tornado row
const STACK_LABEL_MIN = 3;    // label stacks with at least this many studies ("Harvey ×6")

const byOutcomeThenYear = (a, b) =>
  d3.ascending(a.outcomeOrder, b.outcomeOrder) || d3.ascending(a.pub ?? 9999, b.pub ?? 9999);
const byYear = (a, b) => d3.ascending(a.pub ?? 9999, b.pub ?? 9999);

// Positions for every square at every step. Each item: x, level (0 = bottom of the row), size.
// Rows are bottom-aligned, so stacks grow upward and the row's height can be reserved once.
function computeLayout(studies, width) {
  const phone = width < 480;
  const x0 = phone ? 100 : LABEL_W;
  const A = Math.max(200, width - x0 - 8);
  const cols = phone ? 7 : Math.max(8, Math.min(20, Math.floor((A - 150) / P)));
  const numX = x0 + cols * P + (phone ? 12 : 28);
  const colW = Math.min(40, A / (YEARS.length + 2));
  const s3 = Math.max(6, Math.min(S, Math.floor(colW - 3)));
  const c4 = phone ? 5 : 8;
  const xTrend = x0 + c4 * P + (phone ? 34 : 56);
  const byKind = d3.group(studies, (d) => d.kind);

  function arrange(step, list) {
    const items = [], labels = [];
    // waffles read left to right, top to bottom (rows are bottom-aligned, so the top line is the highest level)
    const waffle = (arr, x, c) => {
      const lines = Math.ceil(arr.length / c);
      arr.forEach((d, i) => items.push({ id: d.id, x: x + (i % c) * P, level: lines - 1 - Math.floor(i / c), s: S }));
    };
    if (step === 1 || step === 5) {
      waffle(list, x0, cols);
    } else if (step === 2) {
      const groups = d3.groups(list, (d) => d.group).sort((a, b) =>
        d3.descending(a[1].length, b[1].length) || d3.ascending(d3.min(a[1], (d) => d.pub ?? 9999), d3.min(b[1], (d) => d.pub ?? 9999)));
      let cursor = x0;
      for (const [name, g] of groups) {
        const big = g.length >= STACK_LABEL_MIN;
        const slot = big ? (phone ? 60 : 72) : P;
        const x = cursor + (slot - S) / 2;
        [...g].sort(byYear).forEach((d, level) => items.push({ id: d.id, x, level, s: S }));
        if (big) labels.push({ x: cursor + slot / 2, text: `${name} ×${g.length}`, anchor: "middle" });
        cursor += slot;
      }
    } else if (step === 3) {
      for (const [yr, g] of d3.group(list, (d) => d.pub ?? "n.d.")) {
        const col = yr === "n.d." ? YEARS.length + 1 : yr - YEARS[0];
        [...g].sort(byOutcomeThenYear).forEach((d, level) =>
          items.push({ id: d.id, x: x0 + col * colW + (colW - s3) / 2, level, s: s3 }));
      }
    } else if (step === 4) {
      const ev = list.filter((d) => d.focus === "Event"), tr = list.filter((d) => d.focus === "Trend");
      waffle(ev, x0, c4);
      waffle(tr, xTrend, c4);
      if (list.length) {
        labels.push({ x: x0, text: `One event · ${ev.length}`, anchor: "start" });
        labels.push({ x: xTrend, text: `${phone ? "Trend" : "Trend over years"} · ${tr.length}`, anchor: "start" });
      }
    }
    const levels = d3.max(items, (d) => d.level + 1) ?? 1;
    return { items, labels, height: levels * ((items[0]?.s ?? S) + G) };
  }

  const steps = {};
  for (const step of [1, 2, 3, 4, 5]) {
    steps[step] = {};
    for (const row of ROWS) steps[step][row.key] = arrange(step, [...(byKind.get(row.key) ?? [])].sort(byOutcomeThenYear));
  }

  // Reserve each row's tallest height across all steps, so the page never jumps.
  const bands = {};
  let y = 0;
  for (const row of ROWS) {
    const maxH = Math.max(ROW_MIN, ...[1, 2, 3, 4, 5].map((st) => steps[st][row.key].height));
    bands[row.key] = { top: y, baseline: y + TOP + maxH, count: byKind.get(row.key)?.length ?? 0 };
    y = bands[row.key].baseline + BELOW;
  }

  const tb = bands.tornado.baseline;
  const ghosts = d3.range(phone ? cols : GHOSTS).map((i) => ({ x: x0 + i * P, y: tb - P, s: S }));

  return { width, height: y + AXIS, x0, numX, colW, steps, bands, ghosts };
}

// ---- Chart ----
export function createQ4Chart(container, studies) {
  const rowOf = Object.fromEntries(ROWS.map((r) => [r.key, r]));
  const fillOf = (d) => ({ more: rowOf[d.kind].color, less: "#777", none: "#bdbdbd", inconclusive: "#fff" }[d.outcome] ?? "#ddd");
  const strokeOf = (d) => (d.outcome === "inconclusive" ? "#999" : "none");

  container.replaceChildren();
  container.classList.add("q4");
  const root = d3.select(container);

  // legend (only outcomes that occur)
  const present = new Set(studies.map((d) => d.outcome));
  const legend = root.append("div").attr("class", "q4-legend");
  const legendItems = [
    { key: "more", label: "More likely or more severe", style: "background:#888" },
    { key: "less", label: "Less likely or less severe", style: "background:#777" },
    { key: "none", label: "No discernible human influence", style: "background:#bdbdbd" },
    { key: "inconclusive", label: "Insufficient data / inconclusive", style: "background:#fff;border:1px solid #999" },
    { key: "ghost", label: "No studies", style: "border:1px dashed #9aa9bd" }
  ].filter((d) => d.key === "ghost" || present.has(d.key));
  legend.selectAll("span.item").data(legendItems).join("span").attr("class", "item")
    .html((d) => `<i style="${d.style}"></i>${d.label}`);

  const svg = root.append("svg").attr("class", "q4-svg");
  const gRowLabels = svg.append("g");
  const gGhosts = svg.append("g").attr("class", "ghosts");
  const gSquares = svg.append("g");
  const gStepLabels = svg.append("g");

  const tip = root.append("div").attr("class", "q4-tip").style("opacity", 0);
  const panel = root.append("div").attr("class", "q4-detail");

  let layout = null, step = null, pinned = null, revealed = false;
  let focus = []; // rows in the spotlight; empty = all of them

  const spotlight = () => root.selectAll("[data-row]")
    .classed("is-dim", function () { return focus.length > 0 && !focus.includes(this.dataset.row); });
  const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---- static parts (redrawn only when the width changes) ----
  function drawStatic() {
    svg.attr("width", layout.width).attr("height", layout.height).attr("viewBox", [0, 0, layout.width, layout.height]);

    gRowLabels.selectAll("g.row-label").data(ROWS, (d) => d.key).join((enter) => {
      const g = enter.append("g").attr("class", "row-label").attr("data-row", (d) => d.key);
      g.append("text").attr("class", "q4-row-name");
      g.append("text").attr("class", "q4-row-count");
      g.append("line").attr("class", "q4-baseline");
      return g;
    }).each(function (row) {
      const b = layout.bands[row.key];
      const g = d3.select(this);
      g.select(".q4-row-name").attr("x", 0).attr("y", b.baseline - 18).attr("fill", row.color).text(row.label);
      g.select(".q4-row-count").attr("x", 0).attr("y", b.baseline - 2)
        .text(`${b.count} ${b.count === 1 ? "study" : "studies"}`);
      g.select(".q4-baseline").attr("x1", layout.x0).attr("x2", layout.width - 8)
        .attr("y1", b.baseline + 0.5).attr("y2", b.baseline + 0.5);
    });

    gGhosts.selectAll("rect").data(layout.ghosts).join("rect").attr("data-row", "tornado")
      .attr("x", (d) => d.x).attr("y", (d) => d.y).attr("width", (d) => d.s).attr("height", (d) => d.s)
      .attr("fill", "none").attr("stroke", "#9aa9bd").attr("stroke-dasharray", "3,2")
      .style("opacity", revealed ? 1 : 0);
  }

  // ---- squares + per-step labels ----
  function draw(newStep, { animate }) {
    const anim = animate && !reduceMotion();
    const OUT = anim ? 200 : 0, MOVE = anim ? 850 : 0, IN = anim ? 300 : 0;

    const pos = new Map();
    for (const row of ROWS) {
      const b = layout.bands[row.key];
      for (const it of layout.steps[newStep][row.key].items) {
        pos.set(it.id, { x: it.x, y: b.baseline - (it.level + 1) * (it.s + G) + G, s: it.s });
      }
    }

    const rects = gSquares.selectAll("rect.study").data(studies, (d) => d.id).join((enter) =>
      enter.append("rect")
        .attr("class", "study")
        .attr("data-row", (d) => d.kind)
        .attr("tabindex", 0)
        .attr("role", "button")
        .attr("aria-label", (d) => `${d.name} (${d.period}): ${d.outcomeLabel}. Open details.`)
        .attr("fill", fillOf)
        .attr("stroke", strokeOf)
        .attr("x", (d) => pos.get(d.id).x).attr("y", (d) => pos.get(d.id).y)
        .attr("width", (d) => pos.get(d.id).s).attr("height", (d) => pos.get(d.id).s)
        .style("opacity", revealed ? 1 : 0)
        .on("mouseenter", showTip).on("mousemove", moveTip).on("mouseleave", hideTip)
        .on("focus", (e, d) => showTip(e, d)).on("blur", hideTip)
        .on("click", (e, d) => { e.stopPropagation(); pin(pinned === d.id ? null : d.id); })
        .on("keydown", (e, d) => {
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pin(pinned === d.id ? null : d.id); }
        }));

    rects.transition("move").delay(OUT).duration(MOVE).ease(d3.easeCubicInOut)
      .attr("x", (d) => pos.get(d.id).x).attr("y", (d) => pos.get(d.id).y)
      .attr("width", (d) => pos.get(d.id).s).attr("height", (d) => pos.get(d.id).s);

    // labels and axes: fade out before the move, fade in after it
    gStepLabels.selectAll("g.step-labels").interrupt().transition().duration(OUT).style("opacity", 0).remove();
    const gl = gStepLabels.append("g").attr("class", "step-labels").style("opacity", 0);
    drawStepLabels(gl, newStep, anim ? OUT + MOVE : 0, anim);
    spotlight();
    gl.transition().delay(OUT + MOVE).duration(IN).style("opacity", 1);
  }

  function drawStepLabels(gl, s, delay, anim) {
    for (const row of ROWS) {
      const b = layout.bands[row.key];
      for (const l of layout.steps[s][row.key].labels) {
        gl.append("text").attr("class", "q4-step-label").attr("data-row", row.key).attr("x", l.x).attr("y", b.baseline + 16)
          .attr("text-anchor", l.anchor).text(l.text);
      }
    }
    const tb = layout.bands.tornado.baseline;
    if (s === 3) {
      // year axis under the last row
      const b = layout.bands[ROWS.at(-1).key];
      const ticks = [2007, 2010, 2015, 2020, 2024].map((yr) => ({ x: layout.x0 + (yr - YEARS[0]) * layout.colW + layout.colW / 2, t: `${yr}` }));
      ticks.push({ x: layout.x0 + (YEARS.length + 1) * layout.colW + layout.colW / 2, t: "n.d." });
      gl.selectAll("text.q4-axis").data(ticks).join("text").attr("class", "q4-axis")
        .attr("x", (d) => d.x).attr("y", b.baseline + 16).attr("text-anchor", "middle").text((d) => d.t);
      gl.append("text").attr("class", "q4-empty-note").attr("data-row", "tornado").attr("x", layout.x0 + layout.ghosts.length * P + 12).attr("y", tb - P / 2 + 1)
        .text(layout.width < 480 ? "No studies" : "No studies to place on the timeline.");
    }
    if (s === 5) {
      for (const row of ROWS) {
        const f = FREQUENCY[row.key];
        const b = layout.bands[row.key];
        const g = gl.append("g").attr("data-row", row.key).attr("transform", `translate(${layout.numX},${b.baseline})`);
        const caption = (y) => {
          const t = g.append("text").attr("class", "q4-freq-caption").attr("y", y);
          f.caption.forEach((line, i) => t.append("tspan").attr("x", 0).attr("dy", i ? 13 : 0).text(line));
        };
        if (f.value == null) { caption(-10); continue; }
        const num = g.append("text").attr("class", "q4-freq-num").attr("y", -36).attr("fill", row.color);
        caption(-19);
        const fmt = (v) => `≈${d3.format(",")(v)}`;
        if (!anim) { num.text(fmt(f.value)); continue; }
        num.text(fmt(0));
        // tornadoes count up last, after the others finish: the punchline
        const extra = row.key === "tornado" ? 1400 : 0;
        num.transition().delay(delay + extra).duration(1200).tween("text", () => {
          const i = d3.interpolateRound(0, f.value);
          return (t) => num.text(fmt(i(t)));
        });
      }
    }
  }

  // ---- first appearance: squares drop in row by row, then the empty tornado row ----
  function reveal(animate) {
    revealed = true;
    const anim = animate && !reduceMotion();
    const order = new Map();
    let i = 0;
    for (const row of ROWS) {
      for (const it of layout.steps[1][row.key].items) order.set(it.id, i++);
    }
    const sq = gSquares.selectAll("rect.study");
    if (!anim) {
      sq.style("opacity", 1);
      gGhosts.selectAll("rect").style("opacity", 1);
      return;
    }
    sq.attr("transform", "translate(0,-12)")
      .transition("reveal").delay((d) => order.get(d.id) * 30).duration(350).ease(d3.easeCubicOut)
      .style("opacity", 1).attr("transform", "translate(0,0)");
    gGhosts.selectAll("rect").transition("reveal").delay(i * 30 + 250).duration(600).style("opacity", 1);
  }

  // ---- hover tooltip + click to pin ----
  function showTip(event, d) {
    tip.style("opacity", 1).text(`${d.name} (${d.period}) · ${d.outcomeLabel}. Click for details.`);
    moveTip(event);
  }
  function moveTip(event) {
    const box = container.getBoundingClientRect();
    let x, y;
    if (event.clientX != null && event.type !== "focus") { x = event.clientX - box.left; y = event.clientY - box.top; }
    else { const r = event.target.getBoundingClientRect(); x = r.left - box.left + r.width / 2; y = r.top - box.top; }
    tip.style("left", `${Math.min(x + 12, box.width - 260)}px`).style("top", `${y + 16}px`);
  }
  function hideTip() { tip.style("opacity", 0); }

  function pin(id) {
    pinned = id;
    gSquares.selectAll("rect.study").classed("pinned", (d) => d.id === id);
    renderPanel();
  }
  svg.on("click", () => pin(null));

  function renderPanel() {
    const d = studies.find((s) => s.id === pinned);
    panel.selectAll("*").remove();
    panel.classed("is-empty", !d);
    if (!d) {
      panel.append("p").text("Hover over a square to see the study; click it to pin the details and a link to the paper.");
      return;
    }
    panel.append("button").attr("class", "q4-close").attr("aria-label", "Close").text("×").on("click", () => pin(null));
    panel.append("p").attr("class", "q4-detail-kicker").text(`${rowOf[d.kind].label} · ${d.period} · published ${d.pub ?? "n.d."} · ${d.focus === "Trend" ? "trend study" : "single-event study"}`);
    panel.append("h4").text(d.name);
    const outcome = panel.append("p").attr("class", "q4-detail-outcome").text(d.outcomeLabel);
    if (d.link) outcome.append("a").attr("href", d.link).attr("target", "_blank").attr("rel", "noopener").text("Read the study ↗");
    if (d.summary && d.summary !== "NA") panel.append("p").attr("class", "q4-detail-summary").text(d.summary);
    panel.append("p").attr("class", "q4-detail-cite").text(d.citation);
  }

  // ---- public API ----
  return {
    resize() {
      const w = container.clientWidth;
      if (!w || (layout && w === layout.width)) return;
      layout = computeLayout(studies, w);
      drawStatic();
      draw(step ?? 1, { animate: false });
    },
    setState(newStep, newFocus) {
      focus = newFocus;
      spotlight();
      if (newStep === step) return;
      const first = step === null;
      step = newStep;
      if (!layout) return;
      if (!revealed) {
        draw(step, { animate: false });
        reveal(first && step === 1);
      } else {
        draw(step, { animate: true });
      }
    },
    init() {
      layout = computeLayout(studies, container.clientWidth || 900);
      drawStatic();
      draw(step ?? 1, { animate: false });
      renderPanel();
      // reduced motion, or a step was already reached before the data arrived: just show everything
      if (reduceMotion() || step !== null) reveal(false);
    }
  };
}
