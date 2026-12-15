// Pages: the story moves one screen at a time. The locking itself is CSS scroll snapping (see "Pages" in
// style.css), which works with touch, trackpads and the keyboard. This file adds four things:
//   1. one notch of a mouse wheel moves one page (snapping alone would need several)
//   2. the line at the top takes the colours of the page under it
//   3. links to the sources at the end, and the button that brings you back
//   4. a "Back to top" button when scrolling up
const PAGES = "#hero, .step, .page";

export function createPages(nav) {
  const pages = [...document.querySelectorAll(PAGES)];
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const at = (y) => Math.max(0, pages.findLastIndex((p) => p.getBoundingClientRect().top <= y));

  // ---- 1. mouse wheels ----
  let busy = false;
  let trackpad = -1000; // when a trackpad last scrolled: its glide can contain notch-sized steps
  window.addEventListener("wheel", (e) => {
    const notch = e.deltaMode === 1 || (e.wheelDeltaY && Math.abs(e.wheelDeltaY) % 120 === 0);
    if (!notch || e.timeStamp - trackpad < 250) { trackpad = e.timeStamp; return; } // CSS does it
    if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    if (e.target.closest?.(".q4-detail:not(.is-empty)")) return; // has its own scrollbar
    const i = at(window.innerHeight * 0.4), r = pages[i].getBoundingClientRect();
    const down = e.deltaY > 0;
    // a page taller than the window scrolls normally until its edge
    if (down ? r.bottom > window.innerHeight + 4 : r.top < -4) return;
    const next = pages[i + (down ? 1 : -1)];
    if (!next) return;
    e.preventDefault();
    if (busy) return;
    busy = true;
    next.scrollIntoView({ block: down ? "start" : "end", behavior: calm.matches ? "auto" : "smooth" });
    setTimeout(() => { busy = false; }, 750);
  }, { passive: false });

  // ---- 2. the line at the top ----
  let waiting = false;
  function dress() {
    waiting = false;
    const page = pages[at(nav.offsetHeight / 2)];
    const tall = page.offsetHeight > window.innerHeight + 4 || (window.innerWidth <= 900 && page.matches(".step"));
    const dark = page.matches(".page-title, .page-answer");
    const bg = getComputedStyle(page).backgroundColor;
    nav.classList.toggle("is-dark", dark);
    const solid = bg === "rgba(0, 0, 0, 0)" ? "var(--paper)" : bg;
    nav.style.setProperty("--hole", solid);   // inside of the dots not reached yet
    // text slides under the line on tall pages, and charts do on phones, so only those need a solid strip behind it
    nav.style.backgroundColor = tall ? solid : "transparent";
  }
  const onScroll = () => { if (!waiting) { waiting = true; requestAnimationFrame(dress); } };
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
  dress();

  // ---- 3. sources and back ----
  const sources = document.getElementById("sources");
  const back = document.querySelector(".back-to-reading");
  let place = null; // the page the reader left, and how far into it they were
  document.addEventListener("click", (e) => {
    const link = e.target.closest('a.to-sources, a.stop[href="#sources"]');
    if (!link) return;
    const page = pages[at(window.innerHeight * 0.4)];
    if (page === sources) return;
    place = { page, into: -page.getBoundingClientRect().top };
    back.hidden = false;
    if (link.matches(".stop")) return; // the dot goes to the top of the sources, like any link
    e.preventDefault();
    const fold = document.querySelector(link.getAttribute("href"));
    sources.querySelectorAll("details").forEach((d) => { d.open = d === fold; });
    fold.scrollIntoView({ block: "start" });
    fold.querySelector("summary").focus({ preventScroll: true });
  });
  back.addEventListener("click", () => {
    back.hidden = true;
    if (place) window.scrollTo(0, window.scrollY + place.page.getBoundingClientRect().top + place.into);
  });
  // scrolled back up to the story by hand: the button has nothing left to do
  new IntersectionObserver(([entry]) => { if (!entry.isIntersecting && entry.boundingClientRect.top > 0) back.hidden = true; })
    .observe(sources);

  // ---- 4. back to top: offered whenever the reader scrolls up ----
  const toTop = document.querySelector(".back-to-top");
  let last = window.scrollY;
  window.addEventListener("scroll", () => {
    const y = window.scrollY;
    if (y < window.innerHeight * 0.5) toTop.hidden = true;
    else if (Math.abs(y - last) > 6) toTop.hidden = y > last;
    if (Math.abs(y - last) > 6) last = y;
  }, { passive: true });
  toTop.addEventListener("click", () => {
    toTop.hidden = back.hidden = true;
    document.querySelector('.stop[href="#intro"]').click(); // same as the first dot
  });
}
