/* Making puzzles.
 *
 * Two properties are non-negotiable and both cost real work:
 *
 *   Exactly one solution. A puzzle with two is broken — a player can fill it
 *   correctly and be told they are wrong. Every clue removal is checked by
 *   looking for a second solution, and put back if one appears.
 *
 *   A difficulty that means something. Carving to a clue count and labelling
 *   by that number is the common shortcut and it does not survive contact
 *   with players. Candidates are graded by the technique engine and rejected
 *   if they land on the wrong level.
 */

import { emptyGrid, cloneGrid, CELLS, toString81 } from "./grid.js";
import { solve, countSolutions } from "./solve.js";
import { grade, LEVELS } from "./grade.js";
import { shuffle, mulberry32 } from "./rng.js";

/** A random complete grid: solve an empty board with a shuffled digit order. */
export const solvedGrid = (rng) => solve(emptyGrid(), rng);

/**
 * Remove clues while the solution stays unique.
 *
 * Cells are tried in random order and each removal is provisional. `symmetry`
 * removes the 180°-rotational partner at the same time, which is what makes a
 * grid look deliberate rather than scattered — at the cost of a few more
 * clues, since both must survive the uniqueness check together.
 */
export function carve(solution, rng, { symmetry = true, floor = 22 } = {}) {
  const puzzle = cloneGrid(solution);
  const order = shuffle([...Array(CELLS).keys()], rng);
  let clues = CELLS;

  for (const i of order) {
    if (clues <= floor) break;
    if (puzzle[i] === 0) continue;

    const partner = symmetry ? CELLS - 1 - i : i;
    const removing = partner === i ? [i] : [i, partner];
    if (removing.some((c) => puzzle[c] === 0)) continue;

    const saved = removing.map((c) => puzzle[c]);
    removing.forEach((c) => { puzzle[c] = 0; });

    if (countSolutions(puzzle, 2) === 1) {
      clues -= removing.length;
    } else {
      removing.forEach((c, k) => { puzzle[c] = saved[k]; });
    }
  }

  return puzzle;
}

/**
 * A puzzle at the requested level.
 *
 * Carving is random, so the grade it lands on is too. Rather than force a
 * level by fiddling with clue counts — which is how puzzles end up mislabelled
 * — this simply generates until one grades correctly, and says so if it
 * cannot. Gentle puzzles are the slow case: most carvings overshoot into
 * needing locked candidates.
 */
export function generate(levelKey, rng, { attempts = 60 } = {}) {
  const target = LEVELS.find((l) => l.key === levelKey);
  if (!target) throw new Error(`unknown level: ${levelKey}`);

  let best = null;

  for (let n = 0; n < attempts; n++) {
    const solution = solvedGrid(rng);
    if (!solution) continue;

    // Harder levels want fewer clues; the floor only bounds the search.
    const floor = target.maxTier <= 1 ? 32 : target.maxTier === 2 ? 28 : 24;
    const puzzle = carve(solution, rng, { floor });
    const g = grade(puzzle);
    if (!g) continue;                                  // beyond the engine

    const clues = puzzle.reduce((a, v) => a + (v !== 0 ? 1 : 0), 0);
    const candidate = { puzzle, solution, grade: g, clues, attempts: n + 1 };

    if (g.level.key === levelKey) return candidate;
    // Keep the nearest miss, so a request always returns something playable.
    if (!best || Math.abs(g.tier - target.maxTier) < Math.abs(best.grade.tier - target.maxTier)) {
      best = candidate;
    }
  }

  return best;
}

/** The same puzzle for everyone, every day. */
export function dailyPuzzle(number, levelKey = "steady") {
  // Mixing the level into the seed keeps the four daily puzzles independent.
  const seed = 0x5d0c0de ^ (number * 2654435761) ^ (levelKey.charCodeAt(0) * 7919);
  return generate(levelKey, mulberry32(seed >>> 0));
}

export { toString81 };
