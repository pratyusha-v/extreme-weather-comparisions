// Animates a chart from one step to the next.
//
// Plot draws static SVG, so instead of animating inside Plot we draw the chart twice
// (old step, new step) and tween the old SVG's attributes toward the new one, element by
// element. charts.js draws the same marks at every step, so the two SVGs line up:
//   - colours fade first (raw bars -> grey ghosts),
//   - then geometry eases (cleaned bars shrink into place, decade-average lines move down).
// When the tween ends, the fresh SVG replaces the old one so tooltips work as usual.
// Anything that doesn't line up (e.g. a different number of labels) cross-fades.
import * as d3 from "https://cdn.jsdelivr.net/npm/d3@7/+esm";

export const timing = { paint: 500, geomDelay: 300, geom: 900 };

const GEOMETRY = new Set(["x", "y", "width", "height", "x1", "x2", "y1", "y2", "cx", "cy", "r", "transform"]);
const PAINT = ["fill", "fill-opacity", "stroke", "stroke-opacity"];
const LEAVES = new Set(["rect", "line", "path", "text", "circle"]);
const DEFAULTS = { "fill": "black", "fill-opacity": "1", "stroke": "none", "stroke-opacity": "1" };
const NAMES = ["geo", "paint", "txt", "fade"];

// The value an element actually shows: its own attribute, else its nearest ancestor's (SVG paint inherits).
function effective(el, name) {
  for (let n = el; n && n.getAttribute; n = n.parentNode) {
    const v = n.getAttribute(name);
    if (v !== null) return v;
  }
  return DEFAULTS[name];
}

const tweenable = (a, b) => (!isNaN(+a) && !isNaN(+b)) || (d3.color(a) && d3.color(b));

function crossfade(a, b, ends) {
  const clone = b.cloneNode(true);
  clone.style.opacity = 0;
  a.after(clone);
  ends.push(d3.select(a).transition("fade").duration(300).style("opacity", 0).end());
  ends.push(d3.select(clone).transition("fade")
    .delay(timing.geomDelay + timing.geom * 0.6).duration(350).style("opacity", 1).end());
}

function morphNode(a, b, ends) {
  if (a.tagName !== b.tagName) return crossfade(a, b, ends);
  if (a.tagName === "style" || a.tagName === "title") return;

  // geometry: position and size
  const geo = [];
  for (const name of new Set([...a.getAttributeNames(), ...b.getAttributeNames()])) {
    if (!GEOMETRY.has(name)) continue;
    const av = a.getAttribute(name), bv = b.getAttribute(name);
    if (av !== bv && av !== null && bv !== null) geo.push([name, av, bv]);
  }
  if (geo.length) {
    const tr = d3.select(a).transition("geo")
      .delay(timing.geomDelay).duration(timing.geom).ease(d3.easeCubicInOut);
    for (const [name, av, bv] of geo) tr.attrTween(name, () => d3.interpolate(av, bv));
    ends.push(tr.end());
  }

  if (LEAVES.has(a.tagName)) {
    // paint: compare what each shape actually shows, including inherited group colours
    const paint = PAINT.map((name) => [name, effective(a, name), effective(b, name)])
      .filter(([, av, bv]) => av !== bv && tweenable(av, bv));
    if (paint.length) {
      const tr = d3.select(a).transition("paint").duration(timing.paint);
      for (const [name, av, bv] of paint) tr.attrTween(name, () => d3.interpolate(av, bv));
      ends.push(tr.end());
    }
    // a label whose text changes: fade out, swap the text, fade back in as the bars settle
    if (a.tagName === "text" && a.textContent !== b.textContent) {
      const out = d3.select(a).transition("txt").duration(200).style("opacity", 0)
        .on("end", () => { a.textContent = b.textContent; });
      ends.push(out.transition().delay(timing.geomDelay + timing.geom - 450).duration(250).style("opacity", 1).end());
    }
    return;
  }

  // The root <svg>: Plot leaves out a mark's group when its data is empty (e.g. no negative
  // labels at step 1), so match the mark groups by their aria-label instead of by position.
  if (a.tagName === "svg") return alignChildren(a, b, ends);

  if (a.children.length !== b.children.length) {
    // different number of children (e.g. a different set of % labels): cross-fade the group
    return crossfade(a, b, ends);
  }
  // snapshot first: a cross-fade inserts a clone into `a`, which would shift a live list
  const ac = [...a.children], bc = [...b.children];
  for (let i = 0; i < ac.length; i++) morphNode(ac[i], bc[i], ends);
}

function alignChildren(a, b, ends) {
  const key = (n) => `${n.tagName}|${n.getAttribute("aria-label") ?? ""}`;
  const pool = new Map();
  for (const n of a.children) {
    if (!pool.has(key(n))) pool.set(key(n), []);
    pool.get(key(n)).push(n);
  }
  let prev = null;
  for (const nb of [...b.children]) {
    const na = pool.get(key(nb))?.shift();
    if (na) {
      morphNode(na, nb, ends);
      prev = na;
    } else {
      // a group that only exists in the new step: fade it in at the same position
      const clone = nb.cloneNode(true);
      clone.style.opacity = 0;
      if (prev) prev.after(clone); else a.prepend(clone);
      ends.push(d3.select(clone).transition("fade")
        .delay(timing.geomDelay + timing.geom * 0.6).duration(350).style("opacity", 1).end());
      prev = clone;
    }
  }
  // groups that only existed in the old step: fade out
  for (const rest of pool.values()) {
    for (const na of rest) ends.push(d3.select(na).transition("fade").duration(300).style("opacity", 0).end());
  }
}

// Top-level Plot SVGs inside a node (not SVGs nested in other SVGs).
const plotSvgs = (node) => [...node.querySelectorAll("svg")].filter((s) => !s.parentElement.closest("svg"));

// Jump any running animation in this container straight to its end.
function finishPending(container) {
  for (const { os, ns } of container._pending ?? []) {
    const sel = d3.select(os).selectAll("*");
    NAMES.forEach((n) => sel.interrupt(n));
    if (os.isConnected) os.replaceWith(ns);
  }
  container._pending = null;
}

// Put newNode in the container. If the old and new content have matching Plot SVGs,
// animate the old SVGs into the new ones; otherwise just swap.
export function swapAnimated(container, newNode, { animate = true } = {}) {
  finishPending(container);
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const oldNode = container.firstElementChild;
  const oldSvgs = oldNode ? plotSvgs(oldNode) : [];
  const newSvgs = plotSvgs(newNode);

  container.replaceChildren(newNode);
  if (!animate || reduceMotion || !oldSvgs.length || oldSvgs.length !== newSvgs.length) return;

  // keep the old SVGs on screen inside the new figure (so labels update right away), then morph them
  const pending = newSvgs.map((ns, i) => {
    const os = oldSvgs[i];
    ns.replaceWith(os);
    return { os, ns };
  });
  container._pending = pending;

  for (const p of pending) {
    const ends = [];
    morphNode(p.os, p.ns, ends);
    // allSettled: a tween cancelled along the way still counts as done. If a newer step
    // interrupted us, finishPending already swapped this SVG out, so isConnected is false.
    Promise.allSettled(ends).then(() => { if (p.os.isConnected) p.os.replaceWith(p.ns); });
  }
}
