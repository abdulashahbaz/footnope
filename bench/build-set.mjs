// Builds bench/set.json from bench/raw and bench/invented.txt with a fixed seed.
//   node bench/collect.mjs && node bench/build-set.mjs
// Crossref samples are random, so collecting again gives another set. The set
// that produced the numbers in the README is frozen in bench/set.json.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
const raw = new URL("./raw/", import.meta.url);
let seed = 20261225;
const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const read = (re) => readdirSync(raw).filter((f) => re.test(f)).sort().flatMap((f) => JSON.parse(readFileSync(new URL(f, raw), "utf8")));
const clean = (s) => String(s ?? "").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();

// ---- 1. Real references, word for word, at most two from one paper, no publisher above 40 %.
const real = [];
const perPublisher = {};
for (const p of shuffle(read(/^papers-\d+\.json$/).filter((p) => p.issued["date-parts"][0][0] <= 2021))) {
  const refs = shuffle((p.reference ?? []).filter((r) => { const u = clean(r.unstructured); return u.length >= 40 && u.length <= 600 && /\b(1[5-9]|20)\d\d\b/.test(u); })).slice(0, 2);
  for (const r of refs) {
    if ((perPublisher[p.publisher] ?? 0) >= 128) continue;
    perPublisher[p.publisher] = (perPublisher[p.publisher] ?? 0) + 1;
    real.push({ label: "real", kind: "as printed", text: clean(r.unstructured), from: p.DOI });
  }
}
real.length = Math.min(real.length, 320);

// ---- 2. Citation styles
const ini = (g, sep = ". ") => clean(g).split(/[\s.-]+/).filter(Boolean).map((x) => x[0].toUpperCase()).join(sep);
const join = (a, last) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")}${last}${a.at(-1)}`);
const styles = {
  apa: (w) => `${join(w.a.slice(0, 7).map((x) => `${x.f}, ${ini(x.g)}.`), ", & ")} (${w.y}). ${w.t}. ${w.type === "conference" ? `In ${w.j}${w.p ? ` (pp. ${w.p})` : ""}` : `${w.j}${w.v ? `, ${w.v}${w.n ? `(${w.n})` : ""}` : ""}${w.p ? `, ${w.p}` : ""}`}.${w.doi ? ` https://doi.org/${w.doi}` : ""}`,
  mla: (w) => `${w.a.length > 2 ? `${w.a[0].f}, ${w.a[0].g}, et al.` : join(w.a.map((x, i) => (i ? `${x.g} ${x.f}` : `${x.f}, ${x.g}`)), ", and ")}${w.a.length > 2 ? "" : "."} “${w.t}.” ${w.j}${w.v ? `, vol. ${w.v}` : ""}${w.n ? `, no. ${w.n}` : ""}, ${w.y}${w.p ? `, pp. ${w.p}` : ""}.${w.doi ? ` doi:${w.doi}.` : ""}`,
  chicago: (w) => `${join(w.a.slice(0, 10).map((x, i) => (i ? `${x.g} ${x.f}` : `${x.f}, ${x.g}`)), ", and ")}. ${w.y}. “${w.t}.” ${w.j}${w.v ? ` ${w.v}` : ""}${w.n ? ` (${w.n})` : ""}${w.p ? `: ${w.p}` : ""}.${w.doi ? ` https://doi.org/${w.doi}.` : ""}`,
  ieee: (w) => `${w.a.length > 6 ? `${ini(w.a[0].g)}. ${w.a[0].f} et al.` : join(w.a.map((x) => `${ini(x.g)}. ${x.f}`), w.a.length > 2 ? ", and " : " and ")}, “${w.t},” ${w.type === "conference" ? "in " : ""}${w.j}${w.v ? `, vol. ${w.v}` : ""}${w.n ? `, no. ${w.n}` : ""}${w.p ? `, pp. ${w.p}` : ""}, ${w.y}${w.doi ? `, doi: ${w.doi}` : ""}.`,
  vancouver: (w) => `${w.a.slice(0, 6).map((x) => `${x.f} ${ini(x.g, "")}`).join(", ")}${w.a.length > 6 ? ", et al" : ""}. ${w.t}. ${w.j}. ${w.y}${w.v ? `;${w.v}` : ""}${w.n ? `(${w.n})` : ""}${w.p ? `:${w.p}` : ""}.${w.doi ? ` doi: ${w.doi}` : ""}`,
  harvard: (w) => `${join(w.a.slice(0, 5).map((x) => `${x.f}, ${ini(x.g, ".")}.`), " and ")} (${w.y}) ‘${w.t}’, ${w.j}${w.v ? `, ${w.v}` : ""}${w.n ? `(${w.n})` : ""}${w.p ? `, pp. ${w.p}` : ""}.${w.doi ? ` doi: ${w.doi}` : ""}`,
};
const names = Object.keys(styles);
const book = (w, s) => (s % 2 ? `${w.a.map((x) => `${x.f} ${ini(x.g, "")}`).join(", ")}. ${w.t}. ${w.j}; ${w.y}.` : `${join(w.a.map((x) => `${x.f}, ${ini(x.g)}.`), ", & ")} (${w.y}). ${w.t}. ${w.j}.`);

// Small slips that real people make. They must not change the verdict.
function slip(w) {
  const x = structuredClone(w), done = [];
  const k = Math.floor(rnd() * 5);
  const ws = x.t.split(" "), long = ws.map((t, i) => [t, i]).filter(([t]) => /^[a-z]{7,}$/i.test(t));
  if (k === 0 && long.length) { const [t, i] = pick(long), c = 2 + Math.floor(rnd() * (t.length - 4)); ws[i] = t.slice(0, c) + t[c + 1] + t[c] + t.slice(c + 2); if (ws[i] !== t) { x.t = ws.join(" "); done.push("two letters swapped"); } }
  if (k === 1 && long.length) { const [t, i] = pick(long), c = 2 + Math.floor(rnd() * (t.length - 4)); ws[i] = t.slice(0, c) + t.slice(c + 1); x.t = ws.join(" "); done.push("letter missing"); }
  if (k === 2 && x.a.length > 3) { x.a.splice(2, 1); done.push("one author left out"); }
  if (k === 3 && x.p) { x.p = x.p.replace(/\d(?=\D*$)/, (d) => String((+d + 3) % 10)); done.push("wrong last digit in the pages"); }
  if (k === 4) { const n = x.t.normalize("NFD").replace(/\p{M}/gu, ""); if (n !== x.t) { x.t = n; done.push("accents missing"); } else { x.y = x.y + 1; done.push("year off by one"); } }
  return [x, done[0] ?? null];
}

const works = shuffle(read(/^works-[0-4]\.json$/).map((m) => ({
  a: (m.author ?? []).filter((x) => x.family && x.given).map((x) => ({ f: clean(x.family), g: clean(x.given) })), complete: (m.author ?? []).every((x) => x.family && x.given),
  y: m["published-print"]?.["date-parts"]?.[0]?.[0] ?? m.issued?.["date-parts"]?.[0]?.[0], t: clean(m.title?.[0]).replace(/\.$/, ""), j: clean(m["container-title"]?.[0]), v: m.volume, n: m.issue, p: m.page, doi: m.DOI, type: m.type === "proceedings-article" ? "conference" : "article",
})).filter((w) => w.a.length && w.complete && w.y <= 2021 && w.j && w.t.split(" ").length >= 5 && w.t.length < 250 && /^[\x20-\x7e\u00c0-\u024f\u2010-\u201d]+$/.test(w.t)));
console.log("usable works", works.length);

const styled = works.splice(0, 160).map((w, i) => {
  const [x, what] = i % 2 ? slip(w) : [w, null];
  const y = { ...x, doi: i % 3 === 0 ? x.doi : null };
  return { label: "real", kind: what ? "real with a slip" : "real, restyled", slip: what ?? undefined, style: names[i % 6], text: styles[names[i % 6]](y), truth: w.doi };
});

// ---- 3. Damaged: a real work with one false part
const damaged = [];
const kinds = ["other authors", "wrong year", "DOI of another work", "half of another title"];
for (let i = 0; i < 160 && works.length > 1; i++) {
  const w = works.shift(), o = works[Math.floor(rnd() * works.length)], x = structuredClone(w), kind = kinds[i % 4];
  if (kind === "other authors") { if (o.a.some((b) => w.a.some((c) => c.f === b.f))) continue; x.a = o.a.slice(0, Math.max(2, Math.min(o.a.length, 5))); }
  if (kind === "wrong year") x.y = w.y + (rnd() < 0.5 && w.y < 2012 ? 1 : -1) * (3 + Math.floor(rnd() * 6));
  if (kind === "half of another title") { const p = w.t.split(" "), q = o.t.split(" "); x.t = [...p.slice(0, Math.ceil(p.length / 2)), ...q.slice(Math.floor(q.length / 2))].join(" "); }
  x.doi = kind === "DOI of another work" ? o.doi : kind !== "wrong year" && i % 3 === 0 ? w.doi : null;
  damaged.push({ label: "bad", kind, style: names[i % 6], text: styles[names[i % 6]](x), truth: w.doi });
}

// ---- 4. Invented
const prefixes = ["10.1016/j.", "10.1080/", "10.1177/", "10.1111/", "10.1093/", "10.1007/s"];
const invented = readFileSync(new URL("./invented.txt", import.meta.url), "utf8").split("\n").filter((l) => l.trim() && !l.startsWith("#")).map((l, i) => {
  const [type, a, y, t, j, v, n, p] = l.split("|").map((s) => s.trim());
  const w = { type: type === "conference" ? "conference" : "article", a: a.split(";").map((s) => { const [f, g] = s.split(","); return { f: f.trim(), g: g.trim() }; }), y: +y, t, j, v, n: n === "1" ? "" : n, p, doi: null };
  let extra = "";
  if (type === "article" && i % 5 === 1) { w.doi = pick(works).doi; extra = " + DOI of a real work"; }
  if (type === "article" && i % 5 === 3) { w.doi = pick(prefixes) + Array.from({ length: 9 }, () => Math.floor(rnd() * 10)).join(""); extra = " + made-up DOI"; }
  const kind = { article: "invented article", newjournal: "invented article in an invented journal", conference: "invented conference paper", book: "invented book", preprint: "invented preprint" }[type] + extra;
  return { label: "bad", kind, style: names[i % 6], text: type === "book" ? book(w, i) : styles[names[i % 6]](w) };
});

// ---- 5. Split: about a third for tuning, the rest only for the final run. Papers never sit on both sides.
const out = [];
const side = {};
for (const group of [real, styled, damaged, invented]) {
  const byKind = {};
  for (const r of shuffle([...group])) (byKind[r.kind] ??= []).push(r);
  for (const rs of Object.values(byKind)) rs.forEach((r, i) => { r.part = r.from ? (side[r.from] ??= rnd() < 0.34 ? "tune" : "final") : i % 3 === 0 ? "tune" : "final"; out.push(r); });
}
// Added later: the style of BibTeX "plain", with full first names, common in computer science.
works.splice(0, 30).forEach((w, i) => out.push({ label: "real", kind: "real, full first names", style: "plain", truth: w.doi, part: i % 3 === 0 ? "tune" : "final",
  text: `${join(w.a.map((x) => `${x.g} ${x.f}`), w.a.length > 2 ? ", and " : " and ")}. ${w.t}. ${w.type === "conference" ? "In " : ""}${w.j}${w.v ? `, ${w.v}${w.n ? `(${w.n})` : ""}` : ""}${w.p ? `${w.v ? ":" : ", pages "}${w.p}` : ""}, ${w.y}.` }));
out.forEach((r, i) => { r.id = i + 1; });
writeFileSync(new URL("./set.json", import.meta.url), "[\n" + out.map((r) => JSON.stringify(r)).join(",\n") + "\n]\n");
const count = {};
for (const r of out) { const k = `${r.part} ${r.label}`; count[k] = (count[k] ?? 0) + 1; }
console.log(count, Object.entries(perPublisher).sort((a, b) => b[1] - a[1]).slice(0, 4));
