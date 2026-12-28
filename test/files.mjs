// Builds small Word and PDF files for the tests, and opens them as the tool does.
import { deflateRawSync, inflateRawSync, inflateSync } from "node:zlib";
import { textFromFile } from "../skills/footnope/scripts/read.mjs";

const inflate = async (b, raw) => new Uint8Array(raw ? inflateRawSync(b) : inflateSync(b));
export const open = (buf, name) => textFromFile(new Uint8Array(buf), name, inflate);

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
const p = (t) => `<w:p><w:r><w:t>${t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</w:t></w:r></w:p>`;
export const word = (paragraphs, notes) => zip({ "word/document.xml": `<w:document><w:body>${paragraphs.map(p).join("")}</w:body></w:document>`, ...(notes && { "word/footnotes.xml": `<w:footnotes>${notes.map(p).join("")}</w:footnotes>` }) });

// One font, one column, one text command for each line, as most programs write it. The blank lines of the page are gone, as in a real PDF.
export function pdf(lines, perPage = 45) {
  const pages = [];
  for (let i = 0; i < lines.length; i += perPage) pages.push(lines.slice(i, i + perPage));
  const esc = (s) => s.replace(/[\\()]/g, "\\$&").replace(/[^\x00-\xff]/g, "-");
  const code = (ls) => ls.map((l, i) => (l.trim() ? `BT /F1 9 Tf ${50 + (/^ */.exec(l)[0].length) * 5} ${740 - i * 12} Td (${esc(l.trim())}) Tj ET` : "")).join("\n");
  return Buffer.from(`%PDF-1.4
1 0 obj <</Type /Catalog /Pages 2 0 R>> endobj
2 0 obj <</Type /Pages /Kids [${pages.map((_, i) => `${10 + 2 * i} 0 R`).join(" ")}] /Count ${pages.length}>> endobj
3 0 obj <</Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding>> endobj
${pages.map((ls, i) => `${10 + 2 * i} 0 obj <</Type /Page /Parent 2 0 R /Contents ${11 + 2 * i} 0 R /Resources <</Font <</F1 3 0 R>>>>>> endobj
${11 + 2 * i} 0 obj <</Length ${code(ls).length}>> stream
${code(ls)}
endstream endobj`).join("\n")}
%%EOF`, "latin1");
}
