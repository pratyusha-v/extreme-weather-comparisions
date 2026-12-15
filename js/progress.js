// The line at the top: a dot for the intro and each part, a small one for the sources at the end, and a
// fill that shows how far through the story you are. Scrolling down shows only the line; scrolling up (or hovering) brings the names back.
//   createProgress(nav, parts, { onJump(name) {} });
//   parts: [{ name: "q1", label: "More often?", el: <section>, at: 0.18, small: false }, ...]
//   at = where the dot sits along the line, 0 to 1. The first part must start the page.

const make = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
};

export function createProgress(nav, parts, { onJump }) {
  const line = make("div", { className: "progress-line" });
  const fill = make("span", { className: "progress-fill" });
  line.append(make("span", { className: "progress-track" }), fill);
  const stops = parts.map((part) => {
    const { at } = part;
    const link = make("a", { href: `#${part.el.id}`, className: part.small ? "stop stop-small" : "stop" },
      make("span", { className: "stop-label", textContent: part.label }));
    link.style.left = `${at * 100}%`;
    link.addEventListener("click", () => onJump(part.name));
    line.append(link);
    return { el: part.el, link, at };
  });
  nav.replaceChildren(line);

  let waiting = false;
  let last = window.scrollY;
  function update() {
    waiting = false;
    const y = window.scrollY;
    if (Math.abs(y - last) > 6) {
      nav.classList.toggle("is-open", y < last && y > 0);
      last = y;
    }
    const here = window.innerHeight * 0.4; // a part is reached when its page fills most of the screen
    const tops = stops.map((s) => s.el.getBoundingClientRect().top);
    const end = document.documentElement.scrollHeight - window.innerHeight - y + here;
    const now = Math.max(0, tops.findLastIndex((top) => top <= here));
    const from = { top: tops[now], at: stops[now].at };
    const to = now + 1 < stops.length ? { top: tops[now + 1], at: stops[now + 1].at } : { top: end, at: 1 };
    const part = Math.min(1, Math.max(0, (here - from.top) / Math.max(1, to.top - from.top)));
    fill.style.transform = `scaleX(${from.at + (to.at - from.at) * part})`;
    stops.forEach((s, i) => {
      s.link.classList.toggle("is-past", i <= now);
      if (i === now) s.link.setAttribute("aria-current", "true"); else s.link.removeAttribute("aria-current");
    });
  }
  const onScroll = () => { if (!waiting) { waiting = true; requestAnimationFrame(update); } };
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
  update();
}
