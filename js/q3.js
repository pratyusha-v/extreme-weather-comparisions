// q3.js — "Was it worse in the past?"
// Usage:
//   const q3 = createQ3(document.querySelector("#q3-chart"), await loadQ3());
//   q3.setState(1, ["heat"]);   // step 1–5, and the rows to spotlight ([] = all)
import * as d3 from "https://cdn.jsdelivr.net/npm/d3@7/+esm";

const YEARS = [1850, 2025];
const INK = "#222";
const MUTED = "#6b6b6b";
const FADE = 0.25;     // opacity of bars that can't be compared with today
const DIM = 0.3;       // opacity of rows outside the spotlight
const MOVE = 800;      // ms

// ---------- data ----------

// shared: { tornadoRaw, hurricaneText }, values or promises. Q1 uses the same two big files,
// so main.js passes them in instead of downloading 16 MB twice.
export async function loadQ3(base = "data/", shared = {}) {
  const [heatRaw, fireRaw, tornadoRaw, hurricaneText] = await Promise.all([
    d3.csv(base + "heatq3.csv", d3.autoType),
    d3.csv(base + "wildfireq3.csv", d3.autoType),
    shared.tornadoRaw ?? d3.csv(base + "tornadosq1.csv", d3.autoType),
    shared.hurricaneText ?? d3.text(base + "hurricanesq1.csv")
  ]);

  const heat = heatRaw.map((d) => ({ year: d.year, value: d.heat_index }));

  // Two wildfire sources overlap in 1983–2000: old one before 1983, official one after.
  const wildfire = fireRaw
    .filter((d) => (d.year < 1983 ? d.source === "HSUS" : d.source === "NIFC"))
    .map((d) => ({ year: d.year, value: d.acres }));

  // sg === 1 keeps one row per tornado; mag >= 3 keeps EF3, EF4, EF5.
  const tornadoCounts = d3.rollup(
    tornadoRaw.filter((d) => d.sg === 1 && d.mag >= 3), (v) => v.length, (d) => d.yr);
  const tornado = d3.range(1950, 2026).map((year) => ({ year, value: tornadoCounts.get(year) ?? 0 }));

  return describeRows({ heat, wildfire, tornado, hurricane: majorLandfalls(hurricaneText) });
}

// HURDAT2: a header line per storm, then one line per position.
// "L" in column 3 is a landfall anywhere, so we also check it was in the mainland US.
function majorLandfalls(text) {
  const inMainlandUS = (lat, lon) => {
    const mexico = lon < -97 && lat < 25.8;
    const bahamas = lon > -79.9 && lat < 30;
    return lat >= 24.5 && !mexico && !bahamas;
  };
  // Frederic (1979) and Allen (1980) hit the US as major hurricanes but have
  // no "L" line in the file. NOAA's landfall list includes both.
  const storms = new Set(["AL111979", "AL041980"]);
  let id = null;
  for (const line of text.split(/\r?\n/)) {
    const p = line.split(",").map((s) => s.trim());
    if (/^AL\d{6}$/.test(p[0])) { id = p[0]; continue; }
    if (p[2] !== "L" || p[3] !== "HU") continue;
    if (+p[6] >= 96 && inMainlandUS(parseFloat(p[4]), -parseFloat(p[5]))) storms.add(id);
  }
  const counts = d3.rollup([...storms], (v) => v.length, (s) => +s.slice(4));
  return d3.range(1851, 2026).map((year) => ({ year, value: counts.get(year) ?? 0 }));
}

// reliableFrom = first year that can be compared with today
function describeRows(data) {
  return [
    { key: "heat", label: "Heat waves", unit: "heat wave index", color: "#d6604d",
      reliableFrom: 1895, fadeLabel: "", verdict: "The 1930s were worse",
      axisFormat: d3.format(".1f"), valueLabel: (v) => `index ${v.toFixed(2)}` },
    { key: "wildfire", label: "Wildfire", unit: "acres burned", color: "#c08a2b",
      reliableFrom: 1983, fadeLabel: "different counting method", verdict: "Worse now than in the 1980s",
      axisFormat: (v) => (v === 0 ? "0" : `${v / 1e6}M`), valueLabel: (v) => `${(v / 1e6).toFixed(1)}M acres` },
    { key: "tornado", label: "Strong tornadoes", unit: "EF3+ tornadoes", color: "#5e7fa8",
      reliableFrom: 1975, fadeLabel: "rated later, from news reports", verdict: "Not worse now",
      axisFormat: d3.format("d"), valueLabel: (v) => `${v} tornadoes` },
    { key: "hurricane", label: "Major hurricanes", unit: "US landfalls, Category 3+", color: "#3f9c8f",
      reliableFrom: 1901, fadeLabel: "empty coasts, some missed", verdict: "No clear change",
      axisFormat: d3.format("d"), valueLabel: (v) => `${v} landfall${v === 1 ? "" : "s"}` }
  ].map((row) => {
    const values = data[row.key];
    const reliable = values.filter((d) => d.year >= row.reliableFrom);
    const ranked = d3.sort(reliable, (d) => -d.value);
    const peak = d3.greatest(values, (d) => d.value);
    return {
      ...row,
      data: values,
      firstYear: values[0].year,
      lastYear: values[values.length - 1].year,
      record: ranked[0],
      fadedPeak: peak.year < row.reliableFrom ? peak : null,
      worst: reliable.filter((d) => d.value >= ranked[9].value)   // top 10, keeping ties
    };
  });
}

// ---------- which parts are visible at each step ----------

const rowVisible = (key, step) =>
  key === "wildfire" ? true : key === "heat" ? step >= 3 : step >= 4;

// Wildfire starts unfaded (Side B's version). Other rows arrive already faded.
const isFaded = (key, step) => key !== "wildfire" || step >= 2;

// ---------- chart ----------

export function createQ3(container, rows) {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let step = 1;
  let width = 0;
  let view = null;
  let focus = [];   // rows in the spotlight; empty = all of them

  function build() {
    if (!container.clientWidth) return;   // hidden tab: keep the last drawing
    width = container.clientWidth;
    const rowHeight = Math.max(125, Math.min(200, (window.innerHeight - 210) / rows.length));
    view = drawQ3(container, rows, width, rowHeight);
    view.update(step, 0, focus);
  }

  build();
  new ResizeObserver(() => {
    if (container.clientWidth && container.clientWidth !== width) build();   // redraw at the current step, no animation
  }).observe(container);

  return {
    redraw: build,   // for height changes, which the ResizeObserver does not see
    setState(next, nextFocus) {
      if (next === step && nextFocus.join() === focus.join()) return;
      step = next;
      focus = nextFocus;
      view.update(step, reduceMotion.matches ? 0 : MOVE, focus);
    }
  };
}

function drawQ3(container, rows, width, rowHeight) {
  const margin = { top: 10, right: 16, bottom: 30, left: 44 };
  const plotTop = 46;
  const plotBottom = rowHeight - 34;
  const height = margin.top + rowHeight * rows.length + margin.bottom;
  const narrow = width < 600;

  d3.select(container).selectAll("svg").remove();
  const svg = d3.select(container).append("svg")
    .attr("width", width)
    .attr("height", height)
    .attr("viewBox", [0, 0, width, height])
    .attr("role", "img")
    .attr("aria-label", "Timeline of heat waves, wildfire, strong tornadoes and major hurricanes, 1850 to 2025")
    .style("display", "block")
    .style("font-family", "inherit");

  // one x scale shared by every row
  const x = d3.scaleLinear().domain([YEARS[0], YEARS[1] + 1]).range([margin.left, width - margin.right]);
  const barWidth = Math.max(1, x(1851) - x(1850) - 1);
  const middle = (year) => x(year) + barWidth / 2;
  const tickYears = d3.range(1850, 2026, narrow ? 50 : 25);

  // Steps 1–2 show wildfire alone in the middle; later every row sits in its own slot.
  const aloneY = (height - rowHeight) / 2;
  const rowY = (key, i, step) => (key === "wildfire" && step <= 2 ? aloneY : margin.top + i * rowHeight);
  const axisY = (step) => (step <= 2 ? aloneY + plotBottom + 20 : height - margin.bottom + 6);

  const groups = svg.selectAll(".q3-row")
    .data(rows, (d) => d.key)
    .join("g")
    .attr("class", (d) => `q3-row q3-${d.key}`)
    .attr("opacity", 0);

  groups.each(function (row) {
    const g = d3.select(this);
    const y = d3.scaleLinear()
      .domain([0, d3.max(row.data, (d) => d.value)])
      .range([plotBottom, plotTop + 8]);

    g.append("g").selectAll("line").data(tickYears).join("line")
      .attr("x1", middle).attr("x2", middle)
      .attr("y1", plotTop).attr("y2", plotBottom)
      .attr("stroke", "#e4e2db");

    const title = g.append("text").attr("x", 0).attr("y", 14).attr("font-size", 15).attr("fill", INK);
    title.append("tspan").attr("class", "q3-name").text(row.label);
    title.append("tspan").attr("dx", 8).attr("font-size", 12).attr("fill", MUTED).text(row.unit);

    g.append("g")
      .attr("class", "q3-fade-at-5 q3-ticks")
      .attr("transform", `translate(${margin.left - 4},0)`)
      .call(d3.axisLeft(y).ticks(3).tickSize(0).tickPadding(4).tickFormat(row.axisFormat))
      .call((a) => a.select(".domain").remove())
      .call((a) => a.selectAll("text").attr("fill", MUTED).attr("font-size", 10));

    g.append("line")
      .attr("x1", x(row.firstYear)).attr("x2", x(row.lastYear + 1))
      .attr("y1", plotBottom).attr("y2", plotBottom)
      .attr("stroke", "#999");

    if (x(row.firstYear) - margin.left > 110) {
      g.append("text")
        .attr("x", x(row.firstYear) - 8).attr("y", plotBottom - 4)
        .attr("text-anchor", "end").attr("font-size", 11).attr("fill", MUTED)
        .text(`records start ${row.firstYear}`);
    }

    g.selectAll(".q3-bar")
      .data(row.data, (d) => d.year)
      .join("rect")
      .attr("class", "q3-bar")
      .attr("x", (d) => x(d.year)).attr("width", barWidth)
      .attr("y", (d) => y(d.value)).attr("height", (d) => plotBottom - y(d.value))
      .attr("fill", row.color)
      .append("title").text((d) => `${d.year}: ${row.valueLabel(d.value)}`);

    // dashed line where the records become comparable
    if (row.reliableFrom > row.firstYear) {
      const cut = x(row.reliableFrom) - 0.5;
      const cutoff = g.append("g").attr("class", "q3-cutoff").attr("opacity", 0);
      cutoff.append("line")
        .attr("x1", cut).attr("x2", cut).attr("y1", 24).attr("y2", plotBottom)
        .attr("stroke", INK).attr("stroke-dasharray", "3,3");
      if (width - cut > (narrow ? 70 : 150)) {
        cutoff.append("text").attr("x", cut + 6).attr("y", 34)
          .attr("font-size", 11).attr("fill", INK).text(`${narrow ? "" : "comparable "}from ${row.reliableFrom} →`);
      }
      if (cut > row.fadeLabel.length * 6 + 10) {
        cutoff.append("text").attr("x", cut - 6).attr("y", 34).attr("text-anchor", "end")
          .attr("font-size", 11).attr("fill", MUTED).text(row.fadeLabel);
      }
    }

    // record dots: hollow = faded period, filled = comparable
    const dots = [{ ...row.record, solid: true }];
    if (row.fadedPeak) dots.push({ ...row.fadedPeak, solid: false });
    const record = g.selectAll(".q3-record").data(dots, (d) => d.year).join("g")
      .attr("class", "q3-record").attr("opacity", 0)
      .attr("transform", (d) => `translate(${middle(d.year)},${y(d.value)})`);
    record.append("circle").attr("r", 4.5).attr("stroke-width", 2)
      .attr("fill", (d) => (d.solid ? row.color : "white"))
      .attr("stroke", (d) => (d.solid ? "white" : row.color));
    record.append("text")
      .attr("x", (d) => (d.year <= 1960 ? 9 : d.solid ? 5 : -9))
      .attr("y", (d) => (d.year > 1960 && d.solid ? -10 : 4))
      .attr("text-anchor", (d) => (d.year > 1960 ? "end" : "start"))
      .attr("font-size", 12)
      .attr("font-weight", (d) => (d.solid ? 700 : 400))
      .attr("fill", (d) => (d.solid ? INK : MUTED))
      .attr("stroke", "#f8f7f3").attr("stroke-width", 4).attr("paint-order", "stroke")
      .text((d) => `${d.year}: ${narrow ? row.valueLabel(d.value).replace(" tornadoes", "") : row.valueLabel(d.value)}`);

    // step 5: worst-year dots start on top of their bars, then drop to the baseline
    g.selectAll(".q3-worst").data(row.worst, (d) => d.year).join("circle")
      .attr("class", "q3-worst")
      .attr("cx", (d) => middle(d.year)).attr("cy", (d) => y(d.value))
      .attr("r", narrow ? 4.5 : 6).attr("opacity", 0)
      .attr("fill", row.color).attr("stroke", "white").attr("stroke-width", 1.5)
      .property("__barTop", (d) => y(d.value))
      .append("title").text((d) => `${d.year}: ${row.valueLabel(d.value)}`);

    const recent = row.worst.filter((d) => d.year >= 2000).length;
    const verdict = g.append("g").attr("class", "q3-verdict").attr("opacity", 0);
    verdict.append("text").attr("x", margin.left).attr("y", 40)
      .attr("font-size", 16).attr("font-weight", 700).attr("fill", INK).text(row.verdict);
    verdict.append("text").attr("x", margin.left).attr("y", 58)
      .attr("font-size", 12).attr("fill", MUTED)
      .text(`${recent} of the ${row.worst.length} worst years are since 2000`);
  });

  const axis = svg.append("g").attr("class", "q3-axis");
  axis.selectAll("text").data(tickYears).join("text")
    .attr("x", middle).attr("text-anchor", "middle")
    .attr("font-size", 12).attr("fill", MUTED).text((d) => d);

  // Move everything to the state for `step`. ms = 0 jumps straight there.
  function update(step, ms, focus) {
    const strength = (key) => (focus.length && !focus.includes(key) ? DIM : 1);
    const ease = d3.easeCubicInOut;
    const labelsDelay = ms * 0.75;

    groups.transition().duration(ms).ease(ease)
      .attr("transform", (d, i) => `translate(0,${rowY(d.key, i, step)})`)
      .attr("opacity", (d) => (rowVisible(d.key, step) ? strength(d.key) : 0))
      .style("pointer-events", (d) => (rowVisible(d.key, step) ? null : "none"));

    axis.transition().duration(ms).ease(ease).attr("transform", `translate(0,${axisY(step)})`);

    groups.each(function (row) {
      const g = d3.select(this);
      const faded = isFaded(row.key, step);
      const final = step === 5;

      g.selectAll(".q3-bar").transition().duration(ms).ease(ease)
        .attr("opacity", (d) => (final ? 0.12 : faded && d.year < row.reliableFrom ? FADE : 1));

      g.selectAll(".q3-fade-at-5").transition().duration(ms).attr("opacity", final ? 0 : 1);

      g.selectAll(".q3-cutoff").transition().duration(ms / 2).delay(faded && !final ? labelsDelay : 0)
        .attr("opacity", faded && !final ? 1 : 0);

      // Step 1 shows only the 1930 wildfire peak; the 2015 record appears with the fade.
      g.selectAll(".q3-record").transition().duration(ms / 2).delay(final ? 0 : labelsDelay)
        .attr("opacity", (d) => (final || (d.solid && !faded) ? 0 : 1));

      g.selectAll(".q3-worst").transition().duration(ms).ease(ease)
        .attr("cy", function () { return final ? plotBottom : this.__barTop; })
        .attr("opacity", final ? 1 : 0);

      g.selectAll(".q3-verdict").transition().duration(ms / 2).delay(final ? ms : 0)
        .attr("opacity", final ? 1 : 0);
    });
  }

  return { update };
}
