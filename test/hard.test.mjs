// Cases that an outside review found. The first half guards real works, the second half stops "found" from hiding errors.
import assert from "node:assert/strict";
import test from "node:test";
import { checkReference, compare, DETAILS, FOUND, NOT_FOUND, UNCHECKED } from "../skills/footnope/scripts/check.mjs";
import { parseReference } from "../skills/footnope/scripts/parse.mjs";
import { Services } from "../skills/footnope/scripts/services.mjs";
import { world } from "./world.mjs";

const years = (n, from = 1880, to = 2025) => ({ "dois-by-issued-year": Array.from({ length: to - from + 1 }, (_, i) => [from + i, n]) });
const work = (DOI, title, who, year, journal, volume, page, ISSN, type = "journal-article") => ({ DOI, title: [title], author: who.map((family) => ({ family, given: "A." })), issued: { "date-parts": [[year]] }, "container-title": [journal], volume, page, ISSN: ISSN && [ISSN], type });
const moreJournals = Object.fromEntries([["0003-3804", "Annalen der Physik", 200], ["0031-9007", "Physical Review Letters", 2600], ["1111-1111", "Journal of Steady Output", 100], ["2222-2222", "Journal of Two Languages", 100], ["0012-9682", "Econometrica", 90], ["6666-6666", "Angewandte Chemie Materialien", 90], ["7777-7777", "Revista Espanola de Cardiologia", 100], ["8888-8888", "Deutsches Arzteblatt", 100], ["2169-3536", "IEEE Access", 9000]].map(([issn, title, n]) => [issn, { title, ISSN: [issn], breakdowns: years(n) }]));
const more = [
  work("10.1002/andp.19013090310", "Ueber das Gesetz der Energieverteilung im Normalspectrum", ["Planck"], 1901, "Annalen der Physik", "309", "553-563", "0003-3804"),
  work("10.1/steady", "Sobre el sueño de los pájaros en la ciudad", ["Moreno", "Ruiz"], 1998, "Journal of Steady Output", "12", "201-219", "1111-1111"),
  work("10.1/zwei1", "Die Ordnung der Dinge im Haushalt", ["Arndt"], 2010, "Journal of Two Languages", "8", "1-9", "2222-2222"),
  work("10.1/zwei2", "Über die Pflege von Bergwiesen", ["Lang"], 2011, "Journal of Two Languages", "9", "30-39", "2222-2222"),
  work("10.2307/1914185", "Prospect Theory: An Analysis of Decision under Risk", ["Kahneman", "Tversky"], 1979, "Econometrica", "47", "263", "0012-9682"),
  { ...work("10.1/reader", "Prospect Theory: An Analysis of Decision under Risk", ["Kahneman", "Tversky"], 1979), "container-title": [], type: "other" },
  work("10.1016/j.vaccine.2014.04.085", "Vaccines are not associated with autism: An evidence-based meta-analysis of case-control and cohort studies", ["Taylor", "Swerdfeger", "Eslick"], 2014, "Vaccine", "32", "3623-3629", "0264-410X"),
  work("10.1109/access.2021.3071301", "Deep Learning in Medical Ultrasound Image Analysis: A Review", ["Wang", "Ge", "Ma", "Qi"], 2021, "IEEE Access", "9", "54310-54324", "2169-3536"),
  work("10.1/steady.214534", "Vibrations in doped iron crystals", ["Reznik", "Lokshin"], 2009, "Journal of Steady Output", "80", undefined, "1111-1111"),
  work("10.1/late", "Nonspecific colitis in farm children", ["Early"], 2015, "Journal of Steady Output", "29", "e1000", "1111-1111"),
];
function check(text, options = {}) {
  const s = new Services({ fetch: world({ more, moreJournals, ...options }).fetch, pause: 1 });
  for (const q of Object.values(s.queues)) q.gap = 0;
  return checkReference(parseReference(text), s);
}
const STEADY = "Whitfield, R. T., & Osei, M. K. (2012). Night shifts and the climate of shared breakfasts. Journal of Steady Output, 26(4), 912-929.";

test("the invented article that every case below is compared with is not found", async () => assert.equal((await check(STEADY)).verdict, NOT_FOUND));

const real = {
  "a number of the ACM library": "Ongaro, D., & Ousterhout, J. (2014). In search of an understandable consensus algorithm. In Proceedings of the 2014 USENIX Annual Technical Conference, 305-320. https://dl.acm.org/doi/10.5555/2643634.2643666",
  "a number of the ACM library in a journal": STEADY.replace("Steady Output", "Unknown Machines") + " https://dl.acm.org/doi/10.5555/1248547.1248548",
  "an unregistered DOI of a conference paper": "Chen, M., Rodriguez, A., & Park, S. (2021). Trust calibration in teams under time pressure. In Proceedings of the 2021 CHI Conference on Human Factors in Computing Systems (pp. 1-14). https://doi.org/10.1145/3411764.3445999",
  "a preprint with a wrong number": "Brown, T., & Mann, B. (2021). Scaling calibration in large language models. arXiv:2103.04567.",
  "a translated title before 1950": "Planck, M. (1901). On the law of distribution of energy in the normal spectrum. Annalen der Physik, 4(3), 553-563.",
  "an old article": STEADY.replace("2012", "1931"),
  "a German journal": STEADY.replace("Journal of Steady Output", "Zeitschrift für Physik"),
  "a formula in the title": "Aaij, R., Adeva, B., & Adinolfi, M. (2015). Observation of $J/\\psi p$ resonances consistent with pentaquark states. Physical Review Letters, 115, 72001.",
  "Greek letters in the title": STEADY.replace("Night shifts", "Λb0 decays at night"),
  "a particle with a slash, and an energy": STEADY.replace("Night shifts", "Production of J/psi mesons at 7 TeV"),
  "a German journal under its short name": STEADY.replace("Journal of Steady Output", "Angew. Chem. Mater."),
  "a compound in the title": STEADY.replace("Night shifts", "Doped and undoped BaFe2As2"),
  "the title of the preprint, and no page": 'D. Reznik et al., "Phonons as a probe of the magnetic state in layered metals," Journal of Steady Output, vol. 80, 2009.',
  "an article of the running year": STEADY.replace("2012", String(new Date().getFullYear())),
  "an ambiguous short journal name": STEADY.replace("Journal of Steady Output", "J. Output"),
  "a journal whose full name is Spanish, cited by its short name": STEADY.replace("Journal of Steady Output", "Rev Esp Cardiol"),
  "a German medical journal under its short name": STEADY.replace("Journal of Steady Output", "Dtsch Arztebl"),
  "a journal that prints two languages": "Arndt, K., & Lang, P. (2010). The household and the care of mountain meadows in autumn. Journal of Two Languages, 8(2), 100-109.",
};
for (const [name, text] of Object.entries(real)) test(`never red: ${name}`, async () => {
  const r = await check(text);
  assert.equal(r.verdict, UNCHECKED, r.reason);
});
test("never red: same first author, year and first page under another title, and that record is shown", async () => {
  const r = await check("Moreno, L., & Ruiz, P. (1998). How birds sleep in town. Journal of Steady Output, 3(2), 201-219.");
  assert.equal(r.verdict, UNCHECKED);
  assert.equal(r.closest.url, "https://doi.org/10.1/steady");
  assert.match(r.reason, /may be the same work/);
});
test("a number of the ACM library is not reported as a wrong DOI", async () => {
  const r = await check("Kahneman, D., & Tversky, A. (1979). Prospect theory: An analysis of decision under risk. Econometrica, 47(2), 263-291. https://dl.acm.org/doi/10.5555/1.2");
  assert.equal(r.verdict, FOUND);
});

test("an article cited with the title of its preprint and an article number is not red, and the printed title is named", async () => {
  const r = await check('D. Reznik et al., "Phonons as a probe of the magnetic state in layered metals," Journal of Steady Output, vol. 80, Art. no. 214534, 2009.');
  assert.equal(r.verdict, DETAILS);
  assert.match(r.problems[0].text, /at this place in the journal the record has the title “Vibrations in doped iron crystals”/);
});
test("a translated title at the right place of the right author is the same work, and the original title is named", () => {
  const ref = parseReference("Heisenberg, W. (1927). On the perceptual content of quantum theoretical kinematics and mechanics. Zeitschrift für Physik, 43(3-4), 172-198.");
  const rec = { source: "Crossref", title: "Über den anschaulichen Inhalt der quantentheoretischen Kinematik und Mechanik", authors: [{ family: "Heisenberg", given: "W." }], years: [1927], venue: ["Zeitschrift für Physik"], volume: "43", pages: "172-198", type: "journal-article" };
  const c = compare(ref, rec);
  assert.equal(c.kind, "same");
  assert.match(c.notes[0].text, /title “Über den anschaulichen Inhalt/);
  assert.equal(compare(ref, { ...rec, title: "The physical content of quantum theory" }).kind, "details");
});

const PROSPECT = "Kahneman, D., & Tversky, A. (1979). Prospect theory: An analysis of decision under risk. Econometrica, 47(2), 263-291.";
const wrong = {
  "a not that was removed": ["Taylor, L. E., Swerdfeger, A. L., & Eslick, G. D. (2014). Vaccines are associated with autism: An evidence-based meta-analysis of case-control and cohort studies. Vaccine, 32(29), 3623-3629.", /says something else.*not associated/],
  "another journal, volume and page": [PROSPECT.replace("Econometrica, 47(2), 263-291", "Journal of Behavioral Economics, 12(4), 101-130"), /appeared in Econometrica, volume 47, page 263/],
  "another volume": [PROSPECT.replace("47(2)", "52(2)"), /the record says volume 47, the reference says 52/],
  "another first page": [PROSPECT.replace("263-291", "411-439"), /the record says page 263, the reference says 411/],
  "an added author": ["LeCun, Y., Bengio, Y., Hinton, G., & Goodfellow, I. (2015). Deep learning. Nature, 521(7553), 436-444.", /Goodfellow is not among the authors/],
};
for (const [name, [text, reason]] of Object.entries(wrong)) test(`named as wrong: ${name}`, async () => {
  const r = await check(text);
  assert.equal(r.verdict, DETAILS);
  assert.match(r.problems.map((p) => p.text).join("; "), reason);
});
test("an invented review is not taken for a similar one in another volume", async () => {
  const r = await check("Wang, Y., Zhang, L., & Li, J. (2020). Deep learning for medical image analysis: A comprehensive review. IEEE Access, 8, 123456-123470.");
  assert.notEqual(r.verdict, FOUND);
  assert.notEqual(r.verdict, NOT_FOUND);
  assert.match(r.closest.title, /Ultrasound/);
});
const fine = {
  "as it was printed": PROSPECT,
  "without volume and page": PROSPECT.replace(", 47(2), 263-291", ""),
  "et al. for the other authors": "Taylor, L. E., et al. (2014). Vaccines are not associated with autism: An evidence-based meta-analysis of case-control and cohort studies. Vaccine, 32(29), 3623-3629.",
  "an article number against page numbers": "Early, B. (2015). Non-specific colitis in farm children. Journal of Steady Output, 29(4), 77-81.",
  "pages counted inside the article": "Early, B. (2015). Nonspecific colitis in farm children. Journal of Steady Output, 29(4), 1-12.",
};
for (const [name, text] of Object.entries(fine)) test(`still found: ${name}`, async () => {
  const r = await check(text);
  assert.equal(r.verdict, FOUND, JSON.stringify(r.problems));
});

test("one false co-author is found with a note that names the person", async () => {
  const more = [work("10.1016/0022-3956(75)90026-6", "Mini-mental state: A practical method for grading the cognitive state of patients for the clinician", ["Folstein", "Folstein", "McHugh"], 1975, "Journal of Psychiatric Research", "12", "189-198", "0022-3956")];
  const cite = (second) => `Folstein, M. F., ${second}, S. E., & McHugh, P. R. (1975). Mini-mental state: A practical method for grading the cognitive state of patients for the clinician. Journal of Psychiatric Research, 12(3), 189-198.`;
  const bad = await check(cite("Hartmann"), { more }), good = await check(cite("Folstein"), { more });
  assert.equal(bad.verdict, FOUND);
  assert.match(bad.notes.join(), /Hartmann is not among the authors in the record: Folstein, Folstein and McHugh/);
  assert.deepEqual([good.verdict, good.notes.length], [FOUND, 0]);
});
