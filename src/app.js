/* The game.
 *
 * All the thinking lives in the engine modules; this file is state, input and
 * paint. The one part with real judgement in it is the hint flow — see below. */

import { CELLS, PEERS, UNITS_OF, candidates, fromString81, bit, digits } from "./grid.js";
import { findStep, cellName } from "./techniques.js";
import { puzzleNumber, mulberry32 } from "./rng.js";

const $ = (id) => document.getElementById(id);
const board = $("board");

let pack = null;
let state = null;
let tick = null;

/* ── state ─────────────────────────────────────────────────────────────── */

function newGame(levelKey, index, { daily = false, number = null } = {}) {
  const level = pack.levels[levelKey];
  const entry = level.puzzles[index % level.puzzles.length];

  state = {
    levelKey,
    levelName: level.name,
    blurb: level.blurb,
    given: fromString81(entry.p),
    grid: fromString81(entry.p),
    solution: fromString81(entry.s),
    notes: Array.from({ length: CELLS }, () => new Set()),
    history: [],
    selected: null,
    notesMode: false,
    hint: null,
    startedAt: Date.now(),
    elapsed: 0,
    finished: false,
    daily,
    number: number ?? index + 1
  };

  $("puzzle-label").textContent = daily ? `Daily #${state.number}` : `#${state.number}`;
  $("level-label").textContent = level.name;
  $("level-blurb").textContent = level.blurb;
  $("done").hidden = true;
  closeHint();
  for (const b of document.querySelectorAll(".level")) {
    b.setAttribute("aria-current", String(b.dataset.level === levelKey));
  }
  startTimer();
  render();
}

function startTimer() {
  clearInterval(tick);
  tick = setInterval(() => {
    if (state.finished) return;
    state.elapsed = Math.floor((Date.now() - state.startedAt) / 1000);
    $("timer").textContent = `${Math.floor(state.elapsed / 60)}:${String(state.elapsed % 60).padStart(2, "0")}`;
  }, 250);
}

const snapshot = () => ({
  grid: Int8Array.from(state.grid),
  notes: state.notes.map((s) => new Set(s))
});

function pushHistory() {
  state.history.push(snapshot());
  if (state.history.length > 200) state.history.shift();
}

function undo() {
  const prev = state.history.pop();
  if (!prev) return;
  state.grid = prev.grid;
  state.notes = prev.notes;
  state.finished = false;
  $("done").hidden = true;
  render();
}

/* ── moves ─────────────────────────────────────────────────────────────── */

function place(digit) {
  const i = state.selected;
  if (i === null || state.given[i] !== 0 || state.finished) return;
  pushHistory();

  if (state.notesMode) {
    const set = state.notes[i];
    set.has(digit) ? set.delete(digit) : set.add(digit);
  } else {
    state.grid[i] = state.grid[i] === digit ? 0 : digit;
    state.notes[i].clear();
    // Entering a digit retires that pencil mark from everything it sees.
    if (state.grid[i] !== 0) for (const p of PEERS[i]) state.notes[p].delete(digit);
  }
  closeHint();
  render();
  checkDone();
}

function erase() {
  const i = state.selected;
  if (i === null || state.given[i] !== 0 || state.finished) return;
  pushHistory();
  state.grid[i] = 0;
  state.notes[i].clear();
  render();
}

function checkDone() {
  if (state.grid.some((v, i) => v !== state.solution[i])) return;
  state.finished = true;
  clearInterval(tick);
  const mins = Math.floor(state.elapsed / 60);
  const secs = String(state.elapsed % 60).padStart(2, "0");
  $("done-sub").textContent = `${state.levelName} · ${mins}:${secs}`;
  $("done").hidden = false;
}

/* ── hints ─────────────────────────────────────────────────────────────── */

/**
 * The reason this project exists.
 *
 * Nearly every sudoku's "hint" fills in a digit, which teaches nothing and
 * is indistinguishable from giving up. Here a hint names the technique, says
 * why it applies in plain words, and highlights the cells it reasons about —
 * then waits. Applying it is a second, separate press.
 *
 * It also has to cope with a board the player has already got wrong. Running
 * the technique engine on a contradictory grid produces confident nonsense,
 * so wrong entries are detected first and reported as what they are.
 */
function requestHint() {
  if (state.finished) return;

  const wrong = [];
  for (let i = 0; i < CELLS; i++) {
    if (state.grid[i] !== 0 && state.grid[i] !== state.solution[i]) wrong.push(i);
  }
  if (wrong.length > 0) {
    state.hint = {
      technique: "Check your work",
      reason: wrong.length === 1
        ? `${cellName(wrong[0])} does not match the solution. Everything below it follows from a wrong digit, so there is no useful next step until it changes.`
        : `${wrong.length} cells do not match the solution — ${wrong.slice(0, 4).map(cellName).join(", ")}${wrong.length > 4 ? " and others" : ""}. No technique can help while the grid contradicts itself.`,
      detail: "Highlighted in red.",
      focus: wrong,
      step: null
    };
    showHint();
    return;
  }

  const cand = candidates(state.grid);
  const step = findStep(state.grid, cand);

  if (!step) {
    state.hint = {
      technique: "Nothing to show",
      reason: "This engine knows singles, locked candidates, subsets and X-Wing. It cannot find a next step here, which means the rest needs a technique it does not implement.",
      detail: "Shipped puzzles are all solvable with what it knows, so this should only appear mid-solve on an unusual grid.",
      focus: [],
      step: null
    };
    showHint();
    return;
  }

  state.hint = {
    technique: step.technique,
    reason: step.reason,
    detail: step.detail || "",
    focus: step.focus,
    step
  };
  showHint();
}

function showHint() {
  const h = state.hint;
  $("explain-technique").textContent = h.technique;
  $("explain-reason").textContent = h.reason;
  $("explain-detail").textContent = h.detail;
  $("explain-apply").hidden = !h.step;
  $("explain-apply").textContent = h.step && h.step.placements.length
    ? `Place ${h.step.placements[0].digit} in ${cellName(h.step.placements[0].cell)}`
    : "Apply these eliminations";
  $("explain").hidden = false;
  render();
}

function closeHint() {
  if (state) state.hint = null;
  $("explain").hidden = true;
}

/** Applying a hint writes what it proved: a digit, or the pencil marks it ruled out. */
function applyHint() {
  const h = state.hint;
  if (!h || !h.step) return;
  pushHistory();

  if (h.step.placements.length) {
    for (const { cell, digit } of h.step.placements) {
      state.grid[cell] = digit;
      state.notes[cell].clear();
      for (const p of PEERS[cell]) state.notes[p].delete(digit);
    }
  } else {
    /* An elimination has nowhere to live on the board itself, so it is written
     * into the pencil marks — filling them in first where the cell is empty,
     * otherwise the step would appear to do nothing. */
    const touched = new Set(h.step.eliminations.map((e) => e.cell));
    const cand = candidates(state.grid);
    for (const c of touched) {
      if (state.notes[c].size === 0) for (const d of digits(cand[c])) state.notes[c].add(d);
    }
    for (const { cell, digit } of h.step.eliminations) state.notes[cell].delete(digit);
  }

  closeHint();
  render();
  checkDone();
}

/* ── rendering ─────────────────────────────────────────────────────────── */

function render() {
  const sel = state.selected;
  const selDigit = sel !== null ? state.grid[sel] : 0;
  const hintCells = new Set(state.hint ? state.hint.focus : []);
  const hintTargets = new Set(
    state.hint && state.hint.step ? state.hint.step.placements.map((p) => p.cell) : []
  );

  for (let i = 0; i < CELLS; i++) {
    const cell = board.children[i];
    const v = state.grid[i];
    const given = state.given[i] !== 0;

    let text = "";
    let notesHtml = "";
    if (v !== 0) {
      text = String(v);
    } else if (state.notes[i].size) {
      notesHtml = `<div class="notes">${
        Array.from({ length: 9 }, (_, k) => {
          const d = k + 1;
          return `<span>${state.notes[i].has(d) ? d : ""}</span>`;
        }).join("")
      }</div>`;
    }
    cell.innerHTML = notesHtml || text;

    const peer = sel !== null && sel !== i && PEERS[sel].includes(i);
    const match = selDigit !== 0 && v === selDigit && i !== sel;
    const wrong = v !== 0 && !given && v !== state.solution[i];

    cell.className = "cell"
      + (given ? " given" : "")
      + (peer ? " peer" : "")
      + (match ? " match" : "")
      + (i === sel ? " selected" : "")
      + (wrong ? " wrong" : "")
      + (hintCells.has(i) ? " hinted" : "")
      + (hintTargets.has(i) ? " hint-target" : "");

    cell.setAttribute("aria-label",
      `${cellName(i)}${v ? `, ${v}${given ? ", given" : ""}` : ", empty"}`);
  }

  // Remaining count per digit, so the pad doubles as a tally.
  for (let d = 1; d <= 9; d++) {
    const used = state.grid.reduce((a, v) => a + (v === d ? 1 : 0), 0);
    const btn = $(`num-${d}`);
    btn.dataset.left = String(9 - used);
    btn.querySelector(".left").textContent = 9 - used > 0 ? String(9 - used) : "";
  }
}

/* ── input ─────────────────────────────────────────────────────────────── */

function select(i) {
  state.selected = i;
  render();
}

function move(dx, dy) {
  const cur = state.selected ?? 0;
  const r = Math.min(8, Math.max(0, ((cur / 9) | 0) + dy));
  const c = Math.min(8, Math.max(0, (cur % 9) + dx));
  select(r * 9 + c);
}

function toggleNotes() {
  state.notesMode = !state.notesMode;
  const b = $("notes");
  b.setAttribute("aria-pressed", String(state.notesMode));
  $("notes-state").textContent = state.notesMode ? "on" : "off";
}

/* ── boot ──────────────────────────────────────────────────────────────── */

function buildBoard() {
  board.innerHTML = "";
  for (let i = 0; i < CELLS; i++) {
    const cell = document.createElement("div");
    cell.className = "cell";
    cell.setAttribute("role", "gridcell");
    cell.tabIndex = -1;
    cell.addEventListener("pointerdown", () => select(i));
    board.appendChild(cell);
  }
}

function buildPad() {
  const pad = $("pad");
  pad.innerHTML = "";
  for (let d = 1; d <= 9; d++) {
    const b = document.createElement("button");
    b.className = "num";
    b.id = `num-${d}`;
    b.innerHTML = `${d}<span class="left"></span>`;
    b.setAttribute("aria-label", `Place ${d}`);
    b.addEventListener("click", () => place(d));
    pad.appendChild(b);
  }
}

function buildLevels() {
  const box = $("levels");
  box.innerHTML = "";
  for (const [key, level] of Object.entries(pack.levels)) {
    const b = document.createElement("button");
    b.className = "level";
    b.dataset.level = key;
    b.innerHTML = `<span>${level.name}</span><span class="tier">${level.puzzles.length} puzzles</span>`;
    b.addEventListener("click", () => {
      const idx = Math.floor(Math.random() * level.puzzles.length);
      newGame(key, idx, { number: idx + 1 });
    });
    box.appendChild(b);
  }
}

function startDaily() {
  const n = puzzleNumber();
  // Same day, same puzzle, for everyone — chosen by a seeded draw rather
  // than n % length, so consecutive days are not consecutive puzzles.
  const levelKeys = Object.keys(pack.levels);
  const rng = mulberry32(n * 2654435761);
  const key = levelKeys[Math.floor(rng() * levelKeys.length)];
  const idx = Math.floor(rng() * pack.levels[key].puzzles.length);
  newGame(key, idx, { daily: true, number: n });
}

document.addEventListener("keydown", (e) => {
  if (!state) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key;

  if (k >= "1" && k <= "9") { place(Number(k)); e.preventDefault(); return; }
  if (k === "Backspace" || k === "Delete" || k === "0") { erase(); e.preventDefault(); return; }
  if (k === "ArrowUp") { move(0, -1); e.preventDefault(); return; }
  if (k === "ArrowDown") { move(0, 1); e.preventDefault(); return; }
  if (k === "ArrowLeft") { move(-1, 0); e.preventDefault(); return; }
  if (k === "ArrowRight") { move(1, 0); e.preventDefault(); return; }

  const lower = k.toLowerCase();
  if (lower === "n") { toggleNotes(); e.preventDefault(); }
  if (lower === "h") { requestHint(); e.preventDefault(); }
  if (lower === "u") { undo(); e.preventDefault(); }
  if (k === "Escape") closeHint();
});

$("notes").addEventListener("click", toggleNotes);
$("undo").addEventListener("click", undo);
$("erase").addEventListener("click", erase);
$("hint").addEventListener("click", requestHint);
$("explain-close").addEventListener("click", closeHint);
$("explain-apply").addEventListener("click", applyHint);
$("daily").addEventListener("click", startDaily);
$("done-next").addEventListener("click", () => {
  const keys = Object.keys(pack.levels);
  const key = state.levelKey;
  const idx = Math.floor(Math.random() * pack.levels[key].puzzles.length);
  newGame(key, idx, { number: idx + 1 });
});

(async function boot() {
  const res = await fetch(new URL("./pack.json", import.meta.url));
  if (!res.ok) {
    document.body.innerHTML = `<p style="padding:2rem">Could not load the puzzle pack (${res.status}). Run <code>npm run pack</code> and serve over HTTP.</p>`;
    return;
  }
  pack = await res.json();
  buildBoard();
  buildPad();
  buildLevels();
  startDaily();
  select(state.given.findIndex((v) => v === 0));
})();
