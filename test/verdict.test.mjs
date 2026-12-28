import assert from "node:assert/strict";
import test from "node:test";
import { checkAll, checkReference, compare, DETAILS, FOUND, NOT_FOUND, UNCHECKED } from "../skills/footnope/scripts/check.mjs";
import { parseReference } from "../skills/footnope/scripts/parse.mjs";
import { Services } from "../skills/footnope/scripts/services.mjs";
import { world } from "./world.mjs";

function setup(options) {
  const w = world(options);
  const s = new Services({ fetch: w.fetch, pause: 1 });
  for (const q of Object.values(s.queues)) q.gap = 0;
  return { ...w, services: s, check: (text) => checkReference(parseReference(text), s) };
}
const FAMILY = "Garcia, A., Miller, T., & Okoye, I. (2014). Work schedules and family meals: A longitudinal study of parents. Journal of Marriage and Family, 76(2), 500-515.";
const INVENTED = "Whitfield, R. T., & Osei, M. K. (2018). Parental night shifts and the emotional climate of shared breakfasts. Journal of Marriage and Family, 80(4), 912-929.";

test("a correct reference is found", async () => {
  const r = await setup().check(FAMILY);
  assert.equal(r.verdict, FOUND);
  assert.equal(r.match.url, "https://doi.org/10.1111/jomf.12100");
});
test("small typing errors do not matter", async () => {
  assert.equal((await setup().check(FAMILY.replace("longitudinal", "longitudnal").replace("schedules", "schedule"))).verdict, FOUND);
});
test("a misspelled surname does not matter", async () => {
  assert.equal((await setup().check(FAMILY.replace("Garcia", "Garzia"))).verdict, FOUND);
});
test("the title is recognised in an entry that does not say where it ends", async () => {
  const r = await setup().check("Garcia A Miller T Okoye I (2014) Work schedules and family meals: A longitudinal study of parents Journal of Marriage and Family 76 500-515");
  assert.equal(r.verdict, FOUND);
});
test("a wrong year is named", async () => {
  const r = await setup().check(FAMILY.replace("2014", "2009"));
  assert.equal(r.verdict, DETAILS);
  assert.match(r.problems[0].text, /the record says 2014, the reference says 2009/);
});
test("one year off is normal, online and print often differ", async () => {
  assert.equal((await setup().check(FAMILY.replace("2014", "2015"))).verdict, FOUND);
});
test("other authors are named", async () => {
  const r = await setup().check(FAMILY.replace("Garcia, A., Miller, T., & Okoye, I.", "Brown, K., Smith, L., & Chen, P."));
  assert.equal(r.verdict, DETAILS);
  assert.equal(r.problems[0].kind, "authors");
});
test("a DOI that belongs to another work is named", async () => {
  const r = await setup().check(`${FAMILY} https://doi.org/10.1038/nature14539`);
  assert.equal(r.verdict, DETAILS);
  assert.match(r.problems[0].text, /belongs to another work: “Deep learning”/);
});
test("an invented article in a journal that is covered is not found, and the reason is a count", async () => {
  const r = await setup().check(INVENTED);
  assert.equal(r.verdict, NOT_FOUND);
  assert.match(r.reason, /Crossref lists 270 articles that Journal of Marriage and Family published from 2017 to 2019, and a search among them does not find this one/);
});

// The next tests guard the worst error: accusing a real reference.
for (const host of ["crossref", "ebi.ac.uk"]) test(`nothing is "not found" while ${host} is down`, async () => {
  const s = setup({ down: [host] });
  const r = await s.check(INVENTED);
  assert.equal(r.verdict, UNCHECKED);
  assert.match(r.reason, /Not every service answered/);
});
test("a journal with thin coverage proves nothing", async () => {
  const r = await setup().check("Whitfield, R. T., & Osei, M. K. (2017). Parental night shifts and the emotional climate of shared breakfasts. Journal of Thin Coverage, 8(4), 12-29.");
  assert.equal(r.verdict, UNCHECKED);
});
test("an unknown journal proves nothing", async () => {
  const r = await setup().check("Whitfield, R. T., & Osei, M. K. (2017). Parental night shifts and the emotional climate of shared breakfasts. Annals of Imaginary Breakfasts, 8(4), 12-29.");
  assert.equal(r.verdict, UNCHECKED);
  assert.match(r.reason, /no journal under the name “Annals of Imaginary Breakfasts”/);
});
test("a copy that somebody registered years later does not make the year wrong", async () => {
  const r = await setup().check("Vaswani, A., & Shazeer, N. (2017). Attention is all you need. Advances in Neural Information Processing Systems, 30.");
  assert.equal(r.verdict, FOUND);
  assert.match(r.notes.join(), /the record says 2025/);
});
test("a similar title by the same author in another journal is not taken for the same work", async () => {
  const r = await setup().check("Garcia, A., Miller, T., & Okoye, I. (2014). Work schedules and family dinners: A cross-sectional study of parents. Annals of Imaginary Breakfasts, 6(2), 5-15.");
  assert.equal(r.verdict, UNCHECKED);
});
const outside = {
  book: "Lindqvist, A., & Moreau, P. (2014). Digital nomads before the internet. Boston: Harbor University Press.",
  thesis: "Lindqvist, A. (2014). Digital nomads before the internet (Doctoral dissertation). University of Oslo, Norway.",
  "web page": "World Health Organization. Coronavirus dashboard. https://covid19.who.int (accessed 3 May 2021).",
  law: "Regulation (EU) 2016/679 of the European Parliament and of the Council of 27 April 2016 on the protection of natural persons. Official Journal L 119, 1-88.",
  "German article": "Hoffmann, K. & Wagner, T. (2016). Die Bedeutung der gemeinsamen Mahlzeiten für berufstätige Eltern. Journal of Marriage and Family, 78(2), 12-29.",
};
for (const [kind, text] of Object.entries(outside)) test(`a ${kind} that nobody knows is "could not check"`, async () => {
  assert.equal((await setup().check(text)).verdict, UNCHECKED);
});

test("no e-mail address and no private detail leaves the computer", async () => {
  const s = setup();
  await s.check(INVENTED);
  assert.ok(s.calls.length > 2);
  for (const c of s.calls) {
    assert.doesNotMatch(decodeURIComponent(c.url), /@|mailto/);
    assert.match(c.init.headers["user-agent"], /^footnope\/\d/);
    assert.doesNotMatch(c.init.headers["user-agent"], /@/);
  }
});
test("every service gets one request at a time", async () => {
  const w = world(), open = {};
  let most = 0;
  const s = new Services({ fetch: async (url, init) => { const h = new URL(url).host; open[h] = (open[h] ?? 0) + 1; most = Math.max(most, open[h]); await new Promise((r) => setTimeout(r, 2)); const a = await w.fetch(url, init); open[h]--; return a; } });
  for (const q of Object.values(s.queues)) q.gap = 0;
  const seen = [];
  const out = await checkAll([FAMILY, INVENTED, outside.book, FAMILY.replace("2014", "2009")].map(parseReference), s, { onResult: (i) => seen.push(i) });
  assert.equal(most, 1);
  assert.deepEqual(out.map((r) => r.verdict), [FOUND, NOT_FOUND, UNCHECKED, DETAILS]);
  assert.equal(seen.length, 4);
});
test("a book with the DOI of another work is not called invented, but the DOI is named", async () => {
  const r = await setup().check("Whitfield, R. T. (2018). Night shifts and the shared breakfast table. Boston: Harbor University Press. https://doi.org/10.1038/nature14539");
  assert.equal(r.verdict, UNCHECKED);
  assert.match(r.reason, /10\.1038\/nature14539 belongs to another work.*looks like a book/);
  assert.equal(r.problems[0].kind, "doi");
});
test("a wrong DOI alone is no proof, and the DOI of a neighbour in the list is named", async () => {
  const { services } = setup();
  const other = "LeCun, Y., Bengio, Y., & Hinton, G. (2015). Deep learning. Nature, 521(7553), 436-444.";
  const thin = "Whitfield, R. T., & Osei, M. K. (2018). Parental night shifts and the emotional climate of shared breakfasts. Journal of Thin Coverage, 80(4), 912-929. https://doi.org/10.1038/nature14539";
  const alone = await checkAll([parseReference(thin)], services);
  assert.equal(alone[0].verdict, UNCHECKED);
  assert.match(alone[0].reason, /belongs to another work/);
  const r = await checkAll([parseReference(other), parseReference(thin)], services);
  assert.deepEqual(r.map((x) => x.verdict), [FOUND, UNCHECKED]);
  assert.match(r[1].reason, /another entry of this list/);
});
test("a journal that the journal search does not show is found through its articles", async () => {
  const r = await setup({ hidden: true }).check(INVENTED);
  assert.equal(r.verdict, NOT_FOUND);
  assert.match(r.reason, /270 articles that Journal of Marriage and Family/);
});
test("a title may be cited without its long subtitle", () => {
  const rec = { title: "The Tragedy of the Commons: The population problem has no technical solution; it requires a fundamental extension in morality.", authors: [{ family: "Hardin", given: "Garrett" }], years: [1968], venue: ["Science"], volume: "162", pages: "1243-1248", type: "journal-article" };
  assert.equal(compare(parseReference("Hardin, G. (1968). The tragedy of the commons. Science, 162(3859), 1243-1248."), rec).kind, "same");
  assert.equal(compare(parseReference("Hardin, G. (1968). The tragedy of the oceans. Science, 162(3859), 1243-1248."), rec).kind, "details");
});
test("a record with only the first words of the title is another work", () => {
  const rec = { title: "Conditional Cash Transfers", authors: [], years: [2020], venue: ["The Politics of Social Protection"], type: "book-chapter" };
  for (const next of ["and adolescent sleep in informal settlements", "in the lives of island ferry crews"])
    assert.equal(compare(parseReference(`Vaughn, T., and L. Mbeki. “Conditional cash transfers ${next}.” The Lancet Global Health, vol. 7, no. 10, 2019, pp. e1391-e1400.`), rec).kind, "other");
  assert.equal(compare(parseReference("Vaughn, T., and L. Mbeki. “Conditional cash transfers.” The Lancet Global Health, vol. 7, no. 10, 2019, pp. e1391-e1400."), rec).kind, "same");
});
test("the work at the cited place in the journal goes before a reprint in a book", async () => {
  const r = await setup().check("Garcia, A., Miller, T., & Okoye, I. (2021). Work schedules and family meals: A longitudinal study of parents. Journal of Marriage and Family, 76(2), 500-515.");
  assert.equal(r.verdict, DETAILS);
  assert.match(r.problems[0].text, /the record says 2014, the reference says 2021/);
});
