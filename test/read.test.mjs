import assert from "node:assert/strict";
import test from "node:test";
import { deflateRawSync, deflateSync, inflateRawSync, inflateSync } from "node:zlib";
import { readReferences } from "../skills/footnope/scripts/parse.mjs";
import { textFromFile } from "../skills/footnope/scripts/read.mjs";

const inflate = async (b, raw) => new Uint8Array(raw ? inflateRawSync(b) : inflateSync(b));
const open = (buf, name) => textFromFile(new Uint8Array(buf), name, inflate);
const refs = [
  "Kahneman, D., & Tversky, A. (1979). Prospect theory: An analysis of decision under risk. Econometrica, 47(2), 263-291.",
  "Müller, K. (2011). Soil water in the dry season of 2010 & later. Geoderma, 160(3), 201-210.",
];

function zip(files) {
  const parts = [], dir = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = Buffer.from(name), d = deflateRawSync(Buffer.from(text)), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(8, 8); h.writeUInt32LE(d.length, 18); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(d.length, 20); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    parts.push(h, n, d); dir.push(c, n); at += 30 + n.length + d.length;
  }
  const size = dir.reduce((k, b) => k + b.length, 0), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(dir.length / 2, 10); e.writeUInt32LE(size, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, ...dir, e]);
}
test("Word", async () => {
  const p = (t) => `<w:p><w:r><w:t>${t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</w:t></w:r></w:p>`;
  const text = await open(zip({ "word/document.xml": `<w:document><w:body>${p("Some text")}${p("References")}${refs.map(p).join("")}</w:body></w:document>` }), "a.docx");
  assert.deepEqual(readReferences(text).map((r) => r.raw), refs);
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
