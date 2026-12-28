// Runs footnope on the hard set and writes every answer next to its reference.
//   node bench/hard.mjs
// The rules were committed before the references in hard.json were collected.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { DiskCache } from "../skills/footnope/scripts/cache.mjs";
import { checkAll, NOT_FOUND } from "../skills/footnope/scripts/check.mjs";
import { parseReference } from "../skills/footnope/scripts/parse.mjs";
import { Services } from "../skills/footnope/scripts/services.mjs";

const file = new URL("./hard.json", import.meta.url), set = JSON.parse(readFileSync(file, "utf8"));
const services = new Services({ cache: new DiskCache(new URL("./.cache/", import.meta.url), 3650) });
let done = 0;
const results = await checkAll(set.references.map((r) => parseReference(r.text)), services, { onResult: () => { if (++done % 10 === 0) console.error(`${done}/${set.references.length}`); } });
set.references.forEach((r, i) => {
  const a = results[i];
  r.answer = { verdict: a.verdict, why: a.reason ?? (a.problems ?? []).map((p) => p.text).join("; "), notes: a.notes?.length ? a.notes : undefined, record: a.match?.url ?? a.closest?.url, silent: a.silent?.length ? a.silent : undefined };
});
set.ran = { date: new Date().toISOString().slice(0, 10), rules: execFileSync("git", ["log", "-1", "--format=%h", "--", "skills"], { cwd: new URL("..", import.meta.url), encoding: "utf8" }).trim() };
writeFileSync(file, JSON.stringify(set, null, 1) + "\n");

for (const label of ["real", "invented", "damaged"]) {
  const rows = set.references.filter((r) => r.label === label), n = {};
  for (const r of rows) n[r.answer.verdict] = (n[r.answer.verdict] ?? 0) + 1;
  console.log(`${label.padEnd(10)}${rows.length}  ${Object.entries(n).map(([k, v]) => `${v} ${k}`).join(", ")}`);
}
for (const r of set.references) if (r.label === "real" && r.answer.verdict === NOT_FOUND) console.log(`REAL WORK CALLED NOT FOUND: ${r.text}`);
