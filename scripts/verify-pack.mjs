#!/usr/bin/env node
/* Re-checks the committed pack from scratch.
 *
 * The pack is generated once and then trusted forever, which is exactly the
 * kind of artifact that rots silently — a change to the technique engine can
 * reclassify a puzzle, and nothing would say so. This runs in CI: every
 * puzzle is re-solved, re-counted for uniqueness and re-graded, and the
 * stored level has to match. */

import { readFile } from "node:fs/promises";
import { fromString81, toString81 } from "../src/grid.js";
import { countSolutions, solve } from "../src/solve.js";
import { grade } from "../src/grade.js";

const pack = JSON.parse(await readFile(new URL("../src/pack.json", import.meta.url), "utf8"));
const problems = [];
let checked = 0;

for (const [key, level] of Object.entries(pack.levels)) {
  for (const [n, entry] of level.puzzles.entries()) {
    const where = `${key}[${n}]`;
    const puzzle = fromString81(entry.p);

    if (countSolutions(puzzle, 2) !== 1) problems.push(`${where}: not a unique solution`);

    const solved = solve(puzzle);
    if (!solved || toString81(solved) !== entry.s) problems.push(`${where}: stored solution is wrong`);

    const g = grade(puzzle);
    if (!g) problems.push(`${where}: no longer solvable by the technique engine`);
    else if (g.level.key !== key) problems.push(`${where}: grades as ${g.level.key}, filed under ${key}`);

    checked++;
  }
}

if (problems.length) {
  process.stderr.write(problems.map((p) => `  ✖ ${p}`).join("\n") + "\n");
  process.stderr.write(`${problems.length} problem(s) in ${checked} puzzles\n`);
  process.exit(1);
}
process.stdout.write(`all ${checked} puzzles verified: unique, solvable and correctly graded\n`);
