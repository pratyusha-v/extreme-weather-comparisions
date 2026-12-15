// game.js — "Make your call": readers guess each answer before the chart, then see
// their guesses next to the data at the end of that question.
// Usage:
//   const calls = createCalls();                                  // remembers picks
//   createCallCard(document.querySelector("#q1-call"), "q1", calls); // one card before each question
//   createScoreboard(document.querySelector("#q1-result"), calls, answerKey, "q1"); // after each question
// Build answerKey with ANSWER_KEY plus keyFromQ2(q2Data) (see the handoff doc).

export const DISASTERS = [
  { key: "heat", label: "Heat waves", color: "#d6604d" },
  { key: "wildfire", label: "Wildfire", color: "#c08a2b" },
  { key: "tornado", label: "Tornadoes", color: "#5e7fa8" },
  { key: "hurricane", label: "Hurricanes", color: "#3f9c8f" }
];

// The three choices on every card. A and B carry each question's own wording.
export const QUESTIONS = [
  { id: "q1", title: "Is it happening more often?", A: "More often now", B: "Only looks that way" },
  { id: "q2", title: "Why are costs rising?", A: "Costs show it's worse", B: "More stuff in the way" },
  { id: "q3", title: "Was it worse in the past?", A: "Worse than ever now", B: "We've seen this before" },
  { id: "q4", title: "Can we blame climate change?", A: "Yes, climate made it worse", B: "Can't say it did" }
];
const MIXED = "Mixed";

// What the data says, from each question's verdicts. null = this disaster isn't tested there.
// Q2 comes from the data at run time: keyFromQ2().
export const ANSWER_KEY = {
  q1: { heat: "A", wildfire: "mixed", tornado: "B", hurricane: "mixed" },
  q2: null,
  q3: { heat: "B", wildfire: "mixed", tornado: "B", hurricane: "B" },
  q4: { heat: "A", wildfire: "mixed", tornado: "B", hurricane: "mixed" }
};

// One short reason per cell, shown on the scoreboard.
export const REASONS = {
  q1: { heat: "About 2 a year in the 1960s, about 6 in the 2010s.", wildfire: "Fewer fires than in the 1990s, but about twice the land burned.",
        tornado: "Most of the rise is weak tornadoes we now detect.", hurricane: "Short-lived storms explain part of the rise, but not all." },
  q3: { heat: "The 1930s are still the worst on record.", wildfire: "Worse since 1983; older counts can't compare.",
        tornado: "Strong tornadoes were more common decades ago.", hurricane: "Major landfalls have clustered before." },
  q4: { heat: "Studies and the IPCC point to climate.", wildfire: "Climate worsens fire weather; fuel and homes matter too.",
        tornado: "No one can test tornadoes yet.", hurricane: "Wetter storms, yes; more storms, unclear." }
};

// Q2's answers come from the cost data. If inflation and extra homes explain at least a quarter of
// the rise but the cost is still higher, both sides are partly right: "mixed".
export function keyFromQ2(q2Data) {
  const key = {};
  const reasons = {};
  for (const { key: name, verdict, periods } of q2Data.rows) {
    const first = periods[0], last = periods[periods.length - 1];
    const explained = 1 - (last.homes_per_year - first.homes_per_year) / (last.raw_per_year - first.raw_per_year);
    const stillHigher = verdict.startsWith("Still higher");
    key[name] = stillHigher ? (explained >= 0.25 ? "mixed" : "A")
      : name === "heat" && !verdict.includes("adjust") ? "mixed" : "B";
    reasons[name] = stillHigher
      ? `${(last.homes_per_year / first.homes_per_year).toFixed(1)} times the 2000s, even after inflation and extra homes explain ${Math.round(explained * 100)}% of the rise.`
      : `${verdict}.`;
  }
  REASONS.q2 = reasons;
  return key;
}

// ---------- remembering picks ----------

const STORE_KEY = "ew-calls-v1";

export function createCalls() {
  let state = { picks: {}, locked: {} };
  try { state = JSON.parse(localStorage.getItem(STORE_KEY)) ?? state; } catch { /* storage blocked: keep in memory */ }
  const listeners = new Set();
  const save = () => {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch { /* fine */ }
    listeners.forEach((fn) => fn(state));
  };
  return {
    get: () => state,
    pick(q, disaster, choice) {
      if (state.locked[q]) return;
      state.picks[q] = { ...state.picks[q], [disaster]: choice };
      save();
    },
    lock(q) { state.locked[q] = true; save(); },
    reset() { state = { picks: {}, locked: {} }; save(); },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
  };
}

// ---------- styles (injected once, all classes start with ew-) ----------

function injectStyles() {
  if (document.getElementById("ew-styles")) return;
  const css = `
  .ew-card{border:1px solid #ddd;border-radius:10px;padding:18px 20px;margin:32px 0;max-width:720px;background:#fff;color:#222}
  .ew-card h3{margin:0 0 4px;font-size:20px}
  .ew-card p{margin:0 0 14px;color:#555;font-size:15px}
  .ew-row{display:grid;grid-template-columns:120px 1fr;gap:10px;align-items:center;padding:8px 0;border-top:1px solid #eee;margin:0;border-left:0;border-right:0;border-bottom:0}
  .ew-row legend{font-weight:700;float:left;padding:0}
  .ew-swatch{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:6px}
  .ew-choices{display:flex;flex-wrap:wrap;gap:6px}
  .ew-btn{font:inherit;font-size:14px;padding:7px 11px;border-radius:999px;border:1px solid #bbb;background:#fff;color:#222;cursor:pointer}
  .ew-btn[aria-pressed="true"]{background:#222;color:#fff;border-color:#222}
  .ew-btn:disabled{cursor:default;opacity:.65}
  .ew-btn[aria-pressed="true"]:disabled{opacity:1}
  .ew-actions{display:flex;gap:14px;align-items:center;margin-top:14px;flex-wrap:wrap}
  .ew-lock{font:inherit;font-weight:700;padding:9px 16px;border-radius:8px;border:0;background:#222;color:#fff;cursor:pointer}
  .ew-lock:disabled{background:#999;cursor:default}
  .ew-link{font:inherit;font-size:14px;background:none;border:0;color:#555;text-decoration:underline;cursor:pointer;padding:0}
  .ew-status{font-size:14px;color:#555}
  .ew-board{max-width:900px;margin:16px 0;color:#222}
  .ew-board table{width:100%;border-collapse:collapse;table-layout:fixed}
  .ew-board th,.ew-board td{border-bottom:1px solid #e5e5e5;padding:10px 8px;text-align:left;vertical-align:top;font-size:14px}
  .ew-board th{font-size:13px;color:#555}
  .ew-ans{font-weight:700;display:block}
  .ew-you{display:block;margin-top:4px;font-size:13px}
  .ew-why{display:block;margin-top:4px;color:#666;font-size:12px}
  .ew-new{background:#fbf7ec}
  .ew-closed th,.ew-closed td{color:#aaa}
  .ew-closed td{font-style:italic}
  .ew-hit{color:#1b7a3a}.ew-miss{color:#b23b2e}
  .ew-total{font-size:22px;font-weight:700;margin:6px 0 2px}
  @media (max-width:600px){.ew-row{grid-template-columns:1fr}.ew-board th,.ew-board td{padding:8px 3px;font-size:11.5px}.ew-board thead .ew-swatch{display:block}.ew-why{display:none}}
  `;
  document.head.append(Object.assign(document.createElement("style"), { id: "ew-styles", textContent: css }));
}

const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
};
const choiceLabel = (q, choice) => (choice === "mixed" ? MIXED : q[choice]);

// ---------- the card before each question ----------

export function createCallCard(container, questionId, calls) {
  injectStyles();
  const q = QUESTIONS.find((d) => d.id === questionId);
  const card = el("section", { className: "ew-card", ariaLabel: `Make your call: ${q.title}` });
  card.append(
    el("h3", { textContent: `Make your call: ${q.title}` }),
    el("p", { textContent: "Which side does the data back? Guess now, check at the end of this question." })
  );

  const buttons = [];
  for (const d of DISASTERS) {
    const row = el("fieldset", { className: "ew-row" });
    const legend = el("legend", {}, el("span", { className: "ew-swatch", style: `background:${d.color}` }), d.label);
    const choices = el("div", { className: "ew-choices" });
    for (const choice of ["A", "mixed", "B"]) {
      const b = el("button", { type: "button", className: "ew-btn", textContent: choiceLabel(q, choice) });
      b.addEventListener("click", () => calls.pick(q.id, d.key, choice));
      b.dataset.disaster = d.key;
      b.dataset.choice = choice;
      buttons.push(b);
      choices.append(b);
    }
    row.append(legend, choices);
    card.append(row);
  }

  const lock = el("button", { type: "button", className: "ew-lock", textContent: "Lock in" });
  const skip = el("button", { type: "button", className: "ew-link", textContent: "Skip this one" });
  const status = el("span", { className: "ew-status", role: "status" });
  lock.addEventListener("click", () => calls.lock(q.id));
  skip.addEventListener("click", () => calls.lock(q.id));
  card.append(el("div", { className: "ew-actions" }, lock, skip, status));
  container.replaceChildren(card);

  const render = (state) => {
    const picks = state.picks[q.id] ?? {};
    const locked = !!state.locked[q.id];
    const n = Object.keys(picks).length;
    for (const b of buttons) {
      b.setAttribute("aria-pressed", String(picks[b.dataset.disaster] === b.dataset.choice));
      b.disabled = locked;
    }
    lock.disabled = locked || n === 0;
    skip.hidden = locked;
    status.textContent = locked
      ? (n ? `Locked in (${n} of 4). Scroll on to see who's right.` : "Skipped. Scroll on to see who's right.")
      : n ? `${n} of 4 picked` : "";
  };
  calls.subscribe(render);
  render(calls.get());
}

// ---------- the scoreboard ----------
// One table, shown at the end of every question. It opens a row at a time: at the end of question 2,
// rows 1 and 2 are filled in and rows 3 and 4 are still closed. After question 4 it is complete.

export function createScoreboard(container, calls, answerKey, questionId) {
  injectStyles();
  const upTo = QUESTIONS.findIndex((q) => q.id === questionId);
  const isLast = upTo === QUESTIONS.length - 1;
  const board = el("section", { className: "ew-board", ariaLabel: "Your calls and what the data says" });
  container.replaceChildren(board);

  const scoreOf = (state, q) => {
    const picks = state.picks[q.id] ?? {};
    const tried = DISASTERS.filter((d) => picks[d.key] && answerKey[q.id]?.[d.key]);
    return { tried: tried.length, hits: tried.filter((d) => picks[d.key] === answerKey[q.id][d.key]).length };
  };

  const openRow = (state, q, isNew) => {
    const cells = DISASTERS.map((d) => {
      const answer = answerKey[q.id]?.[d.key];
      if (!answer) return el("td", {}, el("span", { className: "ew-ans", textContent: "—" }));
      const td = el("td", {}, el("span", { className: "ew-ans", textContent: choiceLabel(q, answer) }));
      const pick = state.picks[q.id]?.[d.key];
      if (pick) {
        const hit = pick === answer;
        td.append(el("span", { className: `ew-you ${hit ? "ew-hit" : "ew-miss"}`,
          textContent: hit ? "✓ You got it" : `✗ You said: ${choiceLabel(q, pick)}` }));
      }
      const why = REASONS[q.id]?.[d.key];
      if (why && isNew) td.append(el("span", { className: "ew-why", textContent: why })); // reasons only for the new row
      return td;
    });
    return el("tr", { className: isNew ? "ew-new" : "" }, el("th", { scope: "row", textContent: q.title }), ...cells);
  };
  const closedRow = (q, i) => el("tr", { className: "ew-closed" },
    el("th", { scope: "row", textContent: q.title }),
    el("td", { colSpan: DISASTERS.length, textContent: `Opens after question ${i + 1}` }));

  const render = (state) => {
    const here = scoreOf(state, QUESTIONS[upTo]);
    const all = QUESTIONS.slice(0, upTo + 1).map((q) => scoreOf(state, q))
      .reduce((a, b) => ({ tried: a.tried + b.tried, hits: a.hits + b.hits }));
    const matched = (s) => `${s.hits} of ${s.tried}`;
    const headline = isLast
      ? (all.tried ? `You matched the data on ${matched(all)} calls.` : "Here's the full picture.")
      : (here.tried ? `You matched the data on ${matched(here)}.` : "Here's what the data says.");
    const sub = isLast ? "Look across each row: not one question has a single answer for every disaster."
      : upTo > 0 && all.tried ? `That makes ${matched(all)} so far.` : "The other rows open as you go.";
    const head = el("tr", {}, el("th", { textContent: "Question" }),
      ...DISASTERS.map((d) => el("th", {}, el("span", { className: "ew-swatch", style: `background:${d.color}` }), d.label)));
    board.replaceChildren(
      el("p", { className: "ew-total", textContent: headline }),
      el("p", { className: "ew-status", textContent: sub }),
      el("div", { style: "overflow-x:auto" }, el("table", {}, el("thead", {}, head),
        el("tbody", {}, ...QUESTIONS.map((q, i) => (i <= upTo ? openRow(state, q, i === upTo) : closedRow(q, i))))))
    );
    if (!isLast) return;
    const reset = el("button", { type: "button", className: "ew-link", textContent: "Clear my calls and play again" });
    reset.addEventListener("click", () => { calls.reset(); location.hash = "#q1"; });
    board.append(el("div", { className: "ew-actions" }, reset));
  };
  calls.subscribe(render);
  render(calls.get());
}
