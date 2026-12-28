// Comparing titles, names and journals that were typed by people.

const SPECIAL = { ß: "ss", ø: "o", æ: "ae", œ: "oe", ł: "l", đ: "d", ð: "d", þ: "th", ı: "i",
  α: "alpha", β: "beta", γ: "gamma", δ: "delta", ε: "epsilon", κ: "kappa", λ: "lambda", μ: "mu", µ: "mu", π: "pi", σ: "sigma", τ: "tau", ω: "omega" };

// Signs that steer a terminal or turn the order of letters around. "ESC[2J" would wipe the screen, and a red entry with it.
export const plainSigns = (s) => s.replace(/\r\n?|[\u000B\u000C\u0085\u2028\u2029]/g, "\n").replace(/[\u0000-\u0008\u000E-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g, "");
const sign = (n) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "");

export function decode(s) {
  return plainSigns(String(s ?? "")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n) => sign(+n)).replace(/&nbsp;/g, " "))
    .replace(/\s+/g, " ").trim();
}

export function fold(s) {
  return decode(s).toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "")
    .replace(/[ßøæœłđðþıαβγδεκλμµπστω]/g, (c) => SPECIAL[c]).replace(/['’`´]/g, "");
}

export const words = (s) => fold(s).match(/[\p{L}\p{N}]+/gu) ?? [];

const STOP = new Set("a an the of and or in on for to with from by at as is are its into via using und der die das des den im von zur zum fur et le la les de du dans sur en el los las y del e il di da della o os do em per con une un una ein eine".split(" "));
export const content = (s) => words(s).filter((w) => !STOP.has(w) && (w.length > 1 || /\d/.test(w)));

export function distance(a, b, max = Infinity) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (row[j] < best) best = row[j];
    }
    if (best > max) return max + 1;
    prev = row;
  }
  return prev[b.length];
}

// Same word, allowing for one typing error in a long word (two in a very long one).
export function sameWord(a, b) {
  if (a === b) return true;
  const n = Math.min(a.length, b.length);
  if (n < 5 || /\d/.test(a + b)) return false;
  return distance(a, b, n >= 10 ? 2 : 1) <= (n >= 10 ? 2 : 1);
}

const weight = (w) => (STOP.has(w) ? 0.3 : 1 + Math.min(w.length, 10) / 10);
const total = (ws) => ws.reduce((s, w) => s + weight(w), 0);

// Longest common run of words in the same order, weighted. Returns the weight and the span used in b.
function common(a, b) {
  const n = a.length, m = b.length;
  const t = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    t[i][j] = Math.max(t[i + 1][j], t[i][j + 1], sameWord(a[i], b[j]) ? weight(a[i]) + t[i + 1][j + 1] : 0);
  }
  let i = 0, j = 0, first = -1, last = -1;
  while (i < n && j < m) {
    if (sameWord(a[i], b[j]) && t[i][j] === weight(a[i]) + t[i + 1][j + 1]) { if (first < 0) first = j; last = j; i++; j++; }
    else if (t[i][j] === t[i + 1][j]) i++;
    else j++;
  }
  return { w: t[0][0], first, last };
}

// 0 to 1. Word order counts, small typing errors and missing spaces do not.
export function titleSimilarity(x, y) {
  const a = words(x), b = words(y);
  if (!a.length || !b.length) return 0;
  const byWord = (2 * common(a, b).w) / (total(a) + total(b));
  if (byWord > 0.97) return byWord;
  const p = a.join(""), q = b.join("");
  const longest = Math.max(p.length, q.length);
  const byLetter = 1 - distance(p, q, Math.ceil(longest * 0.15)) / longest;
  return Math.max(byWord, byLetter >= 0.85 ? byLetter : 0);
}

// Two titles that agree apart from a "not", or from an increase that became a decrease, say opposite things.
const NEGATION = new Set("not no non without never nor neither cannot cant isnt arent doesnt dont didnt wasnt werent wont".split(" "));
const OPPOSITE = "increase decrease|increases decreases|increased decreased|increasing decreasing|high low|higher lower|positive negative|more less|improves worsens|safe unsafe|effective ineffective".split("|").map((p) => p.split(" "));
export function contradicts(x, y) {
  const a = words(x), b = words(y);
  if (a.join("") === b.join("")) return false;
  const alone = (p, q) => p.some((w, i) => NEGATION.has(w) && !q.includes(w) && !q.some((v) => sameWord(v, w + p[i + 1])));   // "non-specific", "nonspecific"
  const only = (p, q, w) => p.includes(w) && !q.includes(w);
  return alone(a, b) || alone(b, a) || OPPOSITE.some(([p, q]) => (only(a, b, p) && only(b, a, q)) || (only(a, b, q) && only(b, a, p)));
}

// Letters and signs that services write in many ways: $J/\\psi$, Λb0, La2-xSrxCuO4.
const ELEMENTS = "H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Th U Pu".split(" ").sort((a, b) => b.length - a.length).join("|");
const COMPOUND = new RegExp(`(?<![A-Za-z0-9])(?=[A-Za-z]*\\d)(?=\\w*[a-z])(?:(?:${ELEMENTS})\\d*){2,}(?![A-Za-z0-9])`);   // BaFe2As2, but not CO2 or Sox2
export const hasFormula = (title) => COMPOUND.test(title) || /[$\\^=→←↔±×∼~<>≤≥∞√∑∫∂ℓħ\u2070-\u209F]|\p{Script=Greek}|\b[A-Z]\/\w+\b|\b(?:sqrt|[TGM]eV)\b|\b(?:[A-Z][a-z]?\d+(?:[-+.]\w+)?){2,}/u.test(title);

// Is this title somewhere inside the raw text of the reference? Works without
// knowing the citation style. Returns coverage (0 to 1) and whether the text
// goes on in mid sentence, which means that the cited title is a longer one.
export function findTitle(title, raw) {
  const a = words(title);
  if (!a.length) return { coverage: 0 };
  const text = decode(raw);
  const spots = [];
  const re = /[\p{L}\p{N}][\p{L}\p{N}\p{M}'’`´]*/gu;
  for (let m; (m = re.exec(text)); ) for (const w of words(m[0])) spots.push({ w, start: m.index, end: m.index + m[0].length });
  const all = total(a);
  let best = { coverage: 0 };
  const starts = [];
  for (let i = 0; i < spots.length; i++) if (sameWord(spots[i].w, a[0]) || (a[1] && sameWord(spots[i].w, a[1])) || (a[2] && sameWord(spots[i].w, a[2]))) starts.push(i);
  for (const s of starts) {
    const win = spots.slice(s, s + Math.ceil(a.length * 1.25) + 2);
    const c = common(a, win.map((x) => x.w));
    if (c.first < 0) continue;
    const span = win.slice(c.first, c.last + 1);
    const coverage = Math.min(c.w / all, (c.w / total(span.map((x) => x.w))) * 1.05);
    if (coverage > best.coverage) best = { coverage, start: span[0].start, end: span[span.length - 1].end };
  }
  if (best.coverage < 0.9) {
    // Words glued together or torn apart by a PDF copy.
    const p = a.join(""), q = spots.map((s) => s.w).join("");
    const at = p.length >= 20 ? q.indexOf(p) : -1;
    if (at >= 0) {
      let n = 0, start = -1, end = -1;
      for (const s of spots) { if (n <= at) start = s.start; n += s.w.length; if (n >= at + p.length) { end = s.end; break; } }
      best = { coverage: 1, start, end };
    }
  }
  if (best.coverage >= 0.6) {
    const after = text.slice(best.end), before = text.slice(0, best.start);
    const more = /^[)\]'’"”]*\s+(?!(?:in|vol|pp|and|doi|no|ed|eds|edn|edited|arxiv|available)\b)([\p{Ll}\p{N}][\p{L}\p{N}-]*(?:[\s-]+[\p{L}\p{N}-]+)*)/u.exec(after);
    best.goesOn = more ? words(more[1]).slice(0, 12).length : 0;
    const lead = /(?:^|[.,:;)\]"“”'‘?!]\s*)([^.,:;)\]"“”'‘?!]*)$/u.exec(before);
    best.leadIn = lead ? words(lead[1]).length : 0;
  }
  return best;
}

// Particles are left out, so that "van der Berg" is found as "Berg".
const PARTICLES = new Set("van der den de di da del della dos das du la le von zu zur ter ten el al bin ibn jr sr ii iii iv dr prof st".split(" "));
export function surnameParts(name) {
  const w = words(name);
  const main = w.filter((x) => !PARTICLES.has(x) && x.length > 1);
  return main.length ? main : w;
}

export function hasName(surname, wordList) {
  const parts = surnameParts(surname);
  if (!parts.length) return false;
  if (parts.some((p) => p.length > 2 && wordList.some((w) => sameWord(p, w)))) return true;
  if (parts.every((p) => wordList.includes(p))) return true;
  // Double names written as one word, or the other way round.
  const glued = words(surname).join("");
  return glued.length > 5 && wordList.join("").includes(glued);
}

const ACRONYMS = {
  pnas: "proceedings of the national academy of sciences", jama: "jama journal of the american medical association",
  nejm: "new england journal of medicine", bmj: "bmj", prl: "physical review letters", jacs: "journal of the american chemical society",
};
const SHORT = { j: "journal", int: "international", proc: "proceedings", am: "american", natl: "national", acad: "academy", sci: "science", soc: "society", rev: "review", res: "research", med: "medicine", eng: "england", br: "british", eur: "european", can: "canadian", commun: "communications", nat: "nature", assoc: "association", dept: "department", env: "environmental", mgmt: "management", quart: "quarterly", q: "quarterly", ann: "annals", bull: "bulletin", clin: "clinical", biol: "biology", chem: "chemistry", phys: "physics", psychol: "psychology", surg: "surgery", lett: "letters", appl: "applied", environ: "environmental", mol: "molecular", exp: "experimental", trans: "transactions", mag: "magazine", educ: "education", econ: "economics", stud: "studies", technol: "technology", pharmacol: "pharmacology", physiol: "physiology", neurosci: "neuroscience", genet: "genetics", immunol: "immunology", epidemiol: "epidemiology", radiol: "radiology", oncol: "oncology", pediatr: "pediatrics", neurol: "neurology", psychiatry: "psychiatry", microbiol: "microbiology", ecol: "ecology", geophys: "geophysical", mech: "mechanics", mater: "materials", comput: "computer", syst: "systems", softw: "software", math: "mathematics", stat: "statistics", polit: "political", sociol: "sociology", behav: "behavior", dev: "development", disord: "disorders", dis: "diseases", infect: "infectious", nutr: "nutrition", cardiol: "cardiology", endocrinol: "endocrinology", metab: "metabolism", gastroenterol: "gastroenterology", dermatol: "dermatology", ophthalmol: "ophthalmology", anesth: "anesthesia", crit: "critical", rehabil: "rehabilitation", organ: "organizational", manag: "management", bus: "business", financ: "finance", mark: "marketing" };

const journalWords = (s) => {
  const key = words(s).join("");
  return words(ACRONYMS[key] ?? s).filter((w) => !["the", "of", "and", "in", "for", "de", "a", "on", "et", "la", "fur", "und"].includes(w));
};
// A name of one or two shortened words fits many journals: Ann. Phys., J. Biol.
export const vagueJournal = (s) => !ACRONYMS[words(s).join("")] && words(s).some((w) => SHORT[w]) && journalWords(s).length < 3;
export const spellOut = (s) => (ACRONYMS[words(s).join("")] ?? words(s).map((w) => SHORT[w] ?? w).join(" "));

// "J. Am. Chem. Soc." against "Journal of the American Chemical Society".
export function sameJournal(x, y) {
  const a = journalWords(x), b = journalWords(y);
  if (!a.length || !b.length) return false;
  if (a.join("") === b.join("")) return true;
  const fits = (s, l) => l === s || (s.length >= 1 && l.startsWith(s) && (s.length > 1 || a.length > 1)) || (SHORT[s] && sameWord(SHORT[s], l)) ||
    (s.length >= 3 && s[0] === l[0] && s.length < l.length && isWithin(s, l)) || sameWord(s, l);
  if (a.length !== b.length) return false;
  return a.every((w, i) => (w.length <= b[i].length ? fits(w, b[i]) : fits(b[i], w)));
}
function isWithin(s, l) { let i = 0; for (const c of l) if (c === s[i]) i++; return i === s.length; }
