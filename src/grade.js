/* Difficulty, measured rather than guessed.
 *
 * Nearly every sudoku grades by clue count. It is the wrong measure: a
 * 26-clue puzzle that falls to plain scanning is easier than a 32-clue one
 * that needs locked candidates. What makes a puzzle hard is the hardest thing
 * you must know to finish it — so that is what gets measured here, by solving
 * it the way a person would and recording what it took. */

import { candidates, cloneGrid, isComplete, bit } from "./grid.js";
import { findStep } from "./techniques.js";

export const LEVELS = [
  { key: "gentle", name: "Gentle", maxTier: 1, blurb: "Scanning alone. Every step is a cell or a digit with one place left." },
  { key: "steady", name: "Steady", maxTier: 2, blurb: "Adds locked candidates — digits pinned to a line inside a box, or to a box inside a line." },
  { key: "tricky", name: "Tricky", maxTier: 3, blurb: "Adds naked and hidden subsets: pairs and triples that reserve cells between them." },
  { key: "severe", name: "Severe", maxTier: 4, blurb: "Needs a chain across the board — an X-Wing or similar." }
];

export const levelFor = (tier) => LEVELS.find((l) => l.maxTier >= tier) || LEVELS.at(-1);

/**
 * Solve the way a person would, and report what that required.
 *
 * Returns `solved: false` if the techniques run out — the puzzle is then
 * beyond this engine, which for generation means "reject it", not "guess".
 */
export function logicalSolve(grid) {
  const work = cloneGrid(grid);
  const used = new Map();
  const steps = [];
  let maxTier = 0;
  let guard = 0;

  while (!isComplete(work)) {
    if (++guard > 400) break;                     // nothing should need this many

    const cand = candidates(work);
    // A contradiction means the grid was already wrong.
    for (let i = 0; i < 81; i++) if (work[i] === 0 && cand[i] === 0) {
      return { solved: false, contradiction: true, maxTier, used, steps, grid: work };
    }

    const step = findStep(work, cand);
    if (!step) return { solved: false, maxTier, used, steps, grid: work };

    maxTier = Math.max(maxTier, step.tier);
    used.set(step.technique, (used.get(step.technique) || 0) + 1);
    steps.push(step);

    for (const { cell, digit } of step.placements) work[cell] = digit;

    /* Eliminations are not written back — candidates() recomputes from the
     * grid each pass, so an elimination-only step would be rediscovered
     * forever. Applying it to a candidate grid that persists is the fix. */
    if (step.placements.length === 0) {
      const applied = applyEliminationsUntilPlacement(work, cand, step);
      if (!applied) return { solved: false, stalled: true, maxTier, used, steps, grid: work };
      maxTier = Math.max(maxTier, applied.maxTier);
      for (const [k, v] of applied.used) used.set(k, (used.get(k) || 0) + v);
      steps.push(...applied.steps);
    }
  }

  return { solved: isComplete(work), maxTier, used, steps, grid: work };
}

/**
 * Carry a candidate grid forward through elimination-only steps until one of
 * them produces a placement.
 *
 * This is the part that is easy to get wrong. Eliminations live only in the
 * candidate grid; recomputing candidates from the board throws them away, so
 * the same pointing pair is found again and again and the solver spins.
 */
function applyEliminationsUntilPlacement(work, cand, firstStep) {
  const used = new Map();
  const steps = [];
  let maxTier = firstStep.tier;
  let step = firstStep;

  for (let round = 0; round < 60; round++) {
    for (const { cell, digit } of step.eliminations) cand[cell] &= ~bit(digit);

    const next = findStep(work, cand);
    if (!next) return null;

    maxTier = Math.max(maxTier, next.tier);
    used.set(next.technique, (used.get(next.technique) || 0) + 1);
    steps.push(next);

    if (next.placements.length > 0) {
      for (const { cell, digit } of next.placements) work[cell] = digit;
      return { maxTier, used, steps };
    }
    step = next;
  }
  return null;
}

/** The difficulty of a puzzle, or null if the engine cannot finish it. */
export function grade(grid) {
  const r = logicalSolve(grid);
  if (!r.solved) return null;
  return {
    tier: r.maxTier,
    level: levelFor(r.maxTier),
    techniques: [...r.used.entries()].sort((a, b) => b[1] - a[1]),
    stepCount: r.steps.length
  };
}
