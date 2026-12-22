/* The board, and the three kinds of group a cell belongs to.
 *
 * Cells are a flat array of 81, which keeps every lookup an index rather than
 * a pair of coordinates. Candidates are 9-bit masks in a Uint16Array: a
 * technique like "these two cells hold the same two digits" becomes a bitwise
 * comparison instead of set juggling, and the whole candidate grid is one
 * contiguous allocation that can be copied in a single call. */

export const SIZE = 9;
export const CELLS = 81;
export const ALL = 0x1ff;                 // bits 0-8 set: every digit possible

export const bit = (digit) => 1 << (digit - 1);
export const rowOf = (i) => (i / 9) | 0;
export const colOf = (i) => i % 9;
export const boxOf = (i) => ((i / 27) | 0) * 3 + ((i % 9) / 3 | 0);

export const popcount = (m) => {
  let n = 0;
  while (m) { m &= m - 1; n++; }
  return n;
};

/** The digits in a mask, as numbers. */
export function digits(mask) {
  const out = [];
  for (let d = 1; d <= 9; d++) if (mask & bit(d)) out.push(d);
  return out;
}

/** The single digit in a one-bit mask. */
export const soleDigit = (mask) => 32 - Math.clz32(mask);

/* The 27 units — nine rows, nine columns, nine boxes — precomputed once.
 * Every technique is expressed as something true within a unit. */
export const UNITS = (() => {
  const units = [];
  for (let r = 0; r < 9; r++) units.push(Array.from({ length: 9 }, (_, c) => r * 9 + c));
  for (let c = 0; c < 9; c++) units.push(Array.from({ length: 9 }, (_, r) => r * 9 + c));
  for (let b = 0; b < 9; b++) {
    const top = ((b / 3) | 0) * 27 + (b % 3) * 3;
    units.push([0, 1, 2, 9, 10, 11, 18, 19, 20].map((o) => top + o));
  }
  return units;
})();

export const UNIT_KIND = UNITS.map((_, i) => (i < 9 ? "row" : i < 18 ? "column" : "box"));

/** For each cell, the indices of the three units containing it. */
export const UNITS_OF = (() => {
  const of = Array.from({ length: CELLS }, () => []);
  UNITS.forEach((unit, ui) => unit.forEach((cell) => of[cell].push(ui)));
  return of;
})();

/** For each cell, every other cell sharing a unit with it. */
export const PEERS = (() => {
  return Array.from({ length: CELLS }, (_, i) => {
    const set = new Set();
    for (const ui of UNITS_OF[i]) for (const c of UNITS[ui]) if (c !== i) set.add(c);
    return [...set];
  });
})();

export const emptyGrid = () => new Int8Array(CELLS);
export const cloneGrid = (g) => Int8Array.from(g);

/**
 * Candidate masks for every empty cell. A filled cell gets 0, which keeps
 * "has candidates" and "is empty" from drifting apart.
 */
export function candidates(grid) {
  const cand = new Uint16Array(CELLS);
  for (let i = 0; i < CELLS; i++) {
    if (grid[i] !== 0) continue;
    let mask = ALL;
    for (const p of PEERS[i]) if (grid[p] !== 0) mask &= ~bit(grid[p]);
    cand[i] = mask;
  }
  return cand;
}

/** Does this grid break a rule? Empty cells are ignored. */
export function isConsistent(grid) {
  for (const unit of UNITS) {
    let seen = 0;
    for (const c of unit) {
      const v = grid[c];
      if (v === 0) continue;
      if (seen & bit(v)) return false;
      seen |= bit(v);
    }
  }
  return true;
}

export const isComplete = (grid) => grid.every((v) => v !== 0);

export const toString81 = (grid) =>
  Array.from(grid, (v) => (v === 0 ? "." : String(v))).join("");

export function fromString81(text) {
  const clean = text.trim().replace(/\s+/g, "");
  if (clean.length !== CELLS) throw new Error(`expected 81 characters, got ${clean.length}`);
  const grid = emptyGrid();
  for (let i = 0; i < CELLS; i++) {
    const ch = clean[i];
    grid[i] = ch === "." || ch === "0" ? 0 : Number(ch);
  }
  return grid;
}
