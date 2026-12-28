// Is a pasted list cut into the right entries? Real strings, joined in the ways people paste them. Asks nobody.
//   node bench/split.mjs                 the final part
//   node bench/split.mjs --part tune     the part that was used while writing the rules
import { readFileSync } from "node:fs";
import { readReferences } from "../skills/footnope/scripts/parse.mjs";

const at = process.argv.indexOf("--part"), part = at < 0 ? "final" : process.argv[at + 1];
const set = JSON.parse(readFileSync(new URL("./set.json", import.meta.url), "utf8")).filter((r) => r.part === part);
const NUMBER = /^\s*[\[(]?\d{1,3}[\]).]+\s/;
const same = (x) => x.toLowerCase().replace(NUMBER, "").replace(/[^\p{L}\p{N}]/gu, "");
const wrap = (text, indent = "") => {
  const lines = [""];
  for (const w of text.split(" ")) { if ((lines.at(-1) + " " + w).length > 80) lines.push(indent + w); else lines[lines.length - 1] += (lines.at(-1) ? " " : "") + w; }
  return lines.join("\n");
};
const lists = [set.filter((r) => r.kind === "as printed").map((r) => r.text.replace(NUMBER, ""))];
for (const style of new Set(set.map((r) => r.style).filter(Boolean))) lists.push(set.filter((r) => r.style === style).map((r) => r.text));
const forms = {
  "one entry on each line": (a) => a.join("\n"),
  "blank lines between": (a) => a.map((t) => wrap(t)).join("\n\n"),
  "numbered [1]": (a) => a.map((t, i) => wrap(`[${i + 1}] ${t}`)).join("\n"),
  "numbered 1.": (a) => a.map((t, i) => wrap(`${i + 1}. ${t}`)).join("\n"),
  "hanging indent": (a) => a.map((t) => wrap(t, "    ")).join("\n"),
  "one paragraph with [1]": (a) => a.map((t, i) => `[${i + 1}] ${t}`).join(" "),
  "broken lines and nothing else": (a) => a.map((t) => wrap(t)).join("\n"),
};
for (const [name, join] of Object.entries(forms)) {
  let ok = 0, all = 0;
  for (const list of lists) { const got = new Set(readReferences("References\n" + join(list)).map((r) => same(r.raw))); ok += list.filter((t) => got.has(same(t))).length; all += list.length; }
  console.log(`${name.padEnd(32)}${ok} of ${all} entries cut correctly (${((100 * ok) / all).toFixed(1)}%)`);
}
