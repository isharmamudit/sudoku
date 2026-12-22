/* Brute-force solving, used for two things the player never sees: proving a
 * puzzle has exactly one solution, and producing the answer key. */

import { CELLS, PEERS, bit, popcount, soleDigit, candidates, cloneGrid, ALL } from "./grid.js";

/**
 * Count solutions, stopping at `limit`.
 *
 * Uniqueness is the whole reason this exists: a puzzle with two solutions is
 * broken, and the only way to know is to look for a second one. Counting stops
 * at two, since nothing downstream cares whether there are two or two hundred.
 *
 * Search order is minimum-remaining-values — always branch on the most
 * constrained cell. On a near-complete grid that is the difference between
 * a handful of nodes and a very large tree.
 */
export function countSolutions(grid, limit = 2, rng = null) {
  const work = cloneGrid(grid);
  let found = 0;

  const search = () => {
    // Propagate every forced cell before branching; most of the grid falls
    // out this way and never reaches the search at all.
    const cand = candidates(work);
    let best = -1, bestMask = 0, bestCount = 10;

    for (let i = 0; i < CELLS; i++) {
      if (work[i] !== 0) continue;
      const m = cand[i];
      if (m === 0) return false;                 // a cell with nothing to put in it
      const n = popcount(m);
      if (n < bestCount) { bestCount = n; best = i; bestMask = m; if (n === 1) break; }
    }

    if (best === -1) {                            // no empty cells left
      found++;
      return found >= limit;
    }

    let order = [];
    for (let d = 1; d <= 9; d++) if (bestMask & bit(d)) order.push(d);
    if (rng) {
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
    }

    for (const d of order) {
      work[best] = d;
      if (search()) return true;                  // hit the limit, unwind
      work[best] = 0;
    }
    return false;
  };

  search();
  return found;
}

/** One solution, or null. With an rng, a random one — which is how a puzzle starts. */
export function solve(grid, rng = null) {
  const work = cloneGrid(grid);

  const search = () => {
    const cand = candidates(work);
    let best = -1, bestMask = 0, bestCount = 10;

    for (let i = 0; i < CELLS; i++) {
      if (work[i] !== 0) continue;
      const m = cand[i];
      if (m === 0) return false;
      const n = popcount(m);
      if (n < bestCount) { bestCount = n; best = i; bestMask = m; if (n === 1) break; }
    }
    if (best === -1) return true;

    let order = [];
    for (let d = 1; d <= 9; d++) if (bestMask & bit(d)) order.push(d);
    if (rng) {
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
    }

    for (const d of order) {
      work[best] = d;
      if (search()) return true;
      work[best] = 0;
    }
    return false;
  };

  return search() ? work : null;
}

export const hasUniqueSolution = (grid) => countSolutions(grid, 2) === 1;
