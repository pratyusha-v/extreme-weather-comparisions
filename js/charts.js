// Chart builders. Each function returns a DOM element; main.js puts it on the page.
import * as d3 from "https://cdn.jsdelivr.net/npm/d3@7/+esm";
import * as Plot from "https://cdn.jsdelivr.net/npm/@observablehq/plot@0.6/+esm";
import { html } from "https://cdn.jsdelivr.net/npm/htl@0.3/+esm";
import { config, yearRange } from "./data.js";

const labelWidth = 190;

// ---- One row of the count chart ----
function countRow(s, { showX, step, chartWidth }) {
  const v = step === 1 ? "raw" : "clean";
  const rows = s.rows.map((d) => ({ ...d, x1: d.year, x2: d.end ?? d.year + 1 }));
  const recorded = rows.filter((d) => d.recorded);
  const yMax = d3.max(recorded, (d) => d.raw) * 1.12;

  // decade shades: the row color, and a lighter version of it
  const shades = [s.color, d3.color(s.color).brighter(0.9).formatHex()];

  // contiguous runs of missing years -> one "Not recorded" band each
  const gaps = [];
  for (const d of rows) {
    if (d.recorded) continue;
    const last = gaps.at(-1);
    if (last && last.x2 === d.x1) last.x2 = d.x2; else gaps.push({ x1: d.x1, x2: d.x2 });
  }

  // decade averages of whichever value is showing (yearly rows only)
  const decadeAvg = s.kind === "yearly"
    ? d3.rollups(recorded, (g) => d3.mean(g, (d) => d[v]), (d) => d.decade)
        .map(([decade, avg]) => ({ decade, avg, x1: +decade.slice(0, 4), x2: Math.min(+decade.slice(0, 4) + 10, yearRange.end + 1) }))
    : [];

  const inset = s.kind === "decade" ? 3 : 0.5;

  return Plot.plot({
    width: chartWidth,
    height: showX ? 150 : 122,
    marginLeft: 48, marginRight: 20, marginTop: 12, marginBottom: showX ? 28 : 6,
    x: { domain: [yearRange.start, yearRange.end + 1], label: null, axis: showX ? "bottom" : null,
         ticks: d3.range(yearRange.start, yearRange.end + 2, 10), tickFormat: (d) => `${d}` },
    y: { domain: [0, yMax], label: null, ticks: 3, grid: true },
    marks: [
      // grey "Not recorded" bands
      Plot.rect(gaps, { x1: "x1", x2: "x2", y1: 0, y2: yMax, fill: "#f1f1f1" }),
      Plot.text(gaps, { x: (d) => (d.x1 + d.x2) / 2, y: yMax / 2, text: () => "Not recorded", fill: "#999", fontSize: 11 }),

      // raw bars: decade-shaded at step 1, grey ghost after
      Plot.rectY(recorded, {
        x1: "x1", x2: "x2", y: "raw", insetLeft: inset, insetRight: inset,
        fill: step === 1 ? (d) => shades[d.shade] : "#cfcfcf"
      }),
      // front bars: at step 1 they sit exactly on the raw bars; from step 2 they show the cleaned count.
      // Drawing them at every step keeps the SVG structure the same, so the step change can animate
      // the bars shrinking into place (see morph.js).
      Plot.rectY(recorded, {
        x1: "x1", x2: "x2", y: v, insetLeft: inset, insetRight: inset,
        fill: (d) => shades[d.shade],
        title: step === 1
          ? (d) => `${s.kind === "decade" ? d.decade : d.year}: ${d3.format(",.1~f")(d.raw)}`
          : (d) => `${s.kind === "decade" ? d.decade : d.year}: ${d3.format(",.1~f")(d.clean)} (was ${d3.format(",.1~f")(d.raw)})`,
        tip: true
      }),

      // decade-average line across each decade
      Plot.ruleY(decadeAvg, { y: "avg", x1: "x1", x2: "x2", stroke: "#222", strokeWidth: 1.5 }),

      Plot.ruleY([0])
    ]
  });
}

// ---- One row of the % chart ----
function rowChart(s, { showX, step, chartWidth, yDomain }) {
  const fmt = (d) => `${d > 0 ? "+" : ""}${Math.round(d)}%`;
  const v = step === 1 ? "raw" : "clean"; // which number gets a label
  const labelled = s.bars.filter((d) => d.decade !== config.base);
  return Plot.plot({
    width: chartWidth,
    height: showX ? 150 : 122,
    marginLeft: 48,
    marginRight: 20,
    marginTop: 16,
    marginBottom: showX ? 28 : 6,
    x: { domain: config.decades, label: null, axis: showX ? "bottom" : null, padding: 0.3 },
    y: { domain: yDomain, label: null, ticks: 3, tickFormat: fmt, grid: true },
    marks: [
      // raw bars: solid at step 1, a faint "ghost" afterwards so the drop is visible
      Plot.barY(s.bars, {
        x: "decade",
        y: "raw",
        fill: step === 1 ? s.color : "#bdbdbd",
        fillOpacity: step === 1 ? 1 : 0.45
      }),
      // front bars: on top of the raw bars at step 1, the cleaned value from step 2
      // (always drawn so the step change can animate; see morph.js)
      Plot.barY(s.bars, { x: "decade", y: v, fill: s.color }),
      // dashed outline marks the partial decade
      Plot.barY(s.bars.filter((d) => d.partial), {
        x: "decade", y: v, fill: "none", stroke: "white", strokeDasharray: "3,3"
      }),
      Plot.ruleY([0]),
      Plot.text(labelled.filter((d) => d[v] >= 0), { x: "decade", y: v, text: (d) => fmt(d[v]), dy: -7, fontSize: 10 }),
      Plot.text(labelled.filter((d) => d[v] < 0), { x: "decade", y: v, text: (d) => fmt(d[v]), dy: 8, fontSize: 10 }),
      Plot.text([config.base], { x: (d) => d, y: 0, text: () => "baseline", dy: -7, fontSize: 10, fill: "#888" })
    ]
  });
}

// ---- Shared row label column ----
function rowLabel(s, step, extra = "") {
  return html`<div class="row-label">
    <div class="row-name">${s.label}</div>
    <div class="row-unit">${s.unit}</div>
    <div class="row-note">${step >= 2 ? s.cleanNote : ""}</div>
    ${extra}
  </div>`;
}

// ---- Count chart (yearly counts, 1900–2025) ----
export function countChart(countSeries, { step, width }) {
  const chartWidth = Math.max(320, width - labelWidth);
  const rows = countSeries.map((s) => html`<div class="chart-row">
    ${rowLabel(s, step)}
    ${countRow(s, { showX: true, step, chartWidth })}
  </div>`);

  return html`<figure class="chart">
    ${rows}
    <figcaption>
      Each row has its own scale (counts can't share an axis). Bars alternate shade by decade; the dark line is the decade average.
      Grey = not recorded in this dataset: tornado records start 1950, EPA heat-wave data starts 1961 and comes only as decade averages.
      A 0 is a real zero (e.g. a season with no hurricanes), not missing data.
    </figcaption>
  </figure>`;
}

// ---- % chart (decade averages vs the 1960s) ----
export function pctChart(series, yDomain, { step, width }) {
  const chartWidth = Math.max(320, width - labelWidth);
  const chip = (s) => step === 3
    ? html`<span class="chip" style="background:${s.verdict === "Rising" ? s.color : "#e6e6e6"};color:${s.verdict === "Rising" ? "white" : "#333"}">
        ${s.verdict === "Rising" ? "↑" : s.verdict === "Falling" ? "↓" : "→"} ${s.verdict}</span>`
    : "";

  const rows = series.map((s, i) => html`<div class="chart-row">
    ${rowLabel(s, step, chip(s))}
    ${rowChart(s, { showX: i === series.length - 1, step, chartWidth, yDomain })}
  </div>`);

  const scoreboard = html`<div class="scoreboard">
    <b>Scoreboard:</b>
    ${series.map((s) => html`<span>${s.label}: <b>${step === 3 ? s.verdict : "?"}</b></span>`)}
    <span class="muted">Wildfire: (coming)</span>
  </div>`;

  return html`<figure class="chart">
    ${rows}
    ${scoreboard}
    <figcaption>
      Bars show average events per year in each decade, as % change from the ${config.base}.
      Verdict uses the ${config.verdictDecade} (last full decade); ±${config.threshold}% counts as roughly flat
      (our own threshold for readability, not a scientific test).
      ${config.partialDecade} (dashed) is partial: heat through 2023, storms and tornadoes through 2025.
      Sources: EPA Climate Change Indicators (heat waves), NOAA HURDAT2 (Atlantic storms), NOAA SPC (tornadoes); see Methods &amp; sources below.
    </figcaption>
  </figure>`;
}
