// The line of dots at the top: shows how far through the story you are, and jumps between parts.
// Big dots are the intro and the four questions, spread evenly. Small dots are the stops inside each one.
//   const progress = createProgress(nav, parts, { onJump(name) {} });
//   parts: [{ name: "q1", label: "More often?", el: <section> }, ...]
const STOPS = ".call, .fig-head, .conclusion"; // elements inside a part that get a small dot

const make = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
};

export function createProgress(nav, parts, { onJump }) {
  const line = make("div", { className: "progress-line" });
  const fill = make("span", { className: "progress-fill" });
  line.append(make("span", { className: "progress-track" }), fill);
  const stops = [];

  parts.forEach((part, i) => {
    const inside = [...part.el.querySelectorAll(STOPS)];
    [part.el, ...inside].forEach((el, j) => {
      const at = (i + j / (inside.length + 1)) / parts.length; // 0 to 1 along the line
      if (!el.id) el.id = `${part.name}-stop-${j}`;
      const label = j === 0 ? part.label : el.dataset.stop ?? el.querySelector("h2").textContent;
      const link = make("a", { href: `#${el.id}`, className: j > 0 ? "stop" : i === parts.length - 1 ? "stop stop-big stop-last" : "stop stop-big" },
        make("span", { className: "stop-label", textContent: label }));
      link.style.left = `${at * 100}%`;
      link.addEventListener("click", () => onJump(part.name));
      line.append(link);
      stops.push({ el, link, at, big: j === 0 });
    });
  });
  nav.replaceChildren(line);

  let waiting = false;
  function update() {
    waiting = false;
    // a stop counts as reached when its top is just below the line
    const here = nav.offsetHeight + window.innerHeight * 0.25;
    const tops = stops.map((s) => s.el.getBoundingClientRect().top);
    const end = document.documentElement.getBoundingClientRect().bottom - window.innerHeight + here;
    let now = 0;
    tops.forEach((top, i) => { if (top <= here) now = i; });
    const next = now + 1 < stops.length ? { top: tops[now + 1], at: stops[now + 1].at } : { top: end, at: 1 };
    const from = now === 0 ? here - window.scrollY : tops[now]; // the line is empty at the very top
    const part = Math.min(1, Math.max(0, (here - from) / Math.max(1, next.top - from)));
    fill.style.transform = `scaleX(${stops[now].at + (next.at - stops[now].at) * part})`;

    const bigNow = stops.slice(0, now + 1).findLast((s) => s.big);
    stops.forEach((s, i) => {
      s.link.classList.toggle("is-past", i <= now);
      if (s === bigNow) s.link.setAttribute("aria-current", "true"); else s.link.removeAttribute("aria-current");
    });
  }
  const onScroll = () => { if (!waiting) { waiting = true; requestAnimationFrame(update); } };
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
  update();
}
