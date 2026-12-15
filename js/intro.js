// intro.js — the opening map: a tilted hero that flattens as you scroll, then shows where
// extreme weather hits. It shows WHERE, not whether things are getting worse.
// Usage:
//   const intro = createIntro(document.querySelector("#intro-map"), await loadIntro("data/"));
//   intro.addStorms(await tornadoRows(), await hurricaneText());   // the big files, when they arrive
//   const onScroll = bindHero(document.querySelector("#hero"), intro, document.querySelector("#hero-title"));
//   intro.setState(1);   // 0-8, works in both directions
import * as d3 from "https://cdn.jsdelivr.net/npm/d3@7/+esm";
import * as topojson from "https://cdn.jsdelivr.net/npm/topojson-client@3/+esm";

const ATLAS = "https://cdn.jsdelivr.net/npm/us-atlas@3/states-albers-10m.json";
const YEARS = [2016, 2025];          // same 10 years as data/mapintro.csv
const MOVE = 800;
const INK = "#222";
const MUTED = "#6b6b6b";
const BLANK = "#eceae6";
const PAPER = "#f8f7f3";             // the page background, see css/style.css
const COLORS = { heat: "#d6604d", wildfire: "#c08a2b", tornado: "#5e7fa8", hurricane: "#3f9c8f", wind: "#7b6a9c" };
// The map of everything, in drawing order. These three don't have a map of their own above.
const MIX = [["winter", "Winter storms", "#9db4cf"], ["drought", "Drought", "#d9b26a"], ["flood", "Floods", "#2f6f9f"],
  ["hail", "Large hail", "#cf86ab"], ["heat", "Heat", COLORS.heat], ["wind", "Hurricane-force winds", COLORS.wind],
  ["tornado", "Tornadoes", COLORS.tornado], ["cold", "Extreme cold", "#56b4c9"], ["wildfire", "Wildfire", COLORS.wildfire]];
const REPORTS_PER_DOT = 30;          // same number as in scripts/prep_q2.py
const KINDS = 10;                     // kinds of extreme weather counted in mapintro.csv
// The opening view: a tilted map, big enough to run off the window and behind the title.
const TILT = { x: 50, z: -17 };      // degrees; 0 = flat
const HERO = { size: 1.08, x: 0.55, y: 0.03 }; // width and middle as shares of the window; y: share of the map's width
const FAR = { x: 400, y: -570 };    // Alaska and Hawaii move here in the opening view (map units)

// What each step shows. fill: how states are coloured; layers: which marks are on.
const STEPS = [
  { fill: "blank", layers: ["mix", "hurricane"], key: "" },                                        // 0 hero
  { fill: "types", layers: [], key: "How many of the ten kinds each state had, 2016–2025" }, // 1
  { fill: "blank", layers: ["tornado"], key: "Strong tornadoes (EF1+), 2016–2025" },               // 2
  { fill: "blank", layers: ["hurricane", "pacific"], key: "Hurricanes that reached the US, 2016–2025" },          // 3
  { fill: "wind", layers: [], key: "Hurricane-force winds without a hurricane, 2016–2025" }, // 4
  { fill: "heat", layers: [], key: "Heat reports to NOAA, 2016–2025" },                            // 5
  { fill: "wildfire", layers: [], key: "Wildfire reports to NOAA, 2016–2025" },                    // 6
  { fill: "blank", layers: ["mix", "hurricane"], key: "Ten kinds of extreme weather, 2016–2025" }, // 7 everything
  { fill: "blank", faint: true, layers: ["mix", "hurricane"], key: "" }                            // 8 two stories
];

// ---------- data ----------

export async function loadIntro(base = "data/") {
  const [atlas, states, pacific, dots] = await Promise.all([d3.json(ATLAS),
    d3.csv(base + "mapintro.csv", d3.autoType), d3.csv(base + "pacificintro.csv", d3.autoType), d3.csv(base + "dotsintro.csv")]);
  return {
    shapes: topojson.feature(atlas, atlas.objects.states).features,
    dots,
    border: topojson.mesh(atlas, atlas.objects.states, (a, b) => a !== b),
    byFips: new Map(states.map((d) => [String(d.fips).padStart(2, "0"), d])),
    // Pacific hurricanes that NOAA's reports link to effects in the US (see scripts/prep_q2.py)
    pacific: d3.groups(pacific, (d) => d.id).map(([id, rows]) =>
      ({ id, name: rows[0].name, points: rows.map((d) => [d.lon, d.lat]), peak: d3.max(rows, (d) => d.wind),
        states: rows[0].states.split(";") })),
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
  const inUS = (lat, lon) => lat >= 24.5 && lat <= 46 && lon >= -98 && lon <= -66 && !(lon < -97 && lat < 25.8)
    && !(lon > -79.5 && lat < 28);   // not the Bahamas
  const tracks = [];
  let current = null;
  for (const line of text.split(/\r?\n/)) {
    const p = line.split(",").map((s) => s.trim());
    if (/^AL\d{6}$/.test(p[0])) {
      const year = +p[0].slice(4);
      current = year >= YEARS[0] && year <= YEARS[1] ? { id: p[0], name: p[1], points: [], peak: 0, hit: null } : null;
      if (current) tracks.push(current);
      continue;
    }
    if (!current || p.length < 7) continue;
    const lat = parseFloat(p[4]) * (p[4].endsWith("S") ? -1 : 1);
    const lon = parseFloat(p[5]) * (p[5].endsWith("W") ? -1 : 1);
    current.points.push([lon, lat]);
    current.peak = Math.max(current.peak, +p[6]);
    // the strongest US landfall is the one the hover box describes
    if (p[2] === "L" && p[3] === "HU" && inUS(lat, lon) && +p[6] > (current.hit?.wind ?? 0)) {
      current.hit = { wind: +p[6], date: p[0], at: [lon, lat] };
    }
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
      const p = Math.min(1, Math.max(0, -r.top / r.height));
      hero.closest(".scrolly").style.setProperty("--flat", p);
      intro.setTilt(p);
      if (title) {
        title.style.opacity = String(Math.max(0, 1 - p * 1.8));
        title.style.visibility = p > 0.5 ? "hidden" : "";   // so its links can't be clicked once faded
      }
      if (note) note.style.opacity = String(Math.max(0, p * 4 - 3));
      ticking = false;
    });
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
  return onScroll;
}

// ---------- hover box ----------

const MPH = (knots) => Math.round(knots * 1.15078 / 5) * 5;   // to the nearest 5, as the Hurricane Center does
const category = (knots) => ["tropical storm", "Category 1", "Category 2", "Category 3", "Category 4", "Category 5"][
  d3.bisectRight([64, 83, 96, 113, 137], knots)];
const count = d3.format(",");
const LIST = new Intl.ListFormat("en-US");
const REPORTS = { heat: "heat", wildfire: "wildfire", wind: "hurricane-force wind", tornado: "tornado", hurricane: "hurricane or tropical storm" };
const KIND_ROWS = [...MIX, ["hurricane", "Hurricanes, tropical storms", COLORS.hurricane]];

function stormInfo(storm) {
  const lines = [`Strongest winds: ${MPH(storm.peak)} mph (${category(storm.peak)})`];
  if (storm.hit) {
    const when = d3.utcFormat("%b %-d")(d3.utcParse("%Y%m%d")(storm.hit.date));
    lines.push(`Came ashore in ${storm.hit.state} on ${when} at ${MPH(storm.hit.wind)} mph (${category(storm.hit.wind)})`);
  } else lines.push(`Brought rain, wind or waves to ${LIST.format(storm.states)}`);
  return { title: `Hurricane ${storm.name[0]}${storm.name.slice(1).toLowerCase()}, ${storm.id.slice(4)}`, lines };
}

// On the maps of one kind: that kind's reports. On the maps of everything: all ten.
function stateInfo(name, r, kind) {
  if (!r) return { title: name, lines: ["No reports"] };
  if (kind) {
    const n = r[`${kind}_events`];
    return { title: name, lines: [`${n ? count(n) : "No"} ${REPORTS[kind]} report${n === 1 ? "" : "s"}, 2016–2025`] };
  }
  return { title: name, lines: [`${r.types} of the ${KINDS} kinds. Reports, 2016–2025:`],
    rows: d3.sort(KIND_ROWS.map(([k, label, color]) => ({ label, color, n: r[`${k}_events`] })), (d) => -d.n) };
}

function createTip() {
  const tip = document.body.appendChild(Object.assign(document.createElement("div"), { className: "map-tip", hidden: true }));
  const line = (tag, text, cls = "") => Object.assign(document.createElement(tag), { textContent: text, className: cls });
  return {
    hide() { tip.hidden = true; },
    show({ title, lines, rows = [] }, x, y) {
      tip.replaceChildren(line("b", title), ...lines.map((t) => line("p", t)), ...rows.map((d) => {
        const row = line("div", "", d.n ? "tip-row" : "tip-row is-none");
        row.style.setProperty("--c", d.color);
        row.append(line("span", d.label), line("span", count(d.n)));
        return row;
      }));
      tip.hidden = false;
      const w = tip.offsetWidth, h = tip.offsetHeight, gap = 16;
      tip.style.left = `${Math.max(8, x + gap + w > innerWidth - 8 ? x - gap - w : x + gap)}px`;
      tip.style.top = `${Math.max(8, Math.min(y + gap, innerHeight - h - 8))}px`;
    }
  };
}

// ---------- map ----------

export function createIntro(container, data) {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let step = 0;
  let tilt = 0;
  let width = 0;
  let view = null;
  const tip = createTip();
  const touch = window.matchMedia("(hover: none)");
  const hint = document.getElementById("intro-hint");

  const clear = () => { tip.hide(); view?.highlight(null); };
  function point(event) {
    const el = event.target.closest(".intro-state, .track-hit");
    if (!el || step === 0) return clear();   // the opening view is a title page, so nothing pops up there
    const d = el.__data__, s = STEPS[step];
    view.highlight(d);
    const kind = REPORTS[s.fill] ? s.fill : s.layers.length === 1 || s.layers.includes("pacific") ? s.layers[0] : null;
    tip.show(d.points ? stormInfo(d) : stateInfo(d.properties.name, data.byFips.get(d.id), kind), event.clientX, event.clientY);
  }
  container.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") point(e); });
  container.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") clear(); });
  document.addEventListener("click", (e) => (container.contains(e.target) ? point(e) : clear()));   // taps
  window.addEventListener("scroll", clear, { passive: true });

  function setHint() {
    const paths = STEPS[step].layers.includes("hurricane");
    hint.textContent = touch.matches ? "Tap the map for details" : `Hover over a ${paths ? "storm path or state" : "state"} for details`;
  }
  setHint();

  // The map sits on a "stage" with perspective, so rotating it reads as tilting a tabletop.
  document.querySelector("#intro-key .kinds").replaceChildren(...[...MIX, ["", "Hurricanes (paths)", COLORS.hurricane]]
    .map(([kind, label, color]) => {
      const item = document.createElement("span");
      item.className = kind ? "kind" : "kind kind-path";
      item.style.setProperty("--c", color);
      item.textContent = label;
      return item;
    }));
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
      clear();
      setHint();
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

  const isFar = (d) => d.id === "02" || d.id === "15";   // Alaska and Hawaii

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
    .attr("d", data.shapes.filter((d) => !isFar(d)).map(path).join("")).attr("fill", "#333");
  const shadowFar = shadow.append("path").attr("d", data.shapes.filter(isFar).map(path).join("")).attr("fill", "#333");
  const svg = plate.append("svg")
    .attr("viewBox", [0, 0, W, H]).attr("width", width).attr("height", width * H / W)
    .attr("role", "img")
    .attr("aria-label", "Map of the United States showing where extreme weather hit from 2016 to 2025")
    .style("display", "block").style("position", "relative").style("font-family", "inherit").style("overflow", "visible");

  const mapG = svg.append("g").attr("transform", `translate(0,${top})`);
  const coast = mapG.selectAll(".intro-coast").data([false, true]).join("path").attr("class", "intro-coast")
    .attr("d", (far) => data.shapes.filter((d) => isFar(d) === far).map(path).join(""));
  const states = mapG.append("g").selectAll("path").data(data.shapes).join("path")
    .attr("class", "intro-state").attr("d", path).attr("fill", BLANK);
  mapG.append("path").datum(data.border).attr("d", path)
    .attr("fill", "none").attr("stroke", "white").attr("stroke-width", 0.8);
  const outline = mapG.append("path").attr("fill", "none").attr("stroke", INK).attr("stroke-width", 1.8)
    .attr("stroke-linejoin", "round").attr("pointer-events", "none");

  const layers = {
    mix: svg.append("g").attr("class", "intro-mix"),
    tornado: svg.append("g").attr("class", "intro-tornado"),
    hurricane: svg.append("g").attr("class", "intro-hurricane"),
    pacific: svg.append("g").attr("class", "intro-pacific")
  };
  const pts = data.tornadoes.map((d) => projection(d)).filter(Boolean);
  // thousands of dots, drawn as a few paths so the tilt stays smooth
  layers.tornado.selectAll("path").data(d3.range(8)).join("path")
    .attr("d", (k) => pts.filter((_, i) => i % 8 === k).map((d) => `M${d[0].toFixed(1)},${d[1].toFixed(1)}h0`).join(""))
    .attr("stroke", COLORS.tornado).attr("stroke-width", 3.2).attr("stroke-linecap", "round")
    .attr("stroke-opacity", 0.55);
  drawMix();

  // One dot per 30 reports. data.dots holds the reports that have coordinates; every other dot is
  // scattered inside its state. Each kind is drawn in a few paths, mixed together so no kind hides the rest.
  function drawMix() {
    const CHUNKS = 5;
    const random = d3.randomLcg(0.42);
    const pen = document.createElement("canvas").getContext("2d");
    const placed = d3.group(data.dots, (d) => d.kind, (d) => d.fips);
    const chunks = [], farDots = [];
    for (const [kind, , color] of MIX) {
      let dots = (placed.get(kind) ? [...placed.get(kind).values()].flat() : [])
        .map((d) => projection([+d.lon, +d.lat])).filter(Boolean);
      for (const shape of data.shapes) {
        const count = data.byFips.get(shape.id)?.[`${kind}_events`] ?? 0;
        let need = Math.round(count / REPORTS_PER_DOT) - (placed.get(kind)?.get(shape.id)?.length ?? 0);
        if (need <= 0) continue;
        const area = new Path2D(path(shape));
        const [[x0, y0], [x1, y1]] = path.bounds(shape);
        while (need > 0) {
          const x = x0 + random() * (x1 - x0), y = y0 + random() * (y1 - y0);
          if (pen.isPointInPath(area, x, y)) { dots.push([x, y + top]); need--; }
        }
      }
      // Alaska's and Hawaii's dots go in their own paths, because they move with the two insets
      const isInset = (d) => d[1] - top > 470 && d[0] < 385 - Math.max(0, 560 - (d[1] - top)) * 0.9;
      farDots.push({ kind, color, k: CHUNKS, far: true, d: dots.filter(isInset).map((d) => `M${d[0].toFixed(1)},${d[1].toFixed(1)}h0`).join("") });
      dots = dots.filter((d) => !isInset(d));
      for (let k = 0; k < CHUNKS; k++) {
        chunks.push({ kind, color, k, d: dots.filter((_, i) => i % CHUNKS === k).map((d) => `M${d[0].toFixed(1)},${d[1].toFixed(1)}h0`).join("") });
      }
    }
    layers.mix.selectAll("path").data([...d3.sort(chunks, (d) => d.k), ...farDots]).join("path")
      .attr("d", (d) => d.d).attr("stroke", (d) => d.color).attr("stroke-width", 3.6)
      .attr("stroke-linecap", "round").attr("stroke-opacity", 0.9).attr("fill", "none");
  }

  // Each storm is a thin line, plus a wide invisible one on top that makes it easy to hover.
  function tracks(g, storms, line, dash = null) {
    const d = (storm) => line({ type: "LineString", coordinates: storm.points });
    g.append("g").selectAll("path").data(storms).join("path").attr("class", "track")
      .attr("d", d).attr("fill", "none").attr("stroke", COLORS.hurricane).attr("stroke-width", 1.6)
      .attr("stroke-opacity", 0.75).attr("stroke-linecap", "round").attr("stroke-dasharray", dash);
    g.append("g").selectAll("path").data(storms).join("path").attr("class", "track-hit")
      .attr("d", d).attr("fill", "none").attr("stroke", "transparent").attr("stroke-width", 11);
  }
  for (const { hit } of data.hurricanes) hit.state ??= nearestState(projection(hit.at));
  tracks(layers.hurricane, data.hurricanes, geo);
  drawPacific();

  // The state a storm came ashore in: the one whose outline passes closest to the landfall point.
  function nearestState([x, y]) {
    const distance = (shape) => d3.min(shape.geometry.coordinates.flat(shape.geometry.type === "Polygon" ? 1 : 2),
      (d) => Math.hypot(d[0] - x, d[1] + top - y));
    return d3.least(data.shapes, distance).properties.name;
  }

  // The Alaska and Hawaii insets sit where the ocean off Mexico would be, right where Pacific storms
  // travel. So this layer has its own Hawaii box, out to the side of California and clear of those
  // storms, and update() hides the two insets. The box shrinks to the room there is beside the map.
  function drawPacific() {
    const g = layers.pacific, k = 1300, x0 = 487.5, y0 = 305 + top;
    const west = d3.geoPath(d3.geoAlbers().scale(k).translate([x0, y0]).clipExtent([[-30, top], [W, H]]));
    tracks(g, data.pacific, west, "7 5");
    const left = stage.node().getBoundingClientRect().left;
    const card = window.innerWidth > 900 ? document.querySelector(".scrolly-intro .step").getBoundingClientRect().right + 16 : 4;
    const right = 22, s = Math.max(0.35, Math.min(1, ((left - card) * W / width + right) / 164));
    const box = { x: right - 164 * s, y: 340, w: 164 * s, h: 108 * s };
    const inset = g.append("g");
    inset.append("rect").attr("x", box.x).attr("y", box.y).attr("width", box.w).attr("height", box.h)
      .attr("fill", PAPER).attr("stroke", "#bbb");
    // the same projection the atlas uses for Hawaii, moved into the box
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    const hawaii = d3.geoPath(d3.geoConicEqualArea().rotate([157, 0]).center([-3, 19.9]).parallels([8, 18])
      .scale(k * s).translate([cx + s * (x0 - 0.205 * k - 273), cy + s * (y0 + 0.212 * k - 640)])
      .clipExtent([[box.x, box.y], [box.x + box.w, box.y + box.h]]));
    inset.append("path").datum(data.shapes.find((d) => d.id === "15")).attr("class", "intro-state").attr("d", path)
      .attr("transform", `translate(${cx},${cy}) scale(${s}) translate(-273,${top - 640})`).attr("fill", "#d5d1ca");
    tracks(inset, data.pacific.filter((d) => hawaii({ type: "LineString", coordinates: d.points })), hawaii, "7 5");
    inset.append("text").attr("x", box.x).attr("y", box.y - 7).attr("font-size", Math.max(14, 11 * W / width)).attr("font-weight", 600)
      .attr("fill", MUTED).text("Hawaii");
  }

  const key = svg.append("g").attr("class", "intro-key").attr("transform", "translate(0,6)");

  const row = (d) => data.byFips.get(d.id);
  const fewest = d3.min(data.byFips.values(), (d) => d.types);
  const shade = (key) => d3.scaleSequentialSqrt([0, d3.max(data.byFips.values(), (d) => d[`${key}_events`]) || 1],
    d3.interpolateRgb(BLANK, COLORS[key]));
  const scales = {
    types: d3.scaleOrdinal(d3.range(fewest, KINDS + 1),
      d3.quantize(d3.piecewise(d3.interpolateRgb, ["#eed9c4", "#c98a86", "#7a2f4f"]), KINDS + 1 - fewest)),
    heat: shade("heat"), wildfire: shade("wildfire"), wind: shade("wind")
  };
    const fillFor = (mode, d) => {
    const r = row(d);
    if (!r || mode === "blank") return BLANK;
    return mode === "types" ? scales.types(r.types) : scales[mode](r[`${mode}_events`]);
  };
  function drawKey(s) {
    key.selectAll("*").remove();
    if (!s.key) return;
    const big = width < 600 ? 1.9 : 1;   // the map shrinks on phones, so its key has to grow
    key.append("text").attr("x", 0).attr("y", 14 * Math.sqrt(big)).attr("font-size", 16 * big).attr("font-weight", 700)
      .attr("fill", INK).text(s.key);
    if (s.layers.includes("pacific")) {
      const g = key.selectAll(".line").data([["Atlantic: came ashore as a hurricane", null], ["Pacific: rain, wind or waves reached the US", "7 5"]])
        .join("g").attr("transform", (d, i) => `translate(0,${big > 1 ? 38 + i * 25 : 30 + i * 18})`);
      g.append("line").attr("x2", 34 * big).attr("stroke", COLORS.hurricane).attr("stroke-width", 2 * big).attr("stroke-dasharray", (d) => d[1]);
      g.append("text").attr("x", 42 * big).attr("y", 4 * big).attr("font-size", 12 * big).attr("fill", MUTED).text((d) => d[0]);
    }
    const swatches = key.append("g").attr("transform", `translate(0,${big > 1 ? -16 : 0}) scale(${big})`);
    if (s.fill === "types") {
      const g = swatches.selectAll(".sw").data(d3.range(fewest, KINDS + 1)).join("g").attr("transform", (d, i) => `translate(${i * 46},24)`);
      g.append("rect").attr("width", 40).attr("height", 10).attr("fill", scales.types);
      g.append("text").attr("x", 20).attr("y", 25).attr("text-anchor", "middle").attr("font-size", 13)
        .attr("fill", MUTED).text((d) => d);
    } else if (REPORTS[s.fill]) {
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
      .attr("fill-opacity", s.faint ? 0.55 : 1)
      .attr("opacity", (d) => (s.layers.includes("pacific") && isFar(d) ? 0 : 1));
    coast.transition().duration(ms).ease(ease).attr("opacity", (far) => (far && s.layers.includes("pacific") ? 0 : 1));
    // coming back to the map of everything, the kinds pile up one after another
    if (stepNo === 7 && ms) {
      layers.mix.selectAll("path").interrupt().attr("opacity", 0).transition()
        .delay((d) => MIX.findIndex((m) => m[0] === d.kind) * 220).duration(450).attr("opacity", 1);
    } else layers.mix.selectAll("path").interrupt().attr("opacity", 1);
    stage.node().closest(".scrolly-graphic").classList.toggle("is-mix", s.layers.includes("mix"));
    for (const [name, g] of Object.entries(layers)) {
      const on = s.layers.includes(name);
      g.transition().duration(ms).ease(ease).attr("opacity", on ? (s.faint ? 0.4 : 1) : 0);
      g.style("pointer-events", on && !s.faint && name !== "mix" && name !== "tornado" ? null : "none");   // dots let the state below be hovered
    }
    key.transition().duration(ms / 2).attr("opacity", 0)
      .on("end", () => { drawKey(s); key.transition().duration(ms / 2).attr("opacity", 1); });
    if (ms === 0) { key.interrupt(); drawKey(s); key.attr("opacity", 1); }
  }

  function tilt(p) {
    const k = 1 - p;
    const box = stage.node().getBoundingClientRect(), screen = document.documentElement.clientWidth;
    const hero = width < 600 ? { scale: 1.5, x: 0.02, y: 0.1 } : {
      scale: HERO.size * screen / width,
      x: (HERO.x * screen - (box.left + box.width / 2)) / width,
      y: HERO.y
    };
    plate.style("transform",
      `translate(${hero.x * width * k}px, ${hero.y * width * k}px) rotateX(${TILT.x * k}deg) rotateZ(${TILT.z * k}deg) scale(${1 + (hero.scale - 1) * k})`);
    const aside = k ? `translate(${FAR.x * k},${FAR.y * k})` : null;
    states.filter(isFar).attr("transform", aside);
    coast.filter((far) => far).attr("transform", aside);
    shadowFar.attr("transform", `translate(${FAR.x * k - 14},${FAR.y * k + top + 34})`);
    layers.mix.selectAll("path").filter((d) => d.far).attr("transform", aside);
    shadow.style("opacity", 0.35 * k);
    key.style("visibility", k > 0.5 ? "hidden" : null);
  }

  // the state or storm under the pointer (null: none)
  function highlight(d) {
    const storm = d?.points ? d : null;
    svg.selectAll(".track").attr("stroke-width", (t) => (t === storm ? 3.4 : 1.6))
      .attr("stroke-opacity", (t) => (t === storm ? 1 : storm ? 0.25 : 0.75));
    outline.attr("d", d && !storm && !(d.id === "15" && layers.pacific.style("pointer-events") !== "none") ? path(d) : null);
  }

  return { update, tilt, highlight };
}
