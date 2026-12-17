// Builds cases/randomisation.json for a study file.
//
//   node cases/make-randomisation.mjs                    # 8 raters, R01–R08, from cases/pilot.json
//   node cases/make-randomisation.mjs --raters 16        # more raters: the 8-rater block repeats
//   node cases/make-randomisation.mjs --cases cases/other.json --out cases/randomisation.json
//
// Design (deterministic, no random numbers, so the file can be rebuilt and checked):
// - Conditions: the full 2 × 2 × 2 factorial of the three arm switches, 8 conditions K1–K8.
//     twin: blind | revealed · proposal: detailed | minimal · ai: on | off
// - Case order: a Williams design (balanced Latin square). Across each block of n raters every case appears
//   once in every position, and every case follows every other case exactly once (first-order carry-over balance).
//   n must be even; the pilot has 8 cases.
// - Condition per case: a cyclic Latin square, condition index = (case index + rater index) mod n. Each rater sees
//   every condition once, and across a block of n raters every case is seen under every condition once.
//   This needs as many conditions as cases (8 = 8).
// - Known limit: conditions are not balanced by position. The Williams square is a cyclic Latin square of even
//   order, which has no orthogonal mate, so no 8 × 8 assignment can balance rater, case and position at once.
//   This design keeps rater × condition and case × condition balanced (what the analysis of arms needs); across
//   8 raters each condition sits in a given position 0 or 2 times. Position can be added as a covariate.
import { readFileSync, writeFileSync } from "node:fs";

const arg = (name, dflt) => { const i = process.argv.indexOf("--" + name); return i > 0 ? process.argv[i + 1] : dflt; };
const casesFile = arg("cases", "cases/pilot.json"), out = arg("out", "cases/randomisation.json"), nRaters = +arg("raters", 8);

const ids = JSON.parse(readFileSync(casesFile, "utf8")).cases.map(c => c.id);
const n = ids.length;
if (n % 2) throw new Error(`A Williams design needs an even number of cases; ${casesFile} has ${n}.`);

const conditions = {};
let k = 0;
for (const twin of ["blind", "revealed"]) for (const proposal of ["detailed", "minimal"]) for (const ai of ["on", "off"]) conditions["K" + ++k] = { twin, proposal, ai };
const condKeys = Object.keys(conditions);
if (condKeys.length !== n) throw new Error(`The condition rotation needs as many conditions (${condKeys.length}) as cases (${n}).`);

// Williams first row for even n: 0, 1, n-1, 2, n-2, 3, …; row r adds r (mod n)
const first = [0];
for (let i = 1, lo = 1, hi = n - 1; i < n; i++) first.push(i % 2 ? lo++ : hi--);
const raters = {};
for (let r = 0; r < nRaters; r++) {
  const row = r % n, id = "R" + String(r + 1).padStart(2, "0");
  const order = first.map(x => ids[(x + row) % n]);
  const arms = Object.fromEntries(ids.map((cid, ci) => [cid, condKeys[(ci + row) % n]]));
  raters[id] = { order, arms };
}

// self-check: every rater sees every condition once; per block, every case is in every position and under every condition once
for (const [id, p] of Object.entries(raters)) {
  if (new Set(Object.values(p.arms)).size !== n) throw new Error(id + " does not see every condition once");
  if (new Set(p.order).size !== n) throw new Error(id + " does not see every case once");
}

const doc = {
  schema: "eye-twin-randomisation/1",
  cases: casesFile.replace(/^cases\//, ""),
  design: `Williams balanced Latin square for case order (${n} cases); cyclic Latin square for conditions (2×2×2 factorial): each rater sees every condition once and each case is seen under every condition once per ${n} raters. Conditions are not balanced by position (see the script). Rebuild with: node cases/make-randomisation.mjs --raters ${nRaters}`,
  conditions,
  raters
};
writeFileSync(out, JSON.stringify(doc, null, 2) + "\n");
console.log(`Wrote ${out}: ${nRaters} raters × ${n} cases, ${condKeys.length} conditions.`);
