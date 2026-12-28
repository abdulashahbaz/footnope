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
  const a = results[i], old = r.answer;
  r.answer = { verdict: a.verdict, why: a.reason ?? (a.problems ?? []).map((p) => p.text).join("; "), notes: a.notes?.length ? a.notes : undefined, record: a.match?.url ?? a.closest?.url, silent: a.silent?.length ? a.silent : undefined };
  if (old && old.verdict !== a.verdict) r.first ??= old;   // the first answer stays visible
});
const count = (label) => { const n = {}; for (const r of set.references) if (r.label === label) n[r.answer.verdict] = (n[r.answer.verdict] ?? 0) + 1; return n; };
(set.runs ??= []).push({ date: new Date().toISOString().slice(0, 10), rules: execFileSync("git", ["log", "-1", "--format=%h", "--", "skills"], { cwd: new URL("..", import.meta.url), encoding: "utf8" }).trim(), real: count("real"), invented: count("invented"), damaged: count("damaged") });
writeFileSync(file, JSON.stringify(set, null, 1) + "\n");

for (const label of ["real", "invented", "damaged"]) {
  console.log(`${label.padEnd(10)}${set.references.filter((r) => r.label === label).length}  ${Object.entries(count(label)).map(([k, v]) => `${v} ${k}`).join(", ")}`);
}
for (const r of set.references) if (r.label === "real" && r.answer.verdict === NOT_FOUND) console.log(`REAL WORK CALLED NOT FOUND: ${r.text}`);
