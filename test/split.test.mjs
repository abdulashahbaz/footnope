import assert from "node:assert/strict";
import test from "node:test";
import { parseReference, readReferences } from "../skills/footnope/scripts/parse.mjs";

const refs = [
  "Ahmadian, M., & Patricio, P. S. (2004). Effect of panhard rod cab suspensions on heavy truck ride measurements. SAE Technical Paper Series, 12(3), 45-58.",
  "Butterfield, J., Mawhinney, P., & Crosby, S. (2005). An integrated approach to the conceptual development of aircraft structures focusing on manufacturing simulation and cost. Journal of Aircraft, 42(1), 10-19.",
  "Kahneman, D., & Tversky, A. (1979). Prospect theory: An analysis of decision under risk. Econometrica, 47(2), 263-291.",
  "van der Berg, H. (2011). Soil water in the dry season. Geoderma, 160(3), 201-210. https://doi.org/10.1016/j.geoderma.2010.09.012",
];
const wrap = (text, indent = "") => { const out = [""]; for (const w of text.split(" ")) { if (out.at(-1).length + w.length > 60) out.push(indent + w); else out[out.length - 1] += (out.at(-1) ? " " : "") + w; } return out.join("\n"); };
const plain = (s) => s.replace(/\s/g, "");
const same = (text, want = refs) => assert.deepEqual(readReferences(text).map((r) => plain(r.raw)), want.map(plain));

test("one reference on each line", () => same(refs.join("\n")));
test("blank lines between", () => same(refs.map((r) => wrap(r)).join("\n\n")));
test("hanging indent", () => same(refs.map((r) => wrap(r, "    ")).join("\n")));
test("broken lines without any sign", () => same(refs.map((r) => wrap(r)).join("\n")));
test("numbers in brackets", () => same(refs.map((r, i) => wrap(`[${i + 1}] ${r}`)).join("\n")));
test("numbers with a dot", () => same(refs.map((r, i) => wrap(`${i + 1}. ${r}`)).join("\n")));
test("all in one paragraph", () => same(refs.map((r, i) => `[${i + 1}] ${r}`).join(" ")));
test("Markdown bullets and a heading", () => same(`# A paper\n\nText by Smith (2014).\n\n## References\n\n${refs.map((r) => `- ${r}`).join("\n")}\n`));
test("the text before the heading and the appendix after it are left alone", () => same(`Introduction\nAs Jones (1999) wrote, it rains.\n\nReferences\n${refs.join("\n")}\n\nAppendix A\nMore text.`));
test("words that a PDF broke with a hyphen", () => {
  const [r] = readReferences("References\n[1] Kahneman, D., & Tversky, A. (1979). Prospect theory: An analy-\nsis of decision under risk. Econometrica, 47(2), 263-291.");
  assert.match(r.raw, /An analysis of decision/);
});
test("BibTeX", () => {
  const [r] = readReferences('@article{lecun, title={Deep {L}earning}, author={LeCun, Yann and Bengio, Yoshua and Hinton, Geoffrey}, journal={Nature}, volume=521, pages={436--444}, year={2015}, doi={10.1038/nature14539}}');
  assert.deepEqual([r.title, r.year, r.doi, r.venue, r.authors.length, r.type], ["Deep Learning", 2015, "10.1038/nature14539", "Nature", 3, "article"]);
});

const read = {
  APA: refs[2],
  MLA: "Kahneman, Daniel, and Amos Tversky. “Prospect Theory: An Analysis of Decision under Risk.” Econometrica, vol. 47, no. 2, 1979, pp. 263-91.",
  Chicago: "Kahneman, Daniel, and Amos Tversky. 1979. “Prospect Theory: An Analysis of Decision under Risk.” Econometrica 47 (2): 263-91.",
  IEEE: "D. Kahneman and A. Tversky, “Prospect theory: An analysis of decision under risk,” Econometrica, vol. 47, no. 2, pp. 263-291, 1979.",
  Vancouver: "Kahneman D, Tversky A. Prospect theory: an analysis of decision under risk. Econometrica. 1979;47(2):263-91.",
  Harvard: "Kahneman, D. and Tversky, A. (1979) ‘Prospect theory: an analysis of decision under risk’, Econometrica, 47(2), pp. 263-291.",
};
for (const [style, text] of Object.entries(read)) test(`${style} is taken apart`, () => {
  const r = parseReference(text);
  assert.equal(r.title.toLowerCase().replace(/[,.]$/, ""), "prospect theory: an analysis of decision under risk");
  assert.deepEqual([r.year, r.volume, r.type, /^Econometrica/.test(r.venue), /Kahneman/.test(r.authors[0])], [1979, "47", "article", true, true]);
});

test("awkward entries from real papers", () => {
  const phys = parseReference("[7] A.V. Radyushkin, Phys. Rev. D 58, 114008 (1998)");
  assert.deepEqual([phys.title, phys.venue, phys.volume, phys.pages, phys.year, phys.type], ["", "Phys. Rev. D", "58", "114008", 1998, "article"]);
  const abnt = parseReference("PONTES JÚNIOR, J.; TÁLAMO, M. F. M. Alfabetização digital: proposição de parâmetros. Informação & Sociedade, [s.l.], v. 19, n. 2, p. 81-98, 2009. Disponível em: http://www.brapci.ufpr.br/x.php?dd0=1. Acesso em: 13 ago. 2019.");
  assert.deepEqual([abnt.year, abnt.volume, abnt.venue], [2009, "19", "Informação & Sociedade"]);
  assert.notEqual(abnt.lang, "en");
  const book = parseReference("Taylor, H.F.W. (1997). Cement Chemistry, Thomas Telford.");
  assert.deepEqual([book.title, book.year], ["Cement Chemistry", 1997]);
  assert.equal(parseReference("Hunkeler, D.J. (2003). Polymer flocculants with improved dewatering characteristics. (6,667,374 B1), U.S. Patent.").type, "law");
});
test("author lists with full first names", () => {
  const r = parseReference("[JKP10] Alireza Javadi, Adam J. Kramschuster, Srikanth Pilla, and Laurens van der Maaten. Processing and characterization of blends. Polymer Engineering, 50(7):1440-1448, 2010.");
  assert.deepEqual(r.authors, ["Javadi", "Kramschuster", "Pilla", "van der Maaten"]);
  assert.deepEqual([r.title, r.titleSure, r.venue], ["Processing and characterization of blends", true, "Polymer Engineering"]);
  // An institution or a title is not a list of people.
  assert.equal(parseReference("Climate Change and Human Health. New York: Springer; 2004.").titleSure, false);
});
test("Markdown links and tables, as chatbots write them", () => {
  const r = readReferences("## Sources\n\n1. **Smith, J.** (2019). [Reading in the rain](https://doi.org/10.1000/xyz123). *Journal of Weather*, 12(3), 4-9.\n2. [A page about rain](https://example.org/rain)");
  assert.deepEqual([r[0].title, r[0].doi, r[0].venue], ["Reading in the rain", "10.1000/xyz123", "Journal of Weather"]);
  assert.equal(r[1].type, "web");
  const t = readReferences("| # | Reference |\n|---|---|\n| 1 | Smith, J. (2019). Reading in the rain. Journal of Weather, 12(3), 4-9. |\n| 2 | Jones, K. (2020). Writing in the sun. Journal of Weather, 13(1), 1-9. |");
  assert.deepEqual(t.map((x) => x.title), ["Reading in the rain", "Writing in the sun"]);
});
test("a line that cannot be read is named and not dropped in silence", () => {
  const r = readReferences(`References\n\n${refs.join("\n\n")}\n\nSee also the archive`);
  assert.equal(r.length, 4);
  assert.deepEqual(r.skipped, ["See also the archive"]);
});
test("a book with a list for every chapter", () => {
  const r = readReferences(`Chapter 1\nText.\n\nReferences\n${refs[0]}\n${refs[1]}\n\nChapter 2\nIn 2019 it rained, as Jones (1999) wrote.\n\nReferences\n${refs[2]}\n${refs[3]}\n\nAppendix\nTables`);
  assert.deepEqual(r.map((x) => x.raw), refs);
  assert.deepEqual([r.lists, r.clear, [...r.skipped]], [2, true, []]);
});
test("a broken line that begins like a chapter does not end the list", () => {
  const r = readReferences(`References\n${refs[0]}\nKahneman, D., & Tversky, A. (2013). Prospect theory. Handbook of Financial Decision Making:\nPart I, World Scientific.\n${refs[1]}\n${refs[2]}\nChapter 4 Press, 2004.\n${refs[3]}`);
  assert.ok(refs.every((t) => r.some((x) => x.raw.startsWith(t.slice(0, 40)))));
});
test("works of institutions stay in a list with a heading, sentences do not", () => {
  const good = ["World Health Organization. Commercial tests for the diagnosis of tuberculosis: policy statement. Geneva, Switzerland: World Health Organization; 2011.", "World Health Organisation. Obesity and Overweight, fact sheet 311, updated June 2016.", "Esri. ArcGIS Desktop: Release 10.2. Esri Press, Redlands, 2013."];
  const r = readReferences(`References\n${refs[0]}\n${good.join("\n")}\nMaria Keller lives in Basel since 2021 and works at the bank.\nMaria Keller moved to Basel in 2021.`);
  assert.deepEqual(r.map((x) => x.raw), [refs[0], ...good]);
  assert.equal(r.skipped.length, 2);
});
test("works without a year or still in press", () => {
  const r = parseReference("Smith, J., & Lee, K. (in press). Reading habits of working parents in winter. Journal of Marriage and Family.");
  assert.deepEqual([r.title, r.year, r.minor], ["Reading habits of working parents in winter", null, true]);
  assert.equal(parseReference("Smith, J. (n.d.). Reading habits of working parents. Journal of Marriage and Family.").title, "Reading habits of working parents");
});
