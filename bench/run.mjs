// Runs footnope on the labelled set and prints the numbers of the README.
//   node bench/run.mjs                 the final part (534 references, more than an hour the first time)
//   node bench/run.mjs --part tune     the part that was used while writing the rules
//   node bench/run.mjs --sample 40     a quick look at 40 random ones of the final part
import { readFileSync, writeFileSync } from "node:fs";
import { parseReference } from "../skills/footnope/scripts/parse.mjs";
import { Services } from "../skills/footnope/scripts/services.mjs";
import { checkAll, DETAILS, FOUND, NOT_FOUND, UNCHECKED } from "../skills/footnope/scripts/check.mjs";
import { DiskCache } from "../skills/footnope/scripts/cache.mjs";

const opt = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; };
const part = opt("part", "final");
let set = JSON.parse(readFileSync(new URL("./set.json", import.meta.url), "utf8")).filter((r) => r.part === part);
const sample = +opt("sample", 0);
if (sample) set = set.map((r) => [Math.random(), r]).sort((a, b) => a[0] - b[0]).slice(0, sample).map((x) => x[1]);

const services = new Services({ cache: new DiskCache(new URL("./.cache/", import.meta.url), 3650) });
const start = Date.now();
let done = 0;
const refs = set.map((r) => parseReference(r.text));
const results = await checkAll(refs, services, { onResult: () => { if (++done % 25 === 0) console.error(`${done}/${set.length}  ${Math.round((Date.now() - start) / 1000)} s`); } });
const seconds = (Date.now() - start) / 1000;

const order = [FOUND, DETAILS, NOT_FOUND, UNCHECKED];
const table = (rows) => { const n = rows.length; return order.map((v) => { const k = rows.filter((r) => r.verdict === v).length; return `${String(k).padStart(4)} ${(n ? (100 * k) / n : 0).toFixed(1).padStart(5)}%`; }).join("  "); };
const all = set.map((r, i) => ({ ...r, verdict: results[i].verdict, why: results[i].reason ?? (results[i].problems ?? []).map((p) => p.text).join("; "), match: results[i].match?.url, silent: results[i].silent }));
console.log(`\n${"".padEnd(48)}${order.map((v) => v.padStart(11)).join("  ")}`);
for (const label of ["real", "bad"]) {
  const rows = all.filter((r) => r.label === label);
  console.log(`${(label === "real" ? "REAL REFERENCES" : "INVENTED OR DAMAGED").padEnd(40)}${String(rows.length).padStart(5)}   ${table(rows)}`);
  for (const k of [...new Set(rows.map((r) => r.kind))]) { const rs = rows.filter((r) => r.kind === k); console.log(`  ${k.padEnd(38)}${String(rs.length).padStart(5)}   ${table(rs)}`); }
}
const calls = Object.values(services.queues).filter((q) => q.calls).map((q) => `${q.name} ${q.calls} (${Math.round(q.ms / q.calls)} ms each)`).join(", ");
console.log(`\n${seconds.toFixed(0)} s, ${(seconds / set.length).toFixed(1)} s for each reference. Requests: ${calls || "none, all answers came from the cache"}`);
if (Object.keys(services.failed).length) console.log("Trouble:", services.failed, "silent in", all.filter((r) => r.silent.length).length, "references");
if (!sample) writeFileSync(new URL(`./results-${part}.json`, import.meta.url), JSON.stringify({ date: new Date().toISOString().slice(0, 10), seconds: Math.round(seconds), results: all.map(({ id, label, kind, verdict, why, match, text }) => ({ id, label, kind, verdict, why, match, text })) }, null, 1));
