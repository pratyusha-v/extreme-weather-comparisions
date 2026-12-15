// Chart builders. Each function returns a DOM element; main.js puts it on the page.
import * as d3 from "https://cdn.jsdelivr.net/npm/d3@7/+esm";
import * as Plot from "https://cdn.jsdelivr.net/npm/@observablehq/plot@0.6/+esm";
import { html } from "https://cdn.jsdelivr.net/npm/htl@0.3/+esm";
import { config, yearRange } from "./data.js";

// Wider label column when there's room, so the notes take fewer lines.
const labelWidthFor = (width) => (width >= 760 ? 230 : 190);

// Row height that lets all rows fit in the window while the chart is pinned.
// reserve = space for everything that isn't a row (caption, scoreboard, axis).
const fitRow = (viewport, reserve, count, min, max) =>
  Math.round(Math.max(min, Math.min(max, (viewport - reserve) / count)));

// ---- One row of the count chart ----
function countRow(s, { showX, step, chartWidth, height }) {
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

  // decade averages of whichever value is showing (yearly rows only);
  // each line spans the first to the last recorded year, so the 1980s fire line starts at 1983
  const decadeAvg = s.kind === "yearly"
    ? d3.rollups(recorded, (g) => ({
        avg: d3.mean(g, (d) => d[v]),
        x1: d3.min(g, (d) => d.year),
        x2: d3.max(g, (d) => d.year) + 1
      }), (d) => d.decade).map(([decade, g]) => ({ decade, ...g }))
    : [];

  const when = (d) => (s.kind === "decade" ? d.decade : d.year);
  const num = d3.format(",.1~f");

  const inset = s.kind === "decade" ? 3 : 0.5;

  return Plot.plot({
    width: chartWidth,
    height,
    marginLeft: 48, marginRight: 20, marginTop: 12, marginBottom: showX ? 28 : 6,
    x: { domain: [yearRange.start, yearRange.end + 1], label: null, axis: showX ? "bottom" : null,
         ticks: d3.range(yearRange.start, yearRange.end + 2, 10), tickFormat: (d) => `${d}` },
    y: { domain: [0, yMax], label: null, ticks: 3, grid: true, tickFormat: s.yFormat },
    marks: [
      // grey "Not recorded" bands
      Plot.rect(gaps, { x1: "x1", x2: "x2", y1: 0, y2: yMax, fill: "#eae8e1" }),
      Plot.text(gaps, { x: (d) => (d.x1 + d.x2) / 2, y: yMax / 2, text: () => "Not recorded", fill: "#73716b", fontSize: 11 }),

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
        title: (d) => step === 1 || d.clean === d.raw
          ? `${when(d)}: ${num(d.raw)}`
          : `${when(d)}: ${num(d.clean)} (was ${num(d.raw)})`,
        tip: true
      }),

      // decade-average line across each decade
      Plot.ruleY(decadeAvg, { y: "avg", x1: "x1", x2: "x2", stroke: "#222", strokeWidth: 1.5 }),

      Plot.ruleY([0])
    ]
  });
}

// ---- One row of the % chart ----
function rowChart(s, { showX, step, chartWidth, yDomain, height }) {
  const fmt = (d) => `${d > 0 ? "+" : ""}${Math.round(d)}%`;
  const v = step === 1 ? "raw" : "clean"; // which number gets a label
  const shown = s.bars.filter((d) => Number.isFinite(d.raw));   // decades from the row's baseline on
  const labelled = shown.filter((d) => d.decade !== s.base);
  const missing = s.bars.filter((d) => !Number.isFinite(d.raw)).map((d) => d.decade);
  return Plot.plot({
    width: chartWidth,
    height: showX ? height + 22 : height,
    marginLeft: 48,
    marginRight: 20,
    marginTop: 16,
    marginBottom: showX ? 28 : 6,
    x: { domain: config.decades, label: null, axis: showX ? "bottom" : null, padding: 0.3 },
    y: { domain: yDomain, label: null, ticks: 3, tickFormat: fmt, grid: true },
    marks: [
      // raw bars: solid at step 1, a faint "ghost" afterwards so the drop is visible
      Plot.barY(shown, {
        x: "decade",
        y: "raw",
        fill: step === 1 ? s.color : "#bdbdbd",
        fillOpacity: step === 1 ? 1 : 0.45
      }),
      // front bars: on top of the raw bars at step 1, the cleaned value from step 2
      // (always drawn so the step change can animate; see morph.js)
      Plot.barY(shown, { x: "decade", y: v, fill: s.color }),
      // dashed outline marks the partial decade
      Plot.barY(shown.filter((d) => d.partial), {
        x: "decade", y: v, fill: "none", stroke: "white", strokeDasharray: "3,3"
      }),
      Plot.ruleY([0]),
      Plot.text(labelled.filter((d) => d[v] >= 0), { x: "decade", y: v, text: (d) => fmt(d[v]), dy: -7, fontSize: 10 }),
      Plot.text(labelled.filter((d) => d[v] < 0), { x: "decade", y: v, text: (d) => fmt(d[v]), dy: 8, fontSize: 10 }),
      Plot.text([s.base], { x: (d) => d, y: 0, text: () => "baseline", dy: -7, fontSize: 10, fill: "#73716b" }),
      // decades with no comparable data (wildfire rows)
      Plot.text(missing.length ? [missing[Math.floor((missing.length - 1) / 2)]] : [], {
        x: (d) => d, y: 0, text: () => "No official data before 1983", dy: -7, fontSize: 10, fill: "#73716b" })
    ]
  });
}

// ---- Shared row label column ----
function rowLabel(s, step, labelWidth, chip = "") {
  return html`<div class="row-label" style="width:${labelWidth}px">
    <div class="row-name">${s.label} ${chip}</div>
    <div class="row-unit">${s.unit}</div>
    <div class="row-note">${step >= 2 ? s.cleanNote : ""}</div>
  </div>`;
}

// ---- Count chart (yearly counts, 1900–2025) ----
export function countChart(countSeries, { step, width, viewport }) {
  const labelWidth = labelWidthFor(width);
  const chartWidth = Math.max(320, width - labelWidth);
  const height = fitRow(viewport, 168, countSeries.length, 106, 150);
  const rows = countSeries.map((s) => html`<div class="chart-row" data-key=${s.key}>
    ${rowLabel(s, step, labelWidth)}
    ${countRow(s, { showX: true, step, chartWidth, height })}
  </div>`);

  return html`<figure class="chart">
    ${rows}
    <figcaption>
      Each row has its own scale (counts can't share an axis). Bars alternate shade by decade; the dark line is the decade average.
      Grey = not recorded in this dataset: tornado records start 1950, EPA heat-wave data starts 1961 and comes only as decade averages,
      NIFC wildfire data starts 1983. NIFC's 1983–84 fire counts are far lower than later years; NIFC doesn't explain why, so treat them with caution.
      2004 excludes North Carolina state lands (NIFC note).
      A 0 is a real zero (e.g. a season with no hurricanes), not missing data.
    </figcaption>
  </figure>`;
}

// ---- % chart (decade averages vs the 1960s; wildfire rows vs the 1990s) ----
export function pctChart(series, yDomain, { step, width, viewport }) {
  const labelWidth = labelWidthFor(width);
  const chartWidth = Math.max(320, width - labelWidth);
  const height = fitRow(viewport, 215, series.length, 92, 122);
  const chip = (s) => step === 3
    ? html`<span class="chip" style="background:${s.verdict === "Rising" ? s.color : "#e6e6e6"};color:${s.verdict === "Rising" ? "white" : "#333"}">
        ${s.verdict === "Rising" ? "↑" : s.verdict === "Falling" ? "↓" : "→"} ${s.verdict}</span>`
    : "";

  const rows = series.map((s, i) => html`<div class="chart-row" data-key=${s.key}>
    ${rowLabel(s, step, labelWidth, chip(s))}
    ${rowChart(s, { showX: i === series.length - 1, step, chartWidth, yDomain, height })}
  </div>`);

  const scoreboard = html`<div class="scoreboard">
    <b>Scoreboard:</b>
    ${series.map((s) => html`<span>${s.label}: <b>${step === 3 ? s.verdict : "?"}</b></span>`)}
  </div>`;

  return html`<figure class="chart">
    ${rows}
    ${scoreboard}
    <figcaption>
      Bars show average events per year in each decade, as % change from the ${config.base}.
      Wildfire rows are compared with the 1990s instead, because NIFC has no official data before 1983.
      Verdict uses the ${config.verdictDecade} (last full decade); ±${config.threshold}% counts as roughly flat
      (our own threshold for readability, not a scientific test).
      ${config.partialDecade} (dashed) is partial: heat through 2023, the rest through 2025.
      Sources: EPA Climate Change Indicators (heat waves), NOAA HURDAT2 (Atlantic storms), NOAA SPC (tornadoes), NIFC (wildfires); see Methods &amp; sources below.
    </figcaption>
  </figure>`;
}
