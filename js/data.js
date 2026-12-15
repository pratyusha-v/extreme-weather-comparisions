// Data loading and shaping. Everything the charts draw is built here.
import * as d3 from "https://cdn.jsdelivr.net/npm/d3@7/+esm";

// ---- Settings ----
export const config = {
  base: "1960s",                 // baseline decade: every bar is % change from this
  decades: ["1960s", "1970s", "1980s", "1990s", "2000s", "2010s", "2020s"],
  verdictDecade: "2010s",        // last FULL decade; 2020s is partial so it doesn't decide the verdict
  partialDecade: "2020s",
  threshold: 25                  // ± this many % = "roughly flat"
};

export const yearRange = { start: 1900, end: 2025 };

// ---- Loaders ----

// The two big files are used by Q1 and Q3, so each is downloaded once and shared.
const once = (load) => { let p; return () => (p ??= load()); };
export const tornadoRows = once(() => d3.csv("data/tornadosq1.csv", d3.autoType));
export const hurricaneText = once(() => d3.text("data/hurricanesq1.csv"));

// The file has 6 lines of notes above the real header, so skip to the "Decade" line.
async function loadHeat() {
  const text = await d3.text("data/heatq1.csv");
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => l.startsWith("Decade"));
  const rows = d3.csvParse(lines.slice(start).join("\n"))
    .filter((d) => /^\d{4}s$/.test(d.Decade));
  return new Map(rows.map((d) => [d.Decade, +d["Frequency (average number of heat waves per year)"]]));
}

// HURDAT2 is not a normal CSV: a header line per storm ("AL011851, UNNAMED, 14,")
// followed by one line per 6-hour reading. Column 3 is the status (TS, HU, ...).
// We keep one object per storm, note the strongest status it reached, and how long it
// stayed at tropical-storm strength.
async function loadStorms() {
  const text = await hurricaneText();
  const out = [];
  let current = null;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const p = line.split(",").map((s) => s.trim());
    if (/^[A-Z]{2}\d{6}$/.test(p[0])) {
      current = { id: p[0], name: p[1], year: +p[0].slice(4), namedStorm: false, hurricane: false, tsPeriods: 0 };
      out.push(current);
      continue;
    }
    const time = p[1], status = p[3], wind = +p[6];
    if (["TS", "HU", "SS"].includes(status)) current.namedStorm = true; // tropical/subtropical storm or stronger
    if (status === "HU") current.hurricane = true;
    // Duration at tropical-storm strength (Landsea et al. 2010): count the regular 6-hourly
    // readings (skipping extra landfall/peak points) where the storm is TS/HU/SS with winds >= 34 kt.
    if (["TS", "HU", "SS"].includes(status) && wind >= 34 && ["0000", "0600", "1200", "1800"].includes(time)) {
      current.tsPeriods++;
    }
  }
  return out;
}

// sg === 1 keeps one row per tornado (multi-state tornadoes also have extra state-segment rows).
// mag: 0–5 = EF rating, -9 = unrated.
async function loadTornadoes() {
  const rows = await tornadoRows();
  return rows.filter((d) => d.sg === 1);
}

// NIFC yearly totals: one row per year (year, fires, acres), 1983-2025.
// NIFC posts no official data before 1983, so earlier years are "not recorded".
async function loadWildfire() {
  const rows = await d3.csv("data/wildfireq1.csv", d3.autoType);
  return new Map(rows.map((d) => [d.year, d]));
}

// ---- Helpers ----

// "Long-lived" storm, following Landsea et al. (2010): more than 2 days (8 six-hour periods)
// at tropical-storm strength or stronger.
export const longLived = (d) => d.namedStorm && d.tsPeriods > 8;

export function decadeOf(year) {
  return `${Math.floor(year / 10) * 10}s`;
}

// Average events per year, by decade.
// rows: one row per event. yearOf: how to get the year. test: which rows count.
// Divides by the number of years actually present, so the partial 2020s is fair.
export function decadeRate(rows, yearOf, test = () => true) {
  const years = d3.rollup(rows, (v) => new Set(v.map(yearOf)).size, (d) => decadeOf(yearOf(d)));
  const hits = d3.rollup(rows.filter(test), (v) => v.length, (d) => decadeOf(yearOf(d)));
  return new Map(
    config.decades.map((dec) => [dec, years.has(dec) ? (hits.get(dec) ?? 0) / years.get(dec) : NaN])
  );
}

// Count per year. A year counts as "recorded" if the dataset has any rows for it at all,
// so a year with 0 hurricanes shows as a real 0, not as missing (null).
export function yearlyCounts(rows, yearOf, test = () => true) {
  const recorded = new Set(rows.map(yearOf));
  const hits = d3.rollup(rows.filter(test), (v) => v.length, yearOf);
  return new Map(
    d3.range(yearRange.start, yearRange.end + 1).map((y) => [y, recorded.has(y) ? hits.get(y) ?? 0 : null])
  );
}

// The same two helpers for data that is already yearly totals (wildfire), not one row per event.
// Average of the yearly values in each decade (only years present).
export function decadeMean(byYear, key) {
  const groups = d3.rollup([...byYear.values()], (v) => d3.mean(v, (d) => d[key]), (d) => decadeOf(d.year));
  return new Map(config.decades.map((dec) => [dec, groups.get(dec) ?? NaN]));
}

// Year -> value for the count chart (null = not recorded).
export function yearlyFromTotals(byYear, key) {
  return new Map(
    d3.range(yearRange.start, yearRange.end + 1).map((y) => [y, byYear.has(y) ? byYear.get(y)[key] : null])
  );
}

// ---- Build everything the charts need ----
export async function loadAll() {
  const [heatRate, storms, tornadoes, wildfire] =
    await Promise.all([loadHeat(), loadStorms(), loadTornadoes(), loadWildfire()]);

  // % chart data.
  // raw   = what a headline would count
  // clean = the count once known record-keeping bias is removed
  // base  = the decade this row is compared with (default: config.base)
  const series = [
    {
      key: "heat",
      label: "Heat waves",
      unit: "heat waves per year (EPA)",
      color: "#d6604d",
      raw: heatRate,
      clean: heatRate,
      cleanNote: "Nothing filtered. EPA notes part of the rise may come from cities growing around its stations"
    },
    {
      key: "tornado",
      label: "Tornadoes",
      unit: "tornadoes per year (SPC)",
      color: "#5e7fa8",
      raw: decadeRate(tornadoes, (d) => d.yr),
      clean: decadeRate(tornadoes, (d) => d.yr, (d) => d.mag >= 1),
      cleanNote: "EF1 and stronger only, using NOAA's own rating in the file"
    },
    {
      key: "hurricane",
      label: "Atlantic storms",
      unit: "named storms per year (HURDAT2)",
      color: "#3f9c8f",
      raw: decadeRate(storms, (d) => d.year, (d) => d.namedStorm),
      clean: decadeRate(storms, (d) => d.year, longLived),
      cleanNote: "Storms lasting more than 2 days (Landsea et al. 2010 method)"
    },
    {
      key: "wildfire",
      label: "Wildfires",
      unit: "fires per year (NIFC) · vs 1990s",
      color: "#c08a2b",
      base: "1990s",                 // NIFC has no official data before 1983
      raw: decadeMean(wildfire, "fires"),
      clean: decadeMean(wildfire, "fires"),
      cleanNote: "No filter. NIFC has no official data before 1983, so this row starts in the 1990s"
    },
    {
      key: "acres",
      label: "Acres burned",
      unit: "acres per year (NIFC) · vs 1990s",
      color: "#8a6420",
      base: "1990s",
      raw: decadeMean(wildfire, "acres"),
      clean: decadeMean(wildfire, "acres"),
      cleanNote: "No filter. Size, not frequency: shown because fewer fires burn more land"
    }
  ].map((s) => {
    const base = s.base ?? config.base;
    const firstIndex = config.decades.indexOf(base);
    // decades before the row's own baseline are NaN, which the chart leaves blank
    const pct = (m, dec) =>
      config.decades.indexOf(dec) < firstIndex ? NaN : (m.get(dec) / m.get(base) - 1) * 100;
    const v = pct(s.clean, config.verdictDecade);
    return {
      ...s,
      base,
      bars: config.decades.map((decade) => ({
        key: s.key,
        decade,
        raw: pct(s.raw, decade),
        clean: pct(s.clean, decade),
        partial: decade === config.partialDecade
      })),
      verdict: v > config.threshold ? "Rising" : v < -config.threshold ? "Falling" : "Roughly flat",
      verdictPct: v
    };
  });

  // Count chart data.
  const meta = Object.fromEntries(series.map((s) => [s.key, s]));
  const decadeIndex = (y) => Math.floor((y - yearRange.start) / 10); // 0 for 1900s, 1 for 1910s ...

  const yearly = (key, unit, raw, clean, yFormat) => ({
    key, unit, kind: "yearly", yFormat,
    label: meta[key].label, color: meta[key].color, cleanNote: meta[key].cleanNote,
    rows: [...raw.keys()].map((year) => ({
      year,
      decade: decadeOf(year),
      shade: decadeIndex(year) % 2,            // alternates per decade
      raw: raw.get(year),
      clean: clean.get(year),
      recorded: raw.get(year) !== null
    }))
  });

  const countSeries = [
    {
      key: "heat", kind: "decade",
      label: meta.heat.label, color: meta.heat.color, cleanNote: meta.heat.cleanNote,
      unit: "avg heat waves per year · decade averages only (EPA has no yearly counts)",
      rows: d3.range(yearRange.start, yearRange.end + 1, 10).map((start) => {
        const decade = decadeOf(start);
        const value = heatRate.get(decade) ?? null;
        return { year: start, end: Math.min(start + 10, yearRange.end + 1), decade,
                 shade: decadeIndex(start) % 2, raw: value, clean: value, recorded: value !== null };
      })
    },
    yearly("tornado", "tornadoes per year (SPC)",
      yearlyCounts(tornadoes, (d) => d.yr),
      yearlyCounts(tornadoes, (d) => d.yr, (d) => d.mag >= 1)),
    yearly("hurricane", "named storms per year (HURDAT2)",
      yearlyCounts(storms, (d) => d.year, (d) => d.namedStorm),
      yearlyCounts(storms, (d) => d.year, longLived)),
    yearly("wildfire", "fires per year (NIFC)",
      yearlyFromTotals(wildfire, "fires"),
      yearlyFromTotals(wildfire, "fires"), "~s"),   // "~s": 50k, 10M
    yearly("acres", "acres burned per year (NIFC)",
      yearlyFromTotals(wildfire, "acres"),
      yearlyFromTotals(wildfire, "acres"), "~s")
  ];

  // Shared y-scale for the % chart: same scale on every row makes the shapes comparable.
  const all = series.flatMap((s) => s.bars.flatMap((b) => [b.raw, b.clean])).filter(Number.isFinite);
  const yDomain = [Math.min(0, d3.min(all)) - 35, d3.max(all) + 25];

  return { series, countSeries, yDomain };
}
