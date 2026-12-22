<h1 align="center">Sudoku</h1>

<p align="center">
  <b>Graded by the techniques a puzzle needs — not by how many clues it has.</b><br />
  Every hint names the rule and explains the deduction, instead of just filling in a digit.
</p>

<p align="center">
  <a href="https://isharmamudit.github.io/sudoku/"><b>Play it →</b></a>
</p>

<p align="center">
  <img alt="Dependencies" src="https://img.shields.io/badge/dependencies-0-30D158?style=flat-square" />
  <img alt="Tests" src="https://img.shields.io/badge/tests-15-5E5CE6?style=flat-square" />
  <img alt="Puzzles" src="https://img.shields.io/badge/puzzles-130%20verified-0A84FF?style=flat-square" />
  <img alt="License" src="https://img.shields.io/badge/license-MIT-48484A?style=flat-square" />
  <img alt="Day 7 of 365" src="https://img.shields.io/badge/365%20challenge-day%207-BF5AF2?style=flat-square" />
</p>

<p align="center">
  <img src="docs/board.png" alt="The sudoku board with a hint open" width="100%" />
</p>

---

## Two things most sudokus get wrong

### Difficulty is not clue count

Almost every implementation labels a puzzle by how many clues it starts with.
It is the obvious measure and it does not work: a 26-clue puzzle that falls to
plain scanning is easier than a 32-clue one that needs locked candidates.

Difficulty here is **the hardest technique you have to know to finish**, worked
out by actually solving each puzzle the way a person would and recording what
it took.

That isn't a theoretical objection. Here are the clue counts of the 130 puzzles
this repository ships, by measured difficulty:

| Level | Needs | Puzzles | Avg clues |
| --- | --- | ---: | ---: |
| **Gentle** | Scanning only — naked and hidden singles | 40 | 27.5 |
| **Steady** | Adds locked candidates | 40 | 27.5 |
| **Tricky** | Adds naked and hidden subsets | 30 | 27.7 |
| **Severe** | Needs an X-Wing | 20 | 27.4 |

Four difficulty levels. **The same clue count.** If this game labelled puzzles
the usual way, all four would read identically.

### A hint should teach you something

The standard hint reveals a digit, which is indistinguishable from giving up.
Every hint here names the technique, explains in plain words why it applies,
highlights the cells it reasons about — and then stops. Applying it is a
separate, second press.

<p align="center">
  <img src="docs/hint.png" alt="A hint explaining a naked single in R4C5" width="100%" />
</p>

> **Naked single** — R4C5 has only one digit left: its row, column and box
> already account for the other eight, so it must be 3.
> *10 of its 20 peers are filled.*

If the board already has a mistake on it, the engine says so instead of
reasoning confidently from a contradiction — running techniques on a wrong
grid produces nonsense with total confidence.

## The engine

Nine techniques, tried easiest-first, so the first one that fires is the one a
person would actually spot:

| Tier | Techniques |
| --- | --- |
| 1 | Naked single · Hidden single |
| 2 | Pointing pair · Claiming |
| 3 | Naked pair/triple · Hidden pair/triple |
| 4 | X-Wing |

Each returns the cells it reasoned about and the sentence explaining it, which
is what makes both the grading and the hints possible from one piece of code.

**The subtle bug worth knowing about.** Eliminations live only in the candidate
grid, not on the board. Recompute candidates from the board after an
elimination-only step and you throw the elimination away — so the same pointing
pair is rediscovered forever and the solver spins. The candidate grid has to be
carried forward until a step actually places a digit.

## Generating the puzzles

Two properties are non-negotiable, and both cost real work.

**Exactly one solution.** A puzzle with two is broken: a player can fill it in
correctly and be told they are wrong. Clues are removed in random order and
every removal is provisional — the grid is searched for a *second* solution and
the clue goes back if one appears. Removals are made in rotationally symmetric
pairs, which is what makes a grid look deliberate rather than scattered.

**A difficulty that means something**, which is where it gets expensive.
Carving is random, so the grade it lands on is random too. Measured over 300
carvings:

```
  tier 1  (Gentle)   66.3%
  tier 2  (Steady)    7.7%
  tier 3  (Tricky)    2.0%
  tier 4  (Severe)    0.3%     ← one in three hundred
  beyond the engine  23.7%     ← discarded
```

A Severe puzzle takes several seconds of searching to find. Making a player
wait for that is a worse answer than doing the search once, so the pack is
**built ahead of time** by `scripts/build-pack.mjs` and shipped as JSON —
12,878 carvings to produce 130 puzzles.

That 23.7% is honest about a limit: those puzzles need techniques this engine
doesn't implement (swordfish, XY-wing, colouring). They're thrown away rather
than shipped, because a puzzle nobody can be hinted through is not one worth
playing.

## Tests

```bash
npm test
```

Fifteen tests. The one that matters most is a property test rather than a
collection of hand-made cases:

> **No technique ever contradicts the solution.** The engine is driven over
> real generated puzzles and *every* step is checked against the known answer —
> every placement must match it, and no elimination may ever remove the digit
> that belongs there.

A technique that eliminates a correct digit isn't a slightly-wrong heuristic,
it's a bug that makes a puzzle unsolvable, and it only shows up on the rare
grid that triggers it. Checking every step of a dozen real solves catches that
in a way that hand-written cases never would.

There's also a test that builds a **deadly pattern** — four cells at the
corners of a rectangle holding two digits across two rows, two columns and two
boxes, which can always be swapped — and asserts the solver finds exactly two
solutions. That's the precise failure the generator exists to prevent.

CI runs the suite on Node 18, 20 and 22, then re-verifies all 130 shipped
puzzles from scratch: re-solved, re-counted for uniqueness, re-graded, with the
stored level required to match. A generated pack is exactly the kind of
artifact that rots silently when the code around it changes.

## Playing

Click or use the keyboard throughout.

```
  1–9      place a digit
  ↑ ↓ ← →  move
  N        notes (pencil marks)
  H        hint
  U        undo
  ⌫        erase
```

The number pad shows how many of each digit are left. Entering a digit clears
that pencil mark from every cell it can see. Applying an elimination hint
writes the result into the pencil marks, since an elimination has nowhere else
to live on the board.

Everyone gets the same daily puzzle, chosen by a seeded draw from the date.

## Running it

No build step, no dependencies. It needs a server rather than `file://`,
because ES modules won't load from the filesystem:

```bash
python3 -m http.server 8000
```

To rebuild the puzzle pack from scratch (a few minutes):

```bash
npm run pack
```

## Layout

```
sudoku/
├── index.html
├── style.css
├── src/
│   ├── grid.js         # cells, units, peers, candidate bitmasks
│   ├── solve.js        # backtracking solver and uniqueness counting
│   ├── techniques.js   # the nine techniques, each with its explanation
│   ├── grade.js        # difficulty by hardest technique required
│   ├── generate.js     # carving with a uniqueness guarantee
│   ├── pack.json       # 130 pre-generated, verified puzzles
│   └── app.js          # board, input, hints
├── scripts/
│   ├── build-pack.mjs
│   └── verify-pack.mjs
└── test/
```

`techniques.js` is the one to read — it's the grading engine and the hint
engine at the same time.

## About

Day **7** of a 365-day build streak.
[Quintle](https://github.com/isharmamudit/quintle) ·
[unhappy-path](https://github.com/isharmamudit/unhappy-path) ·
[deadweight](https://github.com/isharmamudit/deadweight) ·
[packfit](https://github.com/isharmamudit/packfit) ·
[glimmer](https://github.com/isharmamudit/glimmer) ·
[profile](https://github.com/isharmamudit/isharmamudit)

## License

[MIT](LICENSE)
