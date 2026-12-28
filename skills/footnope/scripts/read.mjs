// Gets plain text out of Word and PDF files without any library.
// `inflate(bytes, raw)` is handed in, because Node and the browser unpack differently.

const latin = new TextDecoder("latin1");
const utf8 = new TextDecoder("utf-8");
const sign = (n) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "");

export async function textFromFile(bytes, name, inflate) {
  const head = latin.decode(bytes.subarray(0, 1024));
  if (head.includes("%PDF-")) return pdfText(bytes, inflate);
  if (head.startsWith("PK\x03\x04")) return wordText(bytes, inflate);
  if (head.startsWith("\xD0\xCF\x11\xE0")) throw new Error(`${name} is an old Word file (.doc). Save it as .docx or as plain text first.`);
  if (head.startsWith("\xFF\xFE")) return new TextDecoder("utf-16le").decode(bytes);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return new TextDecoder("windows-1252").decode(bytes); }
}

// ---------------------------------------------------------------- Word

async function wordText(bytes, inflate) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("This Word file is damaged.");
  const files = {};
  for (let i = 0, at = v.getUint32(end + 16, true); i < v.getUint16(end + 10, true); i++) {
    const nameLen = v.getUint16(at + 28, true);
    files[utf8.decode(bytes.subarray(at + 46, at + 46 + nameLen))] = { method: v.getUint16(at + 10, true), size: v.getUint32(at + 20, true), at: v.getUint32(at + 42, true) };
    at += 46 + nameLen + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  const open = async (n) => {
    const f = files[n];
    if (!f) return "";
    const from = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true);
    const data = bytes.subarray(from, from + f.size);
    return utf8.decode(f.method === 8 ? await inflate(data, true) : data);
  };
  const xml = await open("word/document.xml");
  if (!xml) throw new Error("This is not a Word document.");
  const plain = (x) => x.replace(/<w:p[ >]/g, "\n\n$&").replace(/<w:tab\/>|<w:tab [^>]*\/>/g, " ").replace(/<w:(?:br|cr)\b[^>]*\/>/g, "\n")
    .replace(/<w:noBreakHyphen\/>/g, "-").replace(/<w:instrText[^>]*>[\s\S]*?<\/w:instrText>/g, "").replace(/<w:delText[^>]*>[\s\S]*?<\/w:delText>/g, "").replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#x([\da-f]+);/gi, (_, h) => sign(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => sign(+d)).replace(/&amp;/g, "&");
  const body = plain(xml);
  // Works that are cited only in footnotes or endnotes.
  const notes = [await open("word/footnotes.xml"), await open("word/endnotes.xml")].map(plain).join("\n\n").trim();
  return notes ? `${body}\n\n${notes}` : body;
}

// ---------------------------------------------------------------- PDF
// Reads the text layer in the order in which the file draws it, which is the
// reading order in nearly all papers, also with two columns.

const GLYPHS = Object.fromEntries("space= |exclam=!|quotedbl=\"|numbersign=#|dollar=$|percent=%|ampersand=&|quotesingle='|quoteright=’|quoteleft=‘|parenleft=(|parenright=)|asterisk=*|plus=+|comma=,|hyphen=-|minus=−|period=.|slash=/|zero=0|one=1|two=2|three=3|four=4|five=5|six=6|seven=7|eight=8|nine=9|colon=:|semicolon=;|less=<|equal==|greater=>|question=?|at=@|bracketleft=[|backslash=\\|bracketright=]|asciicircum=^|underscore=_|grave=`|braceleft={|bar=¦|braceright=}|asciitilde=~|quotedblleft=“|quotedblright=”|quotedblbase=„|quotesinglbase=‚|guillemotleft=«|guillemotright=»|endash=–|emdash=\u2014|bullet=•|ellipsis=…|ff=ff|fi=fi|fl=fl|ffi=ffi|ffl=ffl|dotlessi=ı|germandbls=ß|ae=æ|AE=Æ|oe=œ|OE=Œ|oslash=ø|Oslash=Ø|lslash=ł|Lslash=Ł|aring=å|Aring=Å|eth=ð|thorn=þ|section=§|degree=°|copyright=©|trademark=™|multiply=×|mu=μ|alpha=α|beta=β|gamma=γ|delta=δ|epsilon=ε|kappa=κ|lambda=λ|pi=π|sigma=σ|tau=τ|omega=ω".split("|").map((p) => { const i = p.indexOf("=", 1); return [p.slice(0, i), p.slice(i + 1) === "¦" ? "|" : p.slice(i + 1)]; }));
const MARKS = { acute: "\u0301", grave: "\u0300", circumflex: "\u0302", dieresis: "\u0308", tilde: "\u0303", caron: "\u030C", cedilla: "\u0327", ring: "\u030A", ogonek: "\u0328", breve: "\u0306", dotaccent: "\u0307", hungarumlaut: "\u030B", macron: "\u0304" };
const SPACING = { "\u00B4": "\u0301", "`": "\u0300", "\u02C6": "\u0302", "\u00A8": "\u0308", "\u02DC": "\u0303", "\u02C7": "\u030C", "\u00B8": "\u0327", "\u02DA": "\u030A", "\u02D8": "\u0306", "\u02D9": "\u0307", "\u02DD": "\u030B", "\u00AF": "\u0304" };
function glyph(name) {
  if (GLYPHS[name] !== undefined) return GLYPHS[name];
  if (/^[A-Za-z]$/.test(name)) return name;
  const u = /^(?:uni([\dA-F]{4})|u([\dA-F]{4,6}))/.exec(name);
  if (u) return String.fromCodePoint(parseInt(u[1] ?? u[2], 16));
  const m = /^([A-Za-z])(\w+)$/.exec(name);
  if (m && MARKS[m[2]]) return (m[1] + MARKS[m[2]]).normalize("NFC");
  const alone = Object.entries(MARKS).find(([k]) => k === name);
  if (alone) return Object.entries(SPACING).find(([, v]) => v === alone[1])?.[0] ?? "";
  return name.includes(".") && !name.startsWith(".") ? glyph(name.split(".")[0]) : "";
}
// TeX fonts without a character table.
const TEX = { 11: "ff", 12: "fi", 13: "fl", 14: "ffi", 15: "ffl", 16: "ı", 18: "`", 19: "´", 20: "ˇ", 21: "˘", 22: "¯", 23: "˚", 24: "¸", 25: "ß", 26: "æ", 27: "œ", 28: "ø", 34: "”", 39: "’", 92: "“", 96: "‘", 123: "–", 124: "\u2014", 125: "˝", 126: "˜", 127: "¨", 94: "ˆ" };
const win = new TextDecoder("windows-1252");

class Lexer {
  constructor(s, at = 0) { this.s = s; this.i = at; }
  skip() { for (;;) { const c = this.s[this.i]; if (c === "%") { while (this.i < this.s.length && !"\r\n".includes(this.s[this.i])) this.i++; } else if (c !== undefined && "\0\t\n\f\r ".includes(c)) this.i++; else return; } }
  // Values: numbers, { name }, { str }, arrays, Map for dictionaries, { ref }, { op }
  next() {
    this.skip();
    const s = this.s, c = s[this.i];
    if (c === undefined) return undefined;
    if (c === "/") { const m = /[^\0\t\n\f\r ()<>[\]{}/%]*/y; m.lastIndex = this.i + 1; const n = m.exec(s)[0]; this.i += n.length + 1; return { name: n.replace(/#([\da-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))) }; }
    if (c === "(") return { str: this.string() };
    if (c === "<" && s[this.i + 1] === "<") {
      this.i += 2;
      const d = new Map();
      for (;;) { this.skip(); if (s.startsWith(">>", this.i)) { this.i += 2; return d; } const k = this.next(); if (k === undefined) return d; const v = this.next(); if (k.name !== undefined) d.set(k.name, v); }
    }
    if (c === "<") { const e = s.indexOf(">", this.i); const h = s.slice(this.i + 1, e).replace(/\s/g, ""); this.i = e + 1; let o = ""; for (let k = 0; k < h.length; k += 2) o += String.fromCharCode(parseInt((h[k] + (h[k + 1] ?? "0")), 16)); return { str: o }; }
    if (c === "[") { this.i++; const a = []; for (;;) { this.skip(); if (s[this.i] === "]" || this.i >= s.length) { this.i++; return a; } a.push(this.next()); } }
    const m = /[^\0\t\n\f\r ()<>[\]{}/%]+/y;
    m.lastIndex = this.i;
    const w = m.exec(s)?.[0];
    if (!w) { this.i++; return { op: c }; }
    this.i += w.length;
    if (/^[+-]?(?:\d+\.?\d*|\.\d+)/.test(w)) {
      if (/^\d+$/.test(w)) { const r = /\s+(\d+)\s+R(?![A-Za-z])/y; r.lastIndex = this.i; const q = r.exec(s); if (q) { this.i = r.lastIndex; return { ref: +w }; } }
      return parseFloat(w);
    }
    return { op: w };
  }
  string() {
    const s = this.s; let o = "", depth = 1, i = this.i + 1;
    for (; i < s.length; i++) {
      const c = s[i];
      if (c === "\\") {
        const n = s[++i], oct = /[0-7]{1,3}/y; oct.lastIndex = i; const m = oct.exec(s);
        if (m) { o += String.fromCharCode(parseInt(m[0], 8) & 255); i += m[0].length - 1; }
        else if (n === "\r") { if (s[i + 1] === "\n") i++; }
        else if (n !== "\n") o += { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" }[n] ?? n;
      } else if (c === "(") { depth++; o += c; } else if (c === ")") { if (--depth === 0) break; o += c; } else o += c;
    }
    this.i = i + 1;
    return o;
  }
}

async function pdfText(bytes, inflate) {
  const s = latin.decode(bytes), objects = new Map(), packed = [];
  if (/\/Encrypt\s+\d+\s+\d+\s+R/.test(s)) throw new Error("This PDF is protected. Copy the reference list into a text file instead.");
  const re = /(?:^|[\r\n\s])(\d{1,8})\s+\d{1,5}\s+obj\b/g;
  for (let m; (m = re.exec(s)); ) {
    const lx = new Lexer(s, re.lastIndex), value = lx.next(), o = { value };
    if (value instanceof Map) {
      lx.skip();
      if (s.startsWith("stream", lx.i)) {
        let from = lx.i + 6; if (s[from] === "\r") from++; if (s[from] === "\n") from++;
        const len = value.get("Length");
        let to = typeof len === "number" && /^\s*endstream/.test(s.slice(from + len, from + len + 20)) ? from + len : s.indexOf("endstream", from);
        if (to < 0) to = s.length;
        o.stream = [from, to]; re.lastIndex = to;
        if (value.get("Type")?.name === "ObjStm") packed.push(o);
      }
    }
    objects.set(+m[1], o);
  }
  const get = (v) => { for (let k = 0; v?.ref !== undefined && k < 20; k++) v = objects.get(v.ref)?.value; return v; };
  const objOf = (v) => (v?.ref !== undefined ? objects.get(v.ref) : null);
  const data = async (o) => {
    if (!o?.stream) return "";
    let b = bytes.subarray(...o.stream);
    for (const f of [get(o.value.get("Filter"))].flat().filter(Boolean)) {
      const n = get(f)?.name;
      if (n === "FlateDecode" || n === "Fl") b = await inflate(b, false);
      else if (n === "ASCII85Decode" || n === "A85") b = ascii85(latin.decode(b));
      else if (n === "ASCIIHexDecode" || n === "AHx") b = Uint8Array.from(latin.decode(b).replace(/[^\da-fA-F]/g, "").match(/../g) ?? [], (h) => parseInt(h, 16));
      else return "";
    }
    return latin.decode(b);
  };
  for (const o of packed) {
    const t = await data(o), n = get(o.value.get("N")), first = get(o.value.get("First")), lx = new Lexer(t);
    const index = Array.from({ length: n }, () => [lx.next(), lx.next()]);
    for (const [id, off] of index) if (!objects.has(id)) objects.set(id, { value: new Lexer(t, first + off).next() });
  }

  const pages = [];
  const walk = (v, inherited, depth) => {
    const d = get(v);
    if (!(d instanceof Map) || depth > 40) return;
    const res = d.get("Resources") ?? inherited;
    if (d.has("Kids")) for (const k of get(d.get("Kids")) ?? []) walk(k, res, depth + 1);
    else pages.push({ d, res });
  };
  const root = [...objects.values()].map((o) => o.value).find((d) => d instanceof Map && d.get("Type")?.name === "Catalog");
  if (root) walk(root.get("Pages"), null, 0);
  if (!pages.length) for (const o of objects.values()) if (o.value instanceof Map && o.value.get("Type")?.name === "Page") pages.push({ d: o.value, res: o.value.get("Resources") });

  const fonts = new Map();
  const fontOf = async (ref) => {
    const id = ref?.ref ?? ref;
    if (fonts.has(id)) return fonts.get(id);
    const d = get(ref), f = { wide: d?.get?.("Subtype")?.name === "Type0", map: null, table: {}, widths: {}, dw: 500 };
    fonts.set(id, f);
    if (!(d instanceof Map)) return f;
    const cmap = objOf(d.get("ToUnicode"));
    if (cmap) f.map = readCmap(await data(cmap));
    if (f.wide) {
      const child = get(get(d.get("DescendantFonts"))?.[0]);
      f.dw = get(child?.get("DW")) ?? 1000;
      const w = get(child?.get("W")) ?? [];
      for (let i = 0; i < w.length; ) { const a = get(w[i]), b = get(w[i + 1]); if (Array.isArray(b)) { b.forEach((x, k) => { f.widths[a + k] = get(x); }); i += 2; } else { for (let k = a; k <= b && k - a < 70000; k++) f.widths[k] = get(w[i + 2]); i += 3; } }
    } else {
      const first = get(d.get("FirstChar")) ?? 0;
      (get(d.get("Widths")) ?? []).forEach((x, k) => { f.widths[first + k] = get(x); });
      const enc = get(d.get("Encoding")), base = get(d.get("BaseFont"))?.name ?? "";
      const tex = /(?:^|\+)(?:CM|SF|LM|EU|NimbusRom|MSBM|TeX)/.test(base) && !(enc instanceof Map) && !enc?.name;
      for (let c = 0; c < 256; c++) f.table[c] = tex && TEX[c] !== undefined ? TEX[c] : c < 32 ? "" : win.decode(Uint8Array.of(c));
      if (enc instanceof Map) { let c = 0; for (const x of get(enc.get("Differences")) ?? []) { const g = get(x); if (typeof g === "number") c = g; else if (g?.name !== undefined) f.table[c++] = glyph(g.name); } }
    }
    return f;
  };

  const mul = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
  const run = async (code, resources, ctm, out, depth) => {
    const res = get(resources), fontDict = get(res?.get?.("Font")), xo = get(res?.get?.("XObject"));
    const lx = new Lexer(code), stack = [], saved = [];
    let tm = [1, 0, 0, 1, 0, 0], line = tm, font = null, size = 1, tc = 0, tw = 0, tz = 1, lead = 0;
    const show = (str) => {
      if (!font) return;
      let text = "", adv = 0;
      const step = font.wide ? 2 : 1;
      for (let i = 0; i < str.length; i += step) {
        const c = font.wide ? (str.charCodeAt(i) << 8) | (str.charCodeAt(i + 1) || 0) : str.charCodeAt(i);
        text += font.map?.get(c) ?? (font.wide ? "" : font.table[c] ?? "");
        adv += (((font.widths[c] ?? font.dw) / 1000) * size + tc + (c === 32 && step === 1 ? tw : 0)) * tz;
      }
      const p = mul(tm, ctm), h = Math.hypot(p[2], p[3]) * size, w = adv * Math.hypot(p[0], p[1]);
      if (text && Math.abs(p[1]) < Math.abs(p[0]) + 1e-9) out.push({ x: p[4], y: p[5], w, h: Math.abs(h) || 1, text });
      tm = mul([1, 0, 0, 1, adv, 0], tm);
    };
    for (let v; (v = lx.next()) !== undefined; ) {
      if (v?.op === undefined) { stack.push(v); if (stack.length > 400) stack.splice(0, 200); continue; }
      const a = stack.splice(0), n = (i) => (typeof a[i] === "number" ? a[i] : 0);
      switch (v.op) {
        case "q": saved.push(ctm); break;
        case "Q": ctm = saved.pop() ?? ctm; break;
        case "cm": ctm = mul([n(0), n(1), n(2), n(3), n(4), n(5)], ctm); break;
        case "BT": tm = line = [1, 0, 0, 1, 0, 0]; break;
        case "Tf": { const r = fontDict?.get?.(a[0]?.name); font = r ? await fontOf(r) : null; size = n(1); break; }
        case "Tc": tc = n(0); break;
        case "Tw": tw = n(0); break;
        case "Tz": tz = n(0) / 100; break;
        case "TL": lead = n(0); break;
        case "Td": tm = line = mul([1, 0, 0, 1, n(0), n(1)], line); break;
        case "TD": lead = -n(1); tm = line = mul([1, 0, 0, 1, n(0), n(1)], line); break;
        case "Tm": tm = line = [n(0), n(1), n(2), n(3), n(4), n(5)]; break;
        case "T*": tm = line = mul([1, 0, 0, 1, 0, -lead], line); break;
        case "Tj": show(a[0]?.str ?? ""); break;
        case "'": tm = line = mul([1, 0, 0, 1, 0, -lead], line); show(a[0]?.str ?? ""); break;
        case '"': tw = n(0); tc = n(1); tm = line = mul([1, 0, 0, 1, 0, -lead], line); show(a[2]?.str ?? ""); break;
        case "TJ": for (const x of a[0] ?? []) { if (typeof x === "number") tm = mul([1, 0, 0, 1, (-x / 1000) * size * tz, 0], tm); else if (x?.str !== undefined) show(x.str); } break;
        case "BI": { const e = /\sEI(?=\s)/g; e.lastIndex = lx.i; const m = e.exec(code); lx.i = m ? e.lastIndex : code.length; break; }
        case "Do": { const o = objOf(xo?.get?.(a[0]?.name)); if (o?.value?.get("Subtype")?.name === "Form" && depth < 6) { const mx = (get(o.value.get("Matrix")) ?? [1, 0, 0, 1, 0, 0]).map(get); await run(await data(o), o.value.get("Resources") ?? resources, mul(mx, ctm), out, depth + 1); } break; }
      }
    }
  };

  const text = [];
  let chars = 0;
  for (const { d, res } of pages) {
    const parts = [], c = d.get("Contents");
    const list = Array.isArray(get(c)) ? get(c) : [c];
    let code = "";
    for (const r of list) code += `${await data(objOf(r))}\n`;
    await run(code, res, [1, 0, 0, 1, 0, 0], parts, 0);
    const lines = toLines(parts);
    chars += lines.reduce((k, l) => k + l.text.length, 0);
    text.push(layout(lines));
  }
  if (chars < 40) throw new Error("This PDF has no text in it (a scan, or fonts without a character table). Run text recognition on it, or type the references into a text file.");
  return text.join("\n");
}

function toLines(parts) {
  const lines = [];
  let cur = null;
  for (const p of parts) {
    const same = cur && Math.abs(p.y - cur.y) < Math.max(p.h, cur.h) * 0.55 && p.x > cur.end - cur.h * 1.5 && p.x < cur.end + cur.h * 20;
    if (!same) { if (!p.text.trim()) continue; cur = { x: p.x, y: p.y, h: p.h, end: p.x, text: "" }; lines.push(cur); }
    else if (p.x - cur.end > Math.max(cur.h, 4) * 0.16 && !/\s$/.test(cur.text) && !/^\s/.test(p.text)) cur.text += " ";
    cur.text += p.text;
    cur.end = Math.max(cur.end, p.x + p.w);
  }
  // Accents that TeX draws as separate signs before or after the letter.
  for (const l of lines) l.text = l.text.replace(/([´`ˆ¨˜ˇ˚˘˙˝])\s?([A-Za-zı])/g, (_, a, c) => ((c === "ı" ? "i" : c) + SPACING[a]).normalize("NFC")).replace(/([cCsStT])\s?¸/g, (_, c) => (c + "\u0327").normalize("NFC")).replace(/\s+/g, " ").trim();
  return lines.filter((l) => l.text);
}

// Keeps the indentation inside a column as leading spaces, because a hanging indent shows where a reference starts.
function layout(lines) {
  const out = [];
  for (let i = 0; i < lines.length; ) {
    let j = i + 1;
    while (j < lines.length && lines[j].y < lines[j - 1].y + 1 && Math.abs(lines[j].x - lines[i].x) < 60) j++;
    const col = lines.slice(i, j), left = Math.min(...col.map((l) => l.x));
    for (const l of col) out.push((l.x - left > l.h * 0.6 ? "    " : "") + l.text);
    i = j;
  }
  return out.join("\n");
}

function readCmap(t) {
  const map = new Map();
  const code = (s) => [...s].reduce((n, c) => n * 256 + c.charCodeAt(0), 0);
  const uni = (s) => { let o = ""; for (let i = 0; i + 1 < s.length; i += 2) o += String.fromCharCode((s.charCodeAt(i) << 8) | s.charCodeAt(i + 1)); return o; };
  for (const m of t.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) { const lx = new Lexer(m[1]); for (let a; (a = lx.next()) !== undefined; ) { const b = lx.next(); if (a?.str !== undefined && b?.str !== undefined) map.set(code(a.str), uni(b.str)); } }
  for (const m of t.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    const lx = new Lexer(m[1]);
    for (let a; (a = lx.next()) !== undefined; ) {
      const b = lx.next(), c = lx.next();
      if (a?.str === undefined || b?.str === undefined) continue;
      const from = code(a.str), to = Math.min(code(b.str), from + 65535);
      if (Array.isArray(c)) c.forEach((x, k) => map.set(from + k, uni(x.str ?? "")));
      else if (c?.str !== undefined) { const base = uni(c.str); for (let k = from; k <= to; k++) map.set(k, base.slice(0, -1) + String.fromCharCode(base.charCodeAt(base.length - 1) + k - from)); }
    }
  }
  return map;
}

function ascii85(s) {
  const out = [];
  let n = 0, k = 0;
  for (const c of s.replace(/^<~/, "").split("~>")[0]) {
    if (/\s/.test(c)) continue;
    if (c === "z" && k === 0) { out.push(0, 0, 0, 0); continue; }
    n = n * 85 + c.charCodeAt(0) - 33;
    if (++k === 5) { out.push((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255); n = k = 0; }
  }
  if (k > 1) { for (let i = k; i < 5; i++) n = n * 85 + 84; for (let i = 0; i < k - 1; i++) out.push(Math.floor(n / 256 ** (3 - i)) & 255); }
  return Uint8Array.from(out);
}
