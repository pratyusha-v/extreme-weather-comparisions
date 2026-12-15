// intro.js — the opening map: a tilted hero that flattens as you scroll, then shows where
// extreme weather hits. It shows WHERE, not whether things are getting worse.
// Usage:
//   const intro = createIntro(document.querySelector("#intro-map"), await loadIntro("data/"));
//   intro.addStorms(await tornadoRows(), await hurricaneText());   // the big files, when they arrive
//   const onScroll = bindHero(document.querySelector("#hero"), intro, document.querySelector("#hero-title"));
//   intro.setState(1);   // 0-7, works in both directions
import * as d3 from "https://cdn.jsdelivr.net/npm/d3@7/+esm";
import * as topojson from "https://cdn.jsdelivr.net/npm/topojson-client@3/+esm";

const ATLAS = "https://cdn.jsdelivr.net/npm/us-atlas@3/states-albers-10m.json";
const YEARS = [2016, 2025];          // same 10 years as data/mapintro.csv
const MOVE = 800;
const INK = "#222";
const MUTED = "#6b6b6b";
const BLANK = "#eceae6";
const COLORS = { heat: "#d6604d", wildfire: "#c08a2b", tornado: "#5e7fa8", hurricane: "#3f9c8f", wind: "#7b6a9c" };
const KINDS = 10;                     // kinds of extreme weather counted in mapintro.csv
const TILT = { x: 58, z: -24 };      // hero tilt in degrees; 0 = flat

// What each step shows. fill: how states are coloured; layers: which marks are on.
const STEPS = [
  { fill: "types", faint: true, layers: ["tornado", "hurricane"], key: "" },                       // 0 hero
  { fill: "types", layers: [], key: "How many of the ten kinds each state had, 2016–2025" }, // 1
  { fill: "blank", layers: ["tornado"], key: "Strong tornadoes (EF1+), 2016–2025" },               // 2
  { fill: "blank", layers: ["hurricane"], key: "Hurricanes that hit the US, 2016–2025" },          // 3
  { fill: "wind", layers: [], key: "Hurricane-force winds without a hurricane, 2016–2025" }, // 4
  { fill: "heat", layers: [], key: "Heat reports to NOAA, 2016–2025" },                            // 5
  { fill: "wildfire", layers: [], key: "Wildfire reports to NOAA, 2016–2025" },                    // 6
  { fill: "types", faint: true, layers: ["tornado", "hurricane"], key: "" }                        // 7 two stories
];

// ---------- data ----------

export async function loadIntro(base = "data/") {
  const [atlas, states] = await Promise.all([d3.json(ATLAS), d3.csv(base + "mapintro.csv", d3.autoType)]);
  return {
    shapes: topojson.feature(atlas, atlas.objects.states).features,
    border: topojson.mesh(atlas, atlas.objects.states, (a, b) => a !== b),
    byFips: new Map(states.map((d) => [String(d.fips).padStart(2, "0"), d])),
    tornadoes: [],     // filled by addStorms()
    hurricanes: []
  };
}

// one point per tornado (sg === 1), EF1 and stronger, in the map years
const tornadoPoints = (rows) => rows
  .filter((d) => d.sg === 1 && d.mag >= 1 && d.yr >= YEARS[0] && d.yr <= YEARS[1] && d.slat > 0)
  .map((d) => [d.slon, d.slat]);

// HURDAT2: a header line per storm, then one line per position. Keep storms in the map years
// that made landfall in the US as a hurricane ("L" + "HU"), and return their whole tracks.
function hurricaneTracks(text) {
  const inUS = (lat, lon) => lat >= 24.5 && lat <= 46 && lon >= -98 && lon <= -66 && !(lon < -97 && lat < 25.8);
  const tracks = [];
  let current = null;
  for (const line of text.split(/\r?\n/)) {
    const p = line.split(",").map((s) => s.trim());
    if (/^AL\d{6}$/.test(p[0])) {
      const year = +p[0].slice(4);
      current = year >= YEARS[0] && year <= YEARS[1] ? { id: p[0], name: p[1], points: [], hit: false } : null;
      if (current) tracks.push(current);
      continue;
    }
    if (!current || p.length < 7) continue;
    const lat = parseFloat(p[4]) * (p[4].endsWith("S") ? -1 : 1);
    const lon = parseFloat(p[5]) * (p[5].endsWith("W") ? -1 : 1);
    current.points.push([lon, lat]);
    if (p[2] === "L" && p[3] === "HU" && inUS(lat, lon)) current.hit = true;
  }
  return tracks.filter((t) => t.hit);
}

// ---------- hero scroll ----------

// Scroll progress through the hero section sets the tilt (0 = tilted, 1 = flat) and fades the title
// out and the note under the map in.
export function bindHero(hero, intro, title, note) {
  let ticking = false;
  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      const r = hero.getBoundingClientRect();
      const span = Math.max(1, r.height - window.innerHeight);
      const p = Math.min(1, Math.max(0, -r.top / span));
      hero.closest(".scrolly").style.setProperty("--flat", p);
      intro.setTilt(p);
      if (title) title.style.opacity = String(Math.max(0, 1 - p * 1.8));
      if (note) note.style.opacity = String(Math.max(0, p * 4 - 3));
      ticking = false;
    });
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
  return onScroll;
}

// ---------- map ----------

export function createIntro(container, data) {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let step = 0;
  let tilt = 0;
  let width = 0;
  let view = null;

  // The map sits on a "stage" with perspective, so rotating it reads as tilting a tabletop.
  const stage = d3.select(container).style("perspective", "1400px").style("overflow", "visible");

  function build() {
    if (!container.clientWidth) return;   // hidden tab: keep the last drawing
    width = container.clientWidth;
    view = drawIntro(stage, data, width);
    view.update(step, 0);
    view.tilt(reduceMotion.matches ? 1 : tilt);
  }

  build();
  new ResizeObserver(() => {
    if (container.clientWidth && container.clientWidth !== width) build();
  }).observe(container);

  return {
    redraw: build,
    addStorms(tornadoRows, hurricaneText) {
      data.tornadoes = tornadoPoints(tornadoRows);
      data.hurricanes = hurricaneTracks(hurricaneText);
      build();
    },
    setState(next) {
      if (next === step) return;
      step = next;
      view.update(step, reduceMotion.matches ? 0 : MOVE);
    },
    setTilt(p) {
      tilt = p;
      view.tilt(reduceMotion.matches ? 1 : p);
    }
  };
}

function drawIntro(stage, data, width) {
  const W = 975, H = 690;               // us-atlas albers files are drawn for 975 × 610
  const top = 76;
  const projection = d3.geoAlbersUsa().scale(1300).translate([487.5, 305 + top]);
  const path = d3.geoPath();             // the atlas is already projected
  const geo = d3.geoPath(projection);    // for longitude/latitude data

  stage.selectAll(".intro-map").remove();
  const plate = stage.append("div").attr("class", "intro-map")
    .style("transform-origin", "50% 60%").style("will-change", "transform");
  // A soft shadow under the tilted map: one blurred shape that only fades, because redrawing a
  // shadow on every scroll frame is slow.
  const shadow = plate.append("svg")
    .attr("viewBox", [0, 0, W, H]).attr("width", width).attr("height", width * H / W).attr("aria-hidden", "true")
    .style("position", "absolute").style("inset", "0").style("overflow", "visible")
    .style("filter", "blur(14px)").style("will-change", "opacity");
  shadow.append("path").attr("transform", `translate(-14,${top + 34})`)
    .attr("d", data.shapes.map(path).join("")).attr("fill", "#333");
  const svg = plate.append("svg")
    .attr("viewBox", [0, 0, W, H]).attr("width", width).attr("height", width * H / W)
    .attr("role", "img")
    .attr("aria-label", "Map of the United States showing where extreme weather hit from 2016 to 2025")
    .style("display", "block").style("position", "relative").style("font-family", "inherit").style("overflow", "visible");

  const mapG = svg.append("g").attr("transform", `translate(0,${top})`);
  const states = mapG.append("g").selectAll("path").data(data.shapes).join("path")
    .attr("class", "intro-state").attr("d", path).attr("fill", BLANK);
  states.append("title");
  mapG.append("path").datum(data.border).attr("d", path)
    .attr("fill", "none").attr("stroke", "white").attr("stroke-width", 0.8);

  const layers = {
    tornado: svg.append("g").attr("class", "intro-tornado"),
    hurricane: svg.append("g").attr("class", "intro-hurricane")
  };
  const pts = data.tornadoes.map((d) => projection(d)).filter(Boolean);
  // thousands of dots, drawn as a few paths so the tilt stays smooth
  layers.tornado.selectAll("path").data(d3.range(8)).join("path")
    .attr("d", (k) => pts.filter((_, i) => i % 8 === k).map((d) => `M${d[0].toFixed(1)},${d[1].toFixed(1)}h0`).join(""))
    .attr("stroke", COLORS.tornado).attr("stroke-width", 3.2).attr("stroke-linecap", "round")
    .attr("stroke-opacity", 0.55);
  layers.hurricane.selectAll("path").data(data.hurricanes).join("path")
    .attr("d", (d) => geo({ type: "LineString", coordinates: d.points }))
    .attr("fill", "none").attr("stroke", COLORS.hurricane).attr("stroke-width", 1.6)
    .attr("stroke-opacity", 0.75).attr("stroke-linecap", "round")
    .append("title").text((d) => `${d.name[0]}${d.name.slice(1).toLowerCase()} (${d.id.slice(4)})`);

  const key = svg.append("g").attr("class", "intro-key").attr("transform", "translate(0,6)");

  const row = (d) => data.byFips.get(d.id);
  const fewest = d3.min(data.byFips.values(), (d) => d.types);
  const shade = (key) => d3.scaleSequentialSqrt([0, d3.max(data.byFips.values(), (d) => d[`${key}_events`]) || 1],
    d3.interpolateRgb(BLANK, COLORS[key]));
  const scales = {
    types: d3.scaleOrdinal(d3.range(fewest, KINDS + 1),
      d3.quantize(d3.interpolateRgb("#d9d4cc", "#4f4a44"), KINDS + 1 - fewest)),
    heat: shade("heat"), wildfire: shade("wildfire"), wind: shade("wind")
  };
  const NOUN = { heat: "heat reports", wildfire: "wildfire reports", wind: "reports of hurricane-force winds" };
  const fillFor = (mode, d) => {
    const r = row(d);
    if (!r || mode === "blank") return BLANK;
    return mode === "types" ? scales.types(r.types) : scales[mode](r[`${mode}_events`]);
  };
  const titleFor = (mode, d) => {
    const r = row(d);
    const name = d.properties.name;
    if (!r) return `${name}: no reports`;
    if (mode === "types") return `${name}: ${r.types} of the ${KINDS} kinds`;
    if (NOUN[mode]) return `${name}: ${d3.format(",")(r[`${mode}_events`])} ${NOUN[mode]}`;
    return name;
  };

  function drawKey(s) {
    key.selectAll("*").remove();
    if (!s.key) return;
    const big = width < 600 ? 1.9 : 1;   // the map shrinks on phones, so its key has to grow
    key.append("text").attr("x", 0).attr("y", 14 * Math.sqrt(big)).attr("font-size", 16 * big).attr("font-weight", 700)
      .attr("fill", INK).text(s.key);
    const swatches = key.append("g").attr("transform", `translate(0,${big > 1 ? -16 : 0}) scale(${big})`);
    if (s.fill === "types") {
      const g = swatches.selectAll(".sw").data(d3.range(fewest, KINDS + 1)).join("g").attr("transform", (d, i) => `translate(${i * 46},24)`);
      g.append("rect").attr("width", 40).attr("height", 10).attr("fill", scales.types);
      g.append("text").attr("x", 20).attr("y", 25).attr("text-anchor", "middle").attr("font-size", 13)
        .attr("fill", MUTED).text((d) => d);
    } else if (NOUN[s.fill]) {
      const sc = scales[s.fill];
      const max = sc.domain()[1];
      const stops = d3.range(0, 1.01, 0.1);
      swatches.append("g").attr("transform", "translate(0,24)").selectAll("rect").data(stops).join("rect")
        .attr("x", (d, i) => i * 20).attr("width", 20).attr("height", 10).attr("fill", (d) => sc(d * d * max));
      swatches.append("text").attr("x", 0).attr("y", 48).attr("font-size", 12).attr("fill", MUTED).text("fewer");
      swatches.append("text").attr("x", 220).attr("y", 48).attr("text-anchor", "end").attr("font-size", 12)
        .attr("fill", MUTED).text("more reports");
    }
  }

  function update(stepNo, ms) {
    const s = STEPS[Math.max(0, Math.min(STEPS.length - 1, stepNo))];
    const ease = d3.easeCubicInOut;
    states.transition().duration(ms).ease(ease)
      .attr("fill", (d) => fillFor(s.fill, d))
      .attr("fill-opacity", s.faint ? 0.55 : 1);
    states.select("title").text((d) => titleFor(s.fill, d));
    for (const [name, g] of Object.entries(layers)) {
      const on = s.layers.includes(name);
      g.transition().duration(ms).ease(ease).attr("opacity", on ? (s.faint ? 0.35 : 1) : 0);
      g.style("pointer-events", on && !s.faint ? null : "none");
    }
    key.transition().duration(ms / 2).attr("opacity", 0)
      .on("end", () => { drawKey(s); key.transition().duration(ms / 2).attr("opacity", 1); });
    if (ms === 0) { key.interrupt(); drawKey(s); key.attr("opacity", 1); }
  }

  function tilt(p) {
    const k = 1 - p;
    const slide = centre() * k;   // the hero sits in the middle of the page; the flat map sits beside the cards
    plate.style("transform",
      `translate(${slide}px, ${10 * k}%) rotateX(${TILT.x * k}deg) rotateZ(${TILT.z * k}deg) scale(${0.95 + 0.05 * p})`);
    shadow.style("opacity", 0.35 * k);
    key.style("visibility", k > 0.5 ? "hidden" : null);
  }

  // how far the map has to move to be centred in its frame
  function centre() {
    const frame = plate.node().closest(".intro-stage").getBoundingClientRect();
    const box = plate.node().parentNode.getBoundingClientRect();
    return frame.left + frame.width / 2 - (box.left + box.width / 2);
  }

  return { update, tilt };
}
