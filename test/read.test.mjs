import assert from "node:assert/strict";
import test from "node:test";
import { deflateSync } from "node:zlib";
import { readReferences } from "../skills/footnope/scripts/parse.mjs";
import { open, word } from "./files.mjs";

const refs = [
  "Kahneman, D., & Tversky, A. (1979). Prospect theory: An analysis of decision under risk. Econometrica, 47(2), 263-291.",
  "Müller, K. (2011). Soil water in the dry season of 2010 & later. Geoderma, 160(3), 201-210.",
];

test("Word", async () => {
  assert.deepEqual(readReferences(await open(word(["Some text", "References", ...refs]), "a.docx")).map((r) => r.raw), refs);
});

// A page with two columns. The first entry of the right column continues the last one of the left column.
test("PDF with two columns and packed text", async () => {
  const left = ["References", "[1] Kahneman, D., & Tversky, A. (1979). Pro-", "spect theory: An analysis of decision under"], right = ["risk. Econometrica, 47(2), 263-291.", "[2] M\\374ller, K. \\(2011\\). Soil water in the dry", "season of 2010 & later. Geoderma, 160\\(3\\), 201-210."];
  const esc = (s) => s.replace(/(?<!\\)([()])/g, "\\$1");
  const column = (ls, x) => ls.map((l, i) => `BT /F1 9 Tf ${x} ${700 - i * 12} Td (${esc(l)}) Tj ET`).join("\n");
  const code = deflateSync(Buffer.from(`${column(left, 50)}\n${column(right, 310)}`, "latin1"));
  const pdf = Buffer.concat([Buffer.from(`%PDF-1.4
1 0 obj <</Type /Catalog /Pages 2 0 R>> endobj
2 0 obj <</Type /Pages /Kids [3 0 R] /Count 1>> endobj
3 0 obj <</Type /Page /Parent 2 0 R /Contents 4 0 R /Resources <</Font <</F1 5 0 R>>>>>> endobj
5 0 obj <</Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding>> endobj
4 0 obj <</Length ${code.length} /Filter /FlateDecode>> stream
`), code, Buffer.from("\nendstream endobj\n%%EOF")]);
  assert.deepEqual(readReferences(await open(pdf, "a.pdf")).map((r) => r.raw), refs);
});
test("a scan is refused with advice", async () => {
  await assert.rejects(open(Buffer.from("%PDF-1.4\n1 0 obj <</Type /Catalog /Pages 2 0 R>> endobj\n2 0 obj <</Type /Pages /Kids [] /Count 0>> endobj\n"), "scan.pdf"), /has no text in it/);
});
test("old encodings", async () => assert.equal(await open(Buffer.from([0x4d, 0xfc, 0x6c]), "a.txt"), "Mül"));

test("a bibliography in parts keeps the entries that name no journal and no town", () => {
  const parts = (a, b) => readReferences(`References\n\n${a}\n\nHiatt, J. (2006). ADKAR: a model for change in business, government, and our community. Prosci.\n\n${b}\n\nFiala, T., and Holusa, J. (2019). Occurrence of the invasive bark beetle on common juniper trees. Forests, 10.`);
  for (const [a, b] of [["Primary sources", "Books and articles"], ["A", "B"], ["Quellen", "Literatur"]]) assert.equal(parts(a, b).length, 2, a);
  assert.deepEqual(parts("Primary sources", "Secondary sources").skipped, ["Primary sources", "Secondary sources"]);
});
