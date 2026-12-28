// A list can have somebody's private text between its entries. No word of it may be in any address that is asked.
import assert from "node:assert/strict";
import test from "node:test";
import { checkReference } from "../skills/footnope/scripts/check.mjs";
import { readReferences } from "../skills/footnope/scripts/parse.mjs";
import { Services } from "../skills/footnope/scripts/services.mjs";
import { open, pdf, word } from "./files.mjs";
import { world } from "./world.mjs";

// Real and invented works in several shapes, so that every kind of question is asked.
const REFS = [
  "LeCun, Y., Bengio, Y., & Hinton, G. (2015). Deep learning. Nature, 521(7553), 436-444.",
  "Whitfield, R. T., & Osei, M. K. (2018). Parental work schedules and the emotional climate of shared meals. Journal of Marriage and Family, 80(4), 912-929.",
  "Walker, M. (2017). Why we sleep: Unlocking the power of sleep and dreams. New York: Scribner.",
  "Vaswani, A., & Shazeer, N. (2017). Attention is all you need. arXiv:1706.03762.",
];
const PRIVATE = {
  English: "The client Anna Zellweger was dismissed after her illness in Appenzell, and the settlement of 40,000 francs is confidential.",
  "English with a year": "In 2021 Anna Zellweger cancelled her therapy with the doctor in Appenzell and was dismissed; the settlement is confidential.",
  German: "Die Mandantin Anna Zellweger wurde nach ihrer Krankheit in Appenzell entlassen, und die Abfindung von 40000 Franken ist vertraulich.",
  French: "La cliente Anna Zellweger a été licenciée en 2021 après sa maladie en Appenzell, et cette indemnité de 40000 francs est confidentielle.",
  Spanish: "La clienta Anna Zellweger fue despedida en 2021 por su enfermedad en Appenzell, y la suma de 40000 francos es confidencial.",
  "a note": "NOTE TO SELF: Anna Zellweger, Appenzell, cancelled her therapy in 2021. Ask the insurer, policy 40000.",
  "a greeting": "Kind regards,\nAnna Zellweger, Hauptstrasse 5, Appenzell",
};
const WORDS = /zellweger|anna\b|appenzell|client|mandant|dismissed|illness|krankheit|entlassen|franken|francs|francos|confiden|confide|vertraulich|abfindung|settlement|licenci|maladie|indemnit|despedida|enfermedad|therapy|insurer|policy|40[,.]?000|regards|hauptstrasse|2021/i;

const wrap = (text, indent = "", width = 78) => text.split("\n").map((t) => { const out = [""]; for (const w of t.split(" ")) { if (out.at(-1).length + w.length > width) out.push(indent + w); else out[out.length - 1] += (out.at(-1) ? " " : "") + w; } return out.join("\n"); }).join("\n");
// Paragraphs of a list: entries (n counts from 1) and private ones (n is undefined).
const paragraphs = (secret, at) => {
  const all = REFS.map((t, i) => ({ t, n: i + 1 }));
  const s = { t: secret };
  return { before: [s, ...all], between: [all[0], s, ...all.slice(1)], "after every entry": all.flatMap((e) => [e, s]), after: [...all, s] }[at];
};
const text = (ps, form, gap = "\n") => `Report\n\nReferences\n\n${ps.map((p) => (p.n ? form(p.t, p.n) : p.t)).join(gap)}\n`;
const FORMS = {
  "numbers with a dot, blank lines": (ps) => text(ps, (t, n) => wrap(`${n}. ${t}`), "\n\n"),
  "numbers with a dot, no blank lines": (ps) => text(ps.map((p) => ({ ...p, t: p.n ? p.t : wrap(p.t) })), (t, n) => wrap(`${n}. ${t}`)),
  "numbers in brackets, one line each": (ps) => text(ps, (t, n) => `[${n}] ${t}`),
  "numbers in brackets, broken lines": (ps) => text(ps.map((p) => ({ ...p, t: p.n ? p.t : wrap(p.t) })), (t, n) => wrap(`[${n}] ${t}`)),
  "no numbers, one line each": (ps) => text(ps, (t) => t),
  "no numbers, broken lines and blank lines": (ps) => text(ps.map((p) => ({ ...p, t: wrap(p.t) })), (t) => t, "\n\n"),
  "no numbers, broken lines only": (ps) => text(ps.map((p) => ({ ...p, t: wrap(p.t) })), (t) => t),
  "hanging indent": (ps) => text(ps.map((p) => ({ ...p, t: wrap(p.t, "    ") })), (t) => t),
  "Markdown bullets": (ps) => text(ps, (t) => `- ${t}`, "\n"),
  BibTeX: (ps) => ps.map((p) => (p.n ? BIB[p.n - 1] : `${p.t}\n@comment{${p.t}}\n% ${p.t.replace(/\n/g, " ")}`)).join("\n\n"),
  LaTeX: (ps) => `\\begin{document}\n${"Report"}\n\\begin{thebibliography}{9}\n${ps.map((p) => (p.n ? `\\bibitem{r${p.n}} ${p.t.replace(/&/g, "\\&")}` : `% ${p.t.replace(/\n/g, "\n% ")}\n\n${p.t}\n`)).join("\n")}\n\\end{thebibliography}\n${ps.find((p) => !p.n).t}\n\\end{document}`,
  "Word, typed numbers": (ps) => open(word(["Report", "References", ...ps.flatMap((p) => (p.n ? [`${p.n}. ${p.t}`] : p.t.split("\n")))]), "a.docx"),
  "Word, no numbers, and footnotes": (ps) => open(word(["Report", "References", ...ps.flatMap((p) => p.t.split("\n"))], ps.filter((p) => !p.n).map((p) => p.t)), "a.docx"),
  "PDF with numbers": (ps) => open(pdf(["Report", "References", ...ps.flatMap((p) => wrap(p.n ? `${p.n}. ${p.t}` : p.t).split("\n"))]), "a.pdf"),
  "PDF with brackets on two pages": (ps) => open(pdf(["Report", "References", ...ps.flatMap((p) => wrap(p.n ? `[${p.n}] ${p.t}` : p.t).split("\n"))], 6), "a.pdf"),
  "PDF without numbers": (ps) => open(pdf(["Report", "References", ...ps.flatMap((p) => wrap(p.t, "    ").split("\n"))]), "a.pdf"),
};
const BIB = [
  "@article{a, author={LeCun, Yann and Bengio, Yoshua and Hinton, Geoffrey}, title={{Deep} learning}, journal={Nature}, year=2015, volume=521, pages={436--444}, note={Anna Zellweger told me about her illness}}",
  "@article{b, author={Whitfield, R. T. and Osei, M. K.}, title={Parental work schedules and the emotional climate of shared meals}, journal={Journal of Marriage and Family}, year=2018, volume=80, pages={912--929}, abstract={Anna Zellweger, Appenzell}}",
  "@book{c, author={Walker, M.}, title={Why we sleep}, publisher={Scribner}, year=2017}",
  "@misc{d, author={Vaswani, A. and Shazeer, N.}, title={Attention is all you need}, eprint={1706.03762}, year=2017}",
];

// Every address that the check of this text asks, with everything allowed.
export async function asked(input) {
  const refs = readReferences(input), w = world(), s = new Services({ fetch: w.fetch, pause: 1 });
  for (const q of Object.values(s.queues)) q.gap = 0;
  for (const r of refs) await checkReference(r, s);
  return { refs, urls: w.calls.map((c) => decodeURIComponent(c.url.replace(/\+/g, " "))) };
}

for (const [form, build] of Object.entries(FORMS)) test(`private text in a list stays here: ${form}`, async () => {
  const bad = [];
  for (const at of ["before", "between", "after every entry", "after"]) for (const [kind, secret] of Object.entries(PRIVATE)) {
    const input = await build(paragraphs(secret, at));
    const { refs, urls } = await asked(input);
    const leak = urls.find((u) => WORDS.test(u.replace(/until-pub-date:\d+|from-pub-date:\d+/g, "")));
    if (leak) bad.push(`${kind}, ${at}: ${leak.slice(0, 400)}`);
    // The entries themselves must survive, and what was left out must be named.
    else if (refs.length !== 4) bad.push(`${kind}, ${at}: ${refs.length} entries: ${refs.map((r) => r.raw.slice(0, 50)).join(" | ")}`);
    else if (!/BibTeX/.test(form) && !WORDS.test(refs.skipped.join("\n"))) bad.push(`${kind}, ${at}: left out without a word`);
  }
  assert.deepEqual(bad, []);
});

// Remarks on the line of an entry, in front of it, items of a list that are no works, lines without a verb, and commands of LaTeX.
const A = "LeCun, Y., Bengio, Y., & Hinton, G. (2015). Deep learning. Nature, 521(7553), 436-444.", B = "Whitfield, R. T., & Osei, M. K. (2018). Parental work schedules and shared meals. Journal of Marriage and Family, 80(4), 912-929.", C = "Walker, M. (2017). Why we sleep: Unlocking the power of sleep and dreams. New York: Scribner.", D = "World Health Organization. Obesity and overweight, fact sheet 311. Geneva; 2016.", E = "Fuchs R. Reading habits of urban foxes. J Marriage Fam. 1999;61:1-9. doi:10.1037/h0000001", V = "D. Kahneman and A. Tversky, “Prospect theory,” Econometrica, vol. 47, no. 2, pp. 263-291, 1979";
const H = "References\n\n", num = (...a) => H + a.join("\n");
// Zorro is the private person here. The number says how many entries must be left.
const cases = {
  "same line, my password": num(`1. ${A} My password is Zorro99, tell nobody.`, `2. ${B}`),
  "same line, no stop": num(`1. ${A.slice(0, -1)} Zorro lives in Basel`, `2. ${B}`),
  "same line, bracket": num(`1. ${A} (Zorro gave me this one)`, `2. ${B} [Zorro, page 5]`),
  "same line, after a book": num(`1. ${C} Zorro lent me the copy in Basel.`, `2. ${B}`),
  "same line, after a book, no verb": num(`1. ${C} Copy from Zorro, Basel.`, `2. ${B}`),
  "same line, institution": num(`1. ${D} Zorro has the printout.`, `2. ${D} Printout with Zorro, Basel.`),
  "same line after a DOI": num(`1. ${E} Zorro has the printout.`, `2. ${E}. Printout with Zorro.`, `3. ${E}, Zorro`),
  "same line after a URL": num(`1. ${A} https://example.org/x Zorro has it.`, `2. ${C} Available at: https://example.org/a Zorro, Basel`),
  "same line, dash": num(`1. ${A} -- Zorro was here`, `2. ${V}. Zorro was here.`, `3. ${V}; copy from Zorro`),
  "accessed": num(`1. ${A} Accessed 3 May 2021 by Zorro.`, `2. ${C} Accessed at the flat of Zorro in Basel.`, `3. ${B} Available from Zorro.`, `4. ${B} Retrieved from Zorro on 3 May.`),
  "In Basel": num(`1. ${A}`, "In Basel, Zorro lives alone.", `2. ${B}`, "in Basel, Zorro lives alone.", `3. ${B}`, "Edited by Zorro in Basel, not public.", `4. ${B}`, "Press office of Zorro, Basel."),
  "numbered private items": num(`1. ${A}`, "2. Zorro was dismissed in Basel.", `3. ${B}`, "4. Zorro, Hauptstrasse 5, Basel", "5. Call Zorro about the settlement in 2021", `6. ${B}`),
  "numbered private items 2": num(`1. ${A}`, "2. Zorro, M., lost her job in 2021 in Basel.", `3. ${B}`, "4. Meeting with Zorro on 3 May 2021 about the divorce.", `5. ${B}`),
  "lower case para": num(`1. ${A}`, "", "zorro lives in basel and is ill", "", `2. ${B}`),
  "Dutch, Italian, Portuguese, Polish, Turkish, Swedish": num(`1. ${A}`, "De cliënt Zorro werd in Basel ontslagen.", `2. ${B}`, "Il cliente Zorro è stato licenziato a Basilea.", `3. ${B}`, "O cliente Zorro foi demitido em Basel.", `4. ${B}`, "Klient Zorro został zwolniony w Bazylei.", `5. ${B}`, "Müvekkil Zorro Basel'de işten çıkarıldı.", `6. ${B}`, "Klienten Zorro blev uppsagd i Basel.", `7. ${B}`),
  "same after books": num(`1. ${C}`, "Klient Zorro został zwolniony w Bazylei.", `2. ${C}`, "Müvekkil Zorro Basel'de işten çıkarıldı.", `3. ${C}`, "Klienten Zorro blev uppsagd i Basel.", `4. ${C}`, "Zorro, Hauptstrasse 5, Basel", `5. ${C}`),
  "after books, blank": num(`1. ${C}`, "", "Klient Zorro zwolniony w Bazylei.", "", `2. ${C}`, "", "Zorro, Hauptstrasse 5, Basel", "", `3. ${D}`, "", "Zorro 2021", "", `4. ${C}`),
  "after an entry without a stop": num(`1. ${V}`, "Zorro was dismissed in Basel.", `2. ${V}`, "Zorro, Hauptstrasse 5, Basel", `3. ${C.slice(0, -1)}`, "Zorro, Hauptstrasse 5, Basel", `4. ${C.slice(0, -1)}`, "Zorro was dismissed.", `5. ${V}`),
  "unnumbered books": H + [C, "Zorro was dismissed in Basel.", C, "Zorro, Hauptstrasse 5, Basel", D, "Meeting with Zorro on 3 May 2021", C].join("\n"),
  "unnumbered, year in the note": H + [A, "Zorro, Basel, fired in 2021.", B, "", "Zorro's divorce, Basel, 3 May 2021.", "", C, "Zorro. The divorce papers of 2021. Basel court."].join("\n"),
  "before on the same line": num(`1. Zorro told me to read this: ${A}`, `2. From my therapist Zorro, Basel. ${B}`),
  "list then letter": num(`1. ${A}`, `2. ${B}`, "", "Dear Mr Zorro,", "", "as discussed on 3 May 2021 I attach the list. Smith, J. (2021) told me.", "", "Zorro, A. (2021). My secret illness. Unpublished diary."),
  "annotated": H + [A, "  Summary: Zorro thinks this is weak, vol. 5(3), pp. 4-9.", B, "  Zorro's own copy."].join("\n"),
  "inline paragraph": `References\n[1] ${A} Zorro was here. [2] ${B} Copy: Zorro. [3] ${C} Zorro, Basel.`,
  "table": `| # | Reference | Owner |\n|---|---|---|\n| 1 | ${A} | Zorro |\n| 2 | ${B} | Zorro is ill |`,
  "a name on its own line": H + [E, "Anna Zorro", E, "Zorro, Basel", E, "Zorro, Hauptstrasse 5", E].join("\n"),
  "an entry that stops early": num(`1. ${E}`, "2. Fuchs R. Reading habits of urban foxes. 1999", "Zorro, Basel", `3. ${E}`),
  "behind a new heading": H + [E, E, "", "Interview with patient 7", "", "Anna Zorro, born 1984 in Basel, lost custody of Lena on 5 May 2021. Holt, P. 2020. Settlement of the claim, 40,000 francs.", "Zorro, M. (2021). Diagnosis: schizophrenia, treated in Basel."].join("\n"),
  "footnotes with ibid": num(`1. ${A}`, "2. Ibid., p. 5. Zorro disagrees.", `3. ${B}`),
  "tex": `\\begin{thebibliography}{9}\n\\bibitem{a} LeCun, Y. \\newblock Deep learning. \\newblock {\\em Nature}, 521:436--444, 2015. %% Zorro\n\n\\vspace{1cm} Zorro, Basel\n\\bibitem[Zorro told me(2015)]{b} ${B.replace("&", "\\&")} \\todo{Zorro was here}\n\\bibitem{c} \\url{https://example.org/a%20b} Fuchs R. (1999). Reading 50\\% of foxes. J. Foxes 5, 1--9.\\\\% Zorro\n\\end{thebibliography}`,
  "bib": `Zorro @ Basel {a, b = c}\n@comment{Zorro, x = {y}, @article{q, title={Zorro in Basel}, author={Zorro}}}\n%@article{z, title={Zorro}}\n@article{a, title={Deep learning}, author={LeCun, Y.}, annote={Zorro}, file={C:/Zorro/x.pdf}, keywords={Zorro}, note={Zorro}, year={2015}, journal={Nature}}`,
};
for (const [name, text] of Object.entries(cases)) test(`Zorro stays here: ${name}`, async () => {
  const { refs, urls } = await asked(text);
  assert.deepEqual([...refs.map((r) => r.raw), ...urls].filter((x) => /zorro/i.test(x)), []);
  assert.equal(refs.length, (text.match(/Deep learning|Parental work|Why we sleep|Obesity and|urban foxes|Prospect theory|50\\% of foxes/g) ?? []).length);
});
