// Every guard that stands before "not found" gets a case of its own, and so do the report and the cache.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { DiskCache } from "../skills/footnope/scripts/cache.mjs";
import { checkReference, compare, NOT_FOUND, UNCHECKED } from "../skills/footnope/scripts/check.mjs";
import { parseReference } from "../skills/footnope/scripts/parse.mjs";
import { entryParts, reportHtml } from "../skills/footnope/scripts/report.mjs";
import { Services } from "../skills/footnope/scripts/services.mjs";
import { world } from "./world.mjs";

const journal = (issn, title, n, change = {}) => [issn, { title, ISSN: [issn], breakdowns: { "dois-by-issued-year": Array.from({ length: 80 }, (_, i) => [1946 + i, change[1946 + i] ?? n]) } }];
const moreJournals = Object.fromEntries([
  journal("1111-1111", "Journal of Steady Output", 100),
  journal("3333-3333", "Journal of the Missing Year", 100, { 2011: 0 }),
  journal("4444-4444", "Journal of the Thin Year", 200, { 2012: 90 }),
  journal("5555-5555", "Journal of Few Pages", 15),
]);
const work = (DOI, title, who, year, venue, volume, page, ISSN, more) => ({ DOI, title: [title], author: who.map((family) => ({ family, given: "A." })), issued: { "date-parts": [[year]] }, "container-title": [venue], volume, page, ISSN: [ISSN], type: "journal-article", ...more });
const services = (options) => { const s = new Services({ fetch: world({ moreJournals, ...options }).fetch, pause: 1 }); for (const q of Object.values(s.queues)) q.gap = 0; return s; };
const check = (text, options) => checkReference(parseReference(text), services(options));
const ENTRY = "Whitfield, R. T., & Osei, M. K. (2012). Night shifts and the climate of shared breakfasts. Journal of Steady Output, 26(4), 912-929.";
const verdict = async (text, options) => (await check(text, options)).verdict;

test("the entry that the cases below change in one point is not found", async () => assert.equal(await verdict(ENTRY), NOT_FOUND));
const guarded = {
  "a year is missing in the journal": ENTRY.replace("Steady Output", "the Missing Year"),
  "a year has less than half of the usual articles": ENTRY.replace("Steady Output", "the Thin Year"),
  "the journal has less than 20 articles a year": ENTRY.replace("Steady Output", "Few Pages"),
  "a work in press": ENTRY.replace("26(4), 912-929", "in press"),
  "an abstract": ENTRY.replace("breakfasts.", "breakfasts [abstract]."),
  "a title in another language": ENTRY.replace("Night shifts and the climate of shared breakfasts", "Die Nachtschicht und das Klima der gemeinsamen Mahlzeiten"),
};
for (const [name, text] of Object.entries(guarded)) test(`no proof: ${name}`, async () => {
  const r = await check(text);
  assert.equal(r.verdict, UNCHECKED, r.reason);
});
test("the last search for the title alone finds what the other searches missed", async () => {
  const more = [work("10.1/other", "Night shifts and the climate of shared breakfasts", ["Whitfield", "Osei"], 2012, "Annals of Another Place", "3", "5-9", "9999-9999", { by: "query.title" })];
  const r = await check(ENTRY, { more });
  assert.notEqual(r.verdict, NOT_FOUND);
  assert.equal(r.match.url, "https://doi.org/10.1/other");
});
test("a service that is silent in the last search leaves no proof", async () => {
  const s = services(), title = s.crossrefTitle.bind(s);
  s.crossrefTitle = async (...a) => { await title(...a); return { ok: false, items: [] }; };
  assert.equal((await checkReference(parseReference(ENTRY), s)).verdict, UNCHECKED);
});
test("a known title further back in the entry means that it was taken apart wrongly", async () => {
  const more = [work("10.1/back", "Shared breakfasts in working families after midnight", ["Adler"], 2003, "Annals of Another Place", "3", "5-9", "9999-9999")];
  const r = await check("Whitfield, R. T., & Osei, M. K. (2012). A long and careful report of early mornings: Shared breakfasts in working families after midnight. Journal of Steady Output, 26(4), 912-929.", { more });
  assert.equal(r.verdict, UNCHECKED);
  assert.match(r.reason, /title could not be read/);
});
test("a title that was not read with certainty is no proof", async () => assert.equal((await checkReference({ ...parseReference(ENTRY), titleSure: false }, services())).verdict, UNCHECKED));
test("the same journal, volume and page is the same work, although the title was shortened", () => {
  const ref = parseReference("Whitfield, R. T., & Osei, M. K. (2012). Night shifts, breakfasts and families. Journal of Steady Output, 26(4), 912-929.");
  const rec = { source: "Crossref", title: "Night shifts and breakfasts in families", titles: [], authors: [{ family: "Whitfield", given: "R." }, { family: "Osei", given: "M." }], years: [2012], venue: ["Journal of Steady Output"], volume: "26", pages: "912-929", type: "journal-article" };
  assert.equal(compare(ref, rec).kind, "same");
  assert.notEqual(compare(ref, { ...rec, volume: "31", pages: "5-9" }).kind, "same");
});

const EVIL = `<img src=x onerror="alert(1)"> & <script>alert(2)</script>`;
test("nothing from an entry or a record becomes HTML", () => {
  const e = { text: `${EVIL} 2014`, verdict: "details wrong", problems: [{ kind: "year", text: `the record says ${EVIL}, the reference says 2014` }], notes: [EVIL], reason: EVIL, closest: { title: EVIL, url: `https://doi.org/"onmouseover="alert(3)` }, match: { url: "javascript:alert(4)" } };
  const parts = entryParts(e), page = reportHtml([e], { total: 1, found: 0, detailsWrong: 1, notFound: 0, couldNotCheck: 0 });
  for (const html of [parts.text, ...parts.lines, page]) {
    assert.doesNotMatch(html, /<img|<script|href="javascript|"onmouseover/);
  }
  assert.match(parts.text, /&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt; &amp; .*<mark>2014<\/mark>/);
  assert.equal(parts.lines.filter((l) => l.includes("&lt;img")).length, 4);
});
test("notes are part of the report", () => assert.match(entryParts({ text: "a", verdict: "found", problems: [], notes: ["the record says 2025"], match: { url: "https://doi.org/10.1/x" } }).lines.join(), /The record says 2025/));
test("saved answers are used for 30 days and then deleted", () => {
  const dir = mkdtempSync(join(tmpdir(), "footnope-cache-"));
  try {
    const c = new DiskCache(dir);
    c.set("a", { b: 1 });
    assert.deepEqual(c.get("a"), { b: 1 });
    const f = join(dir, readdirSync(dir)[0]), day = 864e5;
    utimesSync(f, new Date(), new Date(Date.now() - 29 * day));
    assert.deepEqual(c.get("a"), { b: 1 });
    utimesSync(f, new Date(), new Date(Date.now() - 31 * day));
    assert.equal(c.get("a"), undefined);
    writeFileSync(join(dir, "mine.json"), "{}");
    utimesSync(join(dir, "mine.json"), new Date(), new Date(Date.now() - 99 * day));
    new DiskCache(dir);
    assert.deepEqual(readdirSync(dir), ["mine.json"]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
