/* The techniques a person would actually use.
 *
 * This engine exists so two things can be honest rather than approximated:
 *
 *   Difficulty. The usual shortcut is to count clues, which is close to
 *   meaningless — a 26-clue puzzle solvable by scanning is easier than a
 *   32-clue one needing locked candidates. Grading here asks what you have to
 *   *know* to finish, which is what difficulty actually is.
 *
 *   Hints. Most implementations reveal a digit, which teaches nothing. Every
 *   step below carries the reasoning that produced it, so a hint can say why.
 *
 * Each finder returns a step, or null. They are tried easiest-first, so the
 * hardest technique a puzzle forces is a fair measure of the puzzle.
 */

import {
  UNITS, UNIT_KIND, UNITS_OF, PEERS, CELLS,
  bit, digits, popcount, soleDigit, rowOf, colOf, boxOf
} from "./grid.js";

/** R1C1-style naming, which is how sudoku solvers everywhere refer to cells. */
export const cellName = (i) => `R${rowOf(i) + 1}C${colOf(i) + 1}`;
const unitName = (ui) =>
  ui < 9 ? `row ${ui + 1}` : ui < 18 ? `column ${ui - 8}` : `box ${ui - 17}`;
const list = (xs) => xs.length === 1 ? xs[0]
  : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;

/* ── tier 1 ─────────────────────────────────────────────────────────────── */

/** A cell with exactly one candidate left. */
export function nakedSingle(grid, cand) {
  for (let i = 0; i < CELLS; i++) {
    if (grid[i] !== 0 || popcount(cand[i]) !== 1) continue;
    const d = soleDigit(cand[i]);
    const blockers = PEERS[i].filter((p) => grid[p] !== 0).length;
    return {
      technique: "Naked single",
      tier: 1,
      placements: [{ cell: i, digit: d }],
      eliminations: [],
      focus: [i],
      reason: `${cellName(i)} has only one digit left: its row, column and box already account for the other eight, so it must be ${d}.`,
      detail: `${blockers} of its 20 peers are filled.`
    };
  }
  return null;
}

/** A digit with exactly one home left in some unit. */
export function hiddenSingle(grid, cand) {
  for (let ui = 0; ui < UNITS.length; ui++) {
    const unit = UNITS[ui];
    for (let d = 1; d <= 9; d++) {
      const b = bit(d);
      // Already placed in this unit?
      if (unit.some((c) => grid[c] === d)) continue;
      const spots = unit.filter((c) => grid[c] === 0 && (cand[c] & b));
      if (spots.length !== 1) continue;
      const i = spots[0];
      // A naked single is the simpler reading of the same cell; leave it.
      if (popcount(cand[i]) === 1) continue;
      return {
        technique: "Hidden single",
        tier: 1,
        placements: [{ cell: i, digit: d }],
        eliminations: [],
        focus: [i],
        unit: ui,
        reason: `${d} has to go somewhere in ${unitName(ui)}, and ${cellName(i)} is the only cell there that can still take it.`,
        detail: `Every other empty cell in that ${UNIT_KIND[ui]} is blocked from holding ${d}.`
      };
    }
  }
  return null;
}

/* ── tier 2: locked candidates ──────────────────────────────────────────── */

/**
 * Pointing: within a box, a digit is confined to one row or column — so it
 * can be removed from the rest of that line.
 */
export function pointing(grid, cand) {
  for (let b = 18; b <= 26; b++) {
    const box = UNITS[b];
    for (let d = 1; d <= 9; d++) {
      const bb = bit(d);
      if (box.some((c) => grid[c] === d)) continue;
      const spots = box.filter((c) => grid[c] === 0 && (cand[c] & bb));
      if (spots.length < 2) continue;

      for (const [axis, of, base] of [["row", rowOf, 0], ["column", colOf, 9]]) {
        const line = of(spots[0]);
        if (!spots.every((c) => of(c) === line)) continue;

        const lineUnit = base + line;
        const elim = UNITS[lineUnit]
          .filter((c) => grid[c] === 0 && (cand[c] & bb) && !spots.includes(c))
          .map((c) => ({ cell: c, digit: d }));
        if (elim.length === 0) continue;

        return {
          technique: "Pointing pair",
          tier: 2,
          placements: [],
          eliminations: elim,
          focus: spots,
          unit: b,
          reason: `In box ${b - 17}, every remaining spot for ${d} lies in ${axis} ${line + 1} (${list(spots.map(cellName))}). Wherever it ends up, that ${axis} already has its ${d} — so ${d} can be struck from the rest of it.`,
          detail: `Removes ${d} from ${list(elim.map((e) => cellName(e.cell)))}.`
        };
      }
    }
  }
  return null;
}

/**
 * Claiming: within a row or column, a digit is confined to one box — so it
 * can be removed from the rest of that box.
 */
export function claiming(grid, cand) {
  for (let ui = 0; ui < 18; ui++) {
    const unit = UNITS[ui];
    for (let d = 1; d <= 9; d++) {
      const bb = bit(d);
      if (unit.some((c) => grid[c] === d)) continue;
      const spots = unit.filter((c) => grid[c] === 0 && (cand[c] & bb));
      if (spots.length < 2) continue;

      const box = boxOf(spots[0]);
      if (!spots.every((c) => boxOf(c) === box)) continue;

      const elim = UNITS[18 + box]
        .filter((c) => grid[c] === 0 && (cand[c] & bb) && !spots.includes(c))
        .map((c) => ({ cell: c, digit: d }));
      if (elim.length === 0) continue;

      return {
        technique: "Claiming",
        tier: 2,
        placements: [],
        eliminations: elim,
        focus: spots,
        unit: ui,
        reason: `In ${unitName(ui)}, ${d} can only go in box ${box + 1} (${list(spots.map(cellName))}). That box's ${d} is therefore spoken for by this ${UNIT_KIND[ui]}.`,
        detail: `Removes ${d} from ${list(elim.map((e) => cellName(e.cell)))}.`
      };
    }
  }
  return null;
}

/* ── tier 3: subsets ────────────────────────────────────────────────────── */

/**
 * Naked subset: n cells in a unit sharing exactly n candidates between them.
 * Those n digits are used up by those n cells, whatever the order.
 */
export function nakedSubset(grid, cand, size) {
  for (let ui = 0; ui < UNITS.length; ui++) {
    const open = UNITS[ui].filter((c) => grid[c] === 0 && popcount(cand[c]) > 1);
    if (open.length <= size) continue;

    const combos = combinations(open, size);
    for (const combo of combos) {
      let mask = 0;
      for (const c of combo) mask |= cand[c];
      if (popcount(mask) !== size) continue;

      const ds = digits(mask);
      const elim = [];
      for (const c of UNITS[ui]) {
        if (grid[c] !== 0 || combo.includes(c)) continue;
        for (const d of ds) if (cand[c] & bit(d)) elim.push({ cell: c, digit: d });
      }
      if (elim.length === 0) continue;

      const word = size === 2 ? "pair" : size === 3 ? "triple" : "quad";
      return {
        technique: `Naked ${word}`,
        tier: 3,
        placements: [],
        eliminations: elim,
        focus: combo,
        unit: ui,
        reason: `${list(combo.map(cellName))} in ${unitName(ui)} hold only ${list(ds.map(String))} between them. Those ${size} cells use up those ${size} digits in some order, so no other cell in the ${UNIT_KIND[ui]} can take them.`,
        detail: `Removes ${elim.length} candidate${elim.length === 1 ? "" : "s"}.`
      };
    }
  }
  return null;
}

/**
 * Hidden subset: n digits in a unit that can only appear in the same n cells.
 * Those cells are theirs, so any other candidate in them goes.
 */
export function hiddenSubset(grid, cand, size) {
  for (let ui = 0; ui < UNITS.length; ui++) {
    const unit = UNITS[ui];
    const open = unit.filter((c) => grid[c] === 0);
    const live = [];
    for (let d = 1; d <= 9; d++) {
      if (unit.some((c) => grid[c] === d)) continue;
      const spots = open.filter((c) => cand[c] & bit(d));
      if (spots.length >= 2 && spots.length <= size) live.push({ d, spots });
    }
    if (live.length < size) continue;

    for (const combo of combinations(live, size)) {
      const cells = new Set();
      for (const { spots } of combo) spots.forEach((c) => cells.add(c));
      if (cells.size !== size) continue;

      const ds = combo.map((x) => x.d);
      const keep = ds.reduce((m, d) => m | bit(d), 0);
      const elim = [];
      for (const c of cells) {
        const extra = cand[c] & ~keep;
        for (const d of digits(extra)) elim.push({ cell: c, digit: d });
      }
      if (elim.length === 0) continue;

      const word = size === 2 ? "pair" : size === 3 ? "triple" : "quad";
      return {
        technique: `Hidden ${word}`,
        tier: 3,
        placements: [],
        eliminations: elim,
        focus: [...cells],
        unit: ui,
        reason: `In ${unitName(ui)}, ${list(ds.map(String))} can only appear in ${list([...cells].map(cellName))}. Those ${size} digits fill those ${size} cells, so nothing else can.`,
        detail: `Removes ${elim.length} candidate${elim.length === 1 ? "" : "s"}.`
      };
    }
  }
  return null;
}

/* ── tier 4 ─────────────────────────────────────────────────────────────── */

/**
 * X-Wing: a digit confined to the same two columns in two different rows
 * (or the mirror). Those four corners lock the digit into one diagonal pair,
 * clearing it from the rest of both columns.
 */
export function xWing(grid, cand) {
  for (const orient of ["row", "column"]) {
    const lines = orient === "row"
      ? Array.from({ length: 9 }, (_, r) => UNITS[r])
      : Array.from({ length: 9 }, (_, c) => UNITS[9 + c]);
    const cross = orient === "row" ? colOf : rowOf;

    for (let d = 1; d <= 9; d++) {
      const bb = bit(d);
      const pairs = [];
      lines.forEach((line, li) => {
        if (line.some((c) => grid[c] === d)) return;
        const spots = line.filter((c) => grid[c] === 0 && (cand[c] & bb));
        if (spots.length === 2) pairs.push({ li, spots, keys: spots.map(cross) });
      });

      for (let a = 0; a < pairs.length; a++) {
        for (let b = a + 1; b < pairs.length; b++) {
          const [p, q] = [pairs[a], pairs[b]];
          if (p.keys[0] !== q.keys[0] || p.keys[1] !== q.keys[1]) continue;

          const corners = [...p.spots, ...q.spots];
          const elim = [];
          for (const key of p.keys) {
            const crossUnit = orient === "row" ? UNITS[9 + key] : UNITS[key];
            for (const c of crossUnit) {
              if (grid[c] !== 0 || corners.includes(c)) continue;
              if (cand[c] & bb) elim.push({ cell: c, digit: d });
            }
          }
          if (elim.length === 0) continue;

          const other = orient === "row" ? "columns" : "rows";
          return {
            technique: "X-Wing",
            tier: 4,
            placements: [],
            eliminations: elim,
            focus: corners,
            reason: `${d} sits in exactly two cells of two different ${orient}s, and they line up in the same ${other} — ${list(corners.map(cellName))}. Either diagonal pair takes the ${d}s, so those ${other} are covered.`,
            detail: `Removes ${d} from ${elim.length} other cell${elim.length === 1 ? "" : "s"}.`
          };
        }
      }
    }
  }
  return null;
}

function combinations(arr, k) {
  const out = [];
  const pick = (start, acc) => {
    if (acc.length === k) { out.push([...acc]); return; }
    for (let i = start; i < arr.length; i++) {
      acc.push(arr[i]);
      pick(i + 1, acc);
      acc.pop();
    }
  };
  pick(0, []);
  return out;
}

/* Easiest first: the first one that fires is the one a person would spot. */
export const FINDERS = [
  (g, c) => nakedSingle(g, c),
  (g, c) => hiddenSingle(g, c),
  (g, c) => pointing(g, c),
  (g, c) => claiming(g, c),
  (g, c) => nakedSubset(g, c, 2),
  (g, c) => hiddenSubset(g, c, 2),
  (g, c) => nakedSubset(g, c, 3),
  (g, c) => hiddenSubset(g, c, 3),
  (g, c) => xWing(g, c)
];

export function findStep(grid, cand) {
  for (const find of FINDERS) {
    const step = find(grid, cand);
    if (step) return step;
  }
  return null;
}
