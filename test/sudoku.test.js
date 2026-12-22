import { test } from "node:test";
import assert from "node:assert/strict";

import {
  UNITS, PEERS, candidates, fromString81, toString81, emptyGrid,
  isConsistent, isComplete, bit, popcount, digits, soleDigit, CELLS
} from "../src/grid.js";
import { solve, countSolutions, hasUniqueSolution } from "../src/solve.js";
import { findStep, cellName } from "../src/techniques.js";
import { grade, logicalSolve } from "../src/grade.js";
import { solvedGrid, carve, generate } from "../src/generate.js";
import { mulberry32, puzzleNumber } from "../src/rng.js";

// A well-known puzzle with exactly one solution.
const CLASSIC =
  "53..7....6..195....98....6.8...6...34..8.3..17...2...6.6....28....419..5....8..79";

test("there are 27 units and every cell has 20 peers", () => {
  assert.equal(UNITS.length, 27);
  for (const u of UNITS) assert.equal(u.length, 9);
  for (let i = 0; i < CELLS; i++) assert.equal(PEERS[i].length, 20, `cell ${i}`);
});

test("bit helpers round-trip", () => {
  for (let d = 1; d <= 9; d++) assert.equal(soleDigit(bit(d)), d);
  assert.equal(popcount(0b101010101), 5);
  assert.deepEqual(digits(bit(2) | bit(7)), [2, 7]);
});

test("candidates exclude every peer's digit", () => {
  const g = fromString81(CLASSIC);
  const cand = candidates(g);
  for (let i = 0; i < CELLS; i++) {
    if (g[i] !== 0) { assert.equal(cand[i], 0, "filled cells carry no candidates"); continue; }
    for (const p of PEERS[i]) {
      if (g[p] !== 0) assert.ok(!(cand[i] & bit(g[p])), `${cellName(i)} should not allow ${g[p]}`);
    }
  }
});

test("the solver solves a known puzzle correctly", () => {
  const solved = solve(fromString81(CLASSIC));
  assert.ok(solved, "should find a solution");
  assert.ok(isComplete(solved));
  assert.ok(isConsistent(solved));
  // Every clue must survive untouched.
  const start = fromString81(CLASSIC);
  for (let i = 0; i < CELLS; i++) if (start[i] !== 0) assert.equal(solved[i], start[i]);
});

test("an empty grid has many solutions, a solved grid exactly one", () => {
  assert.equal(countSolutions(emptyGrid(), 2), 2);
  const full = solve(emptyGrid(), mulberry32(4));
  assert.equal(countSolutions(full, 2), 1);
});

test("an unavoidable rectangle makes the solution ambiguous", () => {
  /* Four cells at the corners of a rectangle, holding two digits across two
   * rows, two columns and two boxes, can always be swapped. Blanking them is
   * the textbook way to make a grid non-unique — and the exact failure the
   * generator exists to prevent. */
  const full = solve(emptyGrid(), mulberry32(11));
  let made = null;

  outer:
  for (let r1 = 0; r1 < 9 && !made; r1++) {
    for (let r2 = r1 + 1; r2 < 9; r2++) {
      if (((r1 / 3) | 0) !== ((r2 / 3) | 0)) continue;     // same band
      for (let c1 = 0; c1 < 9; c1++) {
        for (let c2 = c1 + 1; c2 < 9; c2++) {
          // The four cells must span exactly two boxes, so the columns have
          // to sit in different stacks. Same band and same stack would put
          // all four in one box, where a-b-b-a repeats a digit and cannot
          // occur in a valid grid.
          if (((c1 / 3) | 0) === ((c2 / 3) | 0)) continue;
          const a = full[r1 * 9 + c1], b = full[r1 * 9 + c2];
          if (full[r2 * 9 + c1] !== b || full[r2 * 9 + c2] !== a) continue;
          const g = Int8Array.from(full);
          for (const i of [r1 * 9 + c1, r1 * 9 + c2, r2 * 9 + c1, r2 * 9 + c2]) g[i] = 0;
          made = g;
          break outer;
        }
      }
    }
  }

  assert.ok(made, "the grid should contain such a rectangle");
  assert.equal(countSolutions(made, 3), 2, "exactly two ways to fill it");
  assert.equal(hasUniqueSolution(made), false);
});

test("carving never leaves an ambiguous puzzle", () => {
  const rng = mulberry32(2024);
  for (let n = 0; n < 6; n++) {
    const sol = solvedGrid(rng);
    const puzzle = carve(sol, rng, { floor: 24 });
    assert.equal(countSolutions(puzzle, 2), 1, `carving ${n} must stay unique`);
    // and the clues must agree with the grid it came from
    for (let i = 0; i < CELLS; i++) if (puzzle[i] !== 0) assert.equal(puzzle[i], sol[i]);
  }
});

test("carved grids are rotationally symmetric by default", () => {
  const rng = mulberry32(5);
  const puzzle = carve(solvedGrid(rng), rng);
  for (let i = 0; i < CELLS; i++) {
    assert.equal(
      puzzle[i] === 0, puzzle[CELLS - 1 - i] === 0,
      `cell ${i} and its 180° partner should match`
    );
  }
});

/**
 * The property that matters most.
 *
 * A technique that eliminates a digit belonging in the solution is not a
 * slightly-wrong heuristic, it is a bug that makes a puzzle unsolvable —
 * and one that only shows up on the rare grid that triggers it. Rather than
 * hand-craft a case per technique, this drives the engine over real puzzles
 * and checks every single step against the known answer.
 */
test("no technique ever contradicts the solution", () => {
  const rng = mulberry32(99);
  let placements = 0, eliminations = 0, puzzles = 0;

  for (let n = 0; n < 12; n++) {
    const solution = solvedGrid(rng);
    const puzzle = carve(solution, rng, { floor: 24 });
    const run = logicalSolve(puzzle);
    puzzles++;

    for (const step of run.steps) {
      for (const { cell, digit } of step.placements) {
        assert.equal(
          digit, solution[cell],
          `${step.technique} placed ${digit} in ${cellName(cell)}, answer is ${solution[cell]}`
        );
        placements++;
      }
      for (const { cell, digit } of step.eliminations) {
        assert.notEqual(
          digit, solution[cell],
          `${step.technique} eliminated ${digit} from ${cellName(cell)}, which is its answer`
        );
        eliminations++;
      }
    }
  }

  assert.ok(puzzles === 12);
  assert.ok(placements > 100, `expected plenty of placements, got ${placements}`);
  assert.ok(eliminations > 0, `expected some eliminations, got ${eliminations}`);
});

test("every step carries a readable reason", () => {
  const rng = mulberry32(31);
  const puzzle = carve(solvedGrid(rng), rng, { floor: 26 });
  const run = logicalSolve(puzzle);
  assert.ok(run.steps.length > 0);
  for (const s of run.steps) {
    assert.ok(typeof s.technique === "string" && s.technique.length > 0);
    assert.ok(typeof s.reason === "string" && s.reason.length > 25, `thin reason: ${s.reason}`);
    assert.ok(s.tier >= 1 && s.tier <= 4);
    assert.ok(Array.isArray(s.focus) && s.focus.length > 0);
  }
});

test("a logically solved puzzle really is solved", () => {
  const rng = mulberry32(7);
  const sol = solvedGrid(rng);
  const puzzle = carve(sol, rng, { floor: 28 });
  const run = logicalSolve(puzzle);
  if (run.solved) {
    assert.equal(toString81(run.grid), toString81(sol));
    assert.ok(isConsistent(run.grid));
  }
});

test("grading reports a level and the techniques it needed", () => {
  const g = grade(fromString81(CLASSIC));
  assert.ok(g, "the classic puzzle should be within the engine");
  assert.ok(g.tier >= 1 && g.tier <= 4);
  assert.ok(g.level.key);
  assert.ok(g.techniques.length > 0);
  assert.ok(g.stepCount > 20);
});

test("generate returns a puzzle whose stated level is the measured one", () => {
  const r = generate("gentle", mulberry32(123));
  assert.ok(r, "should produce something");
  assert.equal(countSolutions(r.puzzle, 2), 1);
  assert.equal(r.grade.level.key, "gentle");
  assert.equal(r.grade.tier, 1);
});

test("the daily number advances by one a day and never goes below one", () => {
  const a = puzzleNumber(new Date("2026-12-22T00:00:00Z"));
  const b = puzzleNumber(new Date("2026-12-23T23:59:59Z"));
  assert.equal(a, 1);
  assert.equal(b, 2);
  assert.equal(puzzleNumber(new Date("2020-01-01T00:00:00Z")), 1);
});

test("fromString81 and toString81 round-trip", () => {
  assert.equal(toString81(fromString81(CLASSIC)), CLASSIC);
  assert.throws(() => fromString81("123"), /81 characters/);
});
