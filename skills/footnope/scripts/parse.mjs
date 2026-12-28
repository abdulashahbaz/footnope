// From any text to a list of references, and from a reference to its parts.
import { decode, plainSigns, words } from "./match.mjs";

const HEADING = /^[\s#*_>\d.]*(references?(?: list| cited)?|(?:selected |annotated )?bibliography|works (?:cited|consulted)|cited works|further reading|sources cited|literature(?: cited)?|sources|cited literature|notes and references|references and notes|literatur(?:verzeichnis)?|quellen(?:verzeichnis)?|références(?: bibliographiques)?|bibliographie|bibliografía|referencias(?: bibliográficas)?|referências(?: bibliográficas)?|bibliografia|riferimenti(?: bibliografici)?|bibliografie|literatura|参考文献|список литературы)[\s:*_#.]*$/iu;
const AFTER = /^[\s#*_\d.]*(appendix|appendices|supplement(?:ary|al)?(?: \w+)?|acknowledge?ments?|figure legends?|figures|tables|about the authors?|author contributions?|funding|anhang|competing interests|conflicts? of interest|annexe?s?)\b[^.]{0,40}$/i;

const CHAPTER = /^[\s#*_]*(?:chapter|kapitel|chapitre|cap[ií]tulo|part|unit|lecture)\s+(?:\d+|[ivxlc]+)\s*(?:[.:–-]\s*\p{L}[^,]*)?$/iu;

const YEAR = /\b(1[5-9]\d\d|20[0-4]\d)[a-z]?\b/;
const UP = "\\p{Lu}";
const NAME = `(?:(?:de|la|van|von|der|den|di|da|del|le|el|al|ter|ten|du|dos|bin|ibn|st\\.?|mc|o['’])[ -]?)*${UP}[\\p{L}'’\\-‐]+(?:[ -]${UP}[\\p{L}'’\\-‐]+){0,2}`;
const INITIALS = `(?:${UP}\\.?[ -]?){1,4}`;
const STARTS = [
  new RegExp(`^${NAME},? ${UP}{1,3}(?:[.,:;]| \\(|$| and | & )`, "u"),           // Smith J, / Smith JA.
  new RegExp(`^${NAME}, (?:${UP}\\.|${UP}[\\p{L}'’\\-]+)`, "u"),                   // Smith, J. / Smith, John
  new RegExp(`^(?:${UP}\\.[ \\-]?(?:${UP}\\.[ \\-]?)*)${NAME}`, "u"),              // J. A. Smith
  new RegExp(`^${UP}[^.()]{2,90}[.,]? \\(?(?:1[5-9]|20)\\d\\d[a-z]?\\)`, "u"),      // World Health Organization (2019)
  /^[-–\u2014_]{2,}[.,]/,                                                               // three dashes: same author again
];
const looksLikeStart = (l) => STARTS.some((r) => r.test(l)) || (PLAIN_START.test(l) && !NOBODY.test(PLAIN_START.exec(l)[0]));
const looksLikeReference = (s) => s.length > 25 && words(s).length >= 5 && (YEAR.test(s) || /10\.\d{4,9}\//.test(s) || /arxiv|\bn\.d\.|in press|forthcoming/i.test(s));

// Running text must never be taken for a reference, because what is taken for one is sent to strangers.
// In 852 entries of the test set nobody uses more than two of these words.
const TELLING = /\b(?:we|our|us|she|he|her|his|him|they|their|I|my|me|you|your|was|were|had|has|have|told|said|found|reported|admitted|this|these|which|who)\b/g;
const PLACE = /\b\d{1,4}(?:\s?\([^)]{1,15}\))?\s?[,:;]\s?(?:pp?\.? ?|article )?[a-z]{0,3}\d{1,6}\s?[-–\u2014]\s?[a-z]?\d+|\b(?:vol|pp)\.? ?\d|\b\d{1,4}\s?\(\d{1,3}\)/i;
// 0 no, 1 perhaps, 2 surely
function looksLikeEntry(s) {
  const telling = (s.replace(/["“][^"”]*["”]/g, "").match(TELLING) ?? []).length;
  if (telling >= 3 || !looksLikeReference(s) && !/https?:\/\/\S/.test(s)) return 0;
  if (/\b10\.\d{4,9}\/|\barxiv\b|\bPMID\b|\bISBN\b/i.test(s) || PLACE.test(s)) return 2;
  if (telling >= 2) return 0;
  if (/^[^()]{2,200}\((?:1[5-9]|20)\d\d[a-z]?(?:, [^)]{3,20})?\)(?:\s*[.,:;]|\s+["“‘[\p{Lu}])/u.test(s)) return 2;
  if (/https?:\/\/\S/.test(s)) return 1;
  if (talks(s)) return 0;
  // Names and then a title, but not "Keller, M. moved to Basel in 2021."
  return +(looksLikeStart(s) && !/^[\s.,:;]*(?:\p{Ll}{2,} |\d{1,3}, )/u.test(s.slice(readAuthors(s).end).replace(/^[\s,.]*(?:and|et al\.?|eds?\.?|in)\b/i, "")));
}

// Words of sentences about people. Behind the title of a work they hardly ever stand, in any of these languages.
const TALK = /(?<![\p{L}'’-])(?:is|was|were|are|been|has|had|have|will|would|she|he|her|his|him|they|their|them|we|our|us|my|me|you|your|who|told|said|asked|ist|war|waren|wurde|wurden|wird|werden|hat|hatte|hatten|haben|sind|ich|wir|uns|unser(?:e[nmrs]?)?|sie|ihr(?:e[nmrs]?)?|sein(?:e[nmrs]?)?|mein(?:e[nmrs]?)?|nicht|est|était|été|sont|avait|ont|nous|je|il|elle|ils|elles|sa|ses|mon|ma|mes|notre|votre|cette|fue|fueron|está|están|ha|han|había|su|sus|mi|nuestr[oa]s?|è|sono|stat[oa]|suo|sua|suoi|mio|mia|nostr[oa]|foi|foram|são|seu|meu|minha|werd|heeft|hij|zij|wij|haar|zijn|ons|onze|niet|jest|był[ao]?|się)(?![\p{L}'’-])/u;
// "He K, Zhang X" and "Ma C" are names, so a small letter must follow.
const SPEAKS = /^["“'(\[]?(?:(?:She|He|They|We|My|Our|I|You|This|These|Please|Note|Sie|Er|Ich|Wir|Mein|Meine|Unser|Unsere|Bitte|Nous|Je|Il|Elle|Mon|Ma|Notre|Ella|Él|Mi|Nuestr[oa])(?= \p{Ll})|(?:Dear|Hello|Hi|Liebe|Lieber|Cher|Chère|Estimad[oa]|Querid[oa])(?= \p{Lu}\p{Ll}|,?$)|(?:Thanks|Thank you|Regards|(?:Kind|Best|Warm) regards|Yours|Sincerely|NOTE|Notes?:|NB|TODO|Notiz|Mit freundlichen|Cordialement|Saludos)(?![\p{L}'’-]))/u;
const unquoted = (s) => s.replace(/["“][^"”]*["”]/g, " ");
const talks = (s) => TALK.test(unquoted(s)) || SPEAKS.test(s);

// What may stand behind the pages, the DOI or the year of an entry: dates, addresses, numbers of catalogues, a publisher. Nothing else is needed, so nothing else is kept.
const MONTH = "(?:jan|feb|m[aä]r|a[pbv]r|ma[iyj]|jui?[nl]|aug|ago|a[oô][uû]t|sep|sept|set|o[ck]t|nov|de[czs]|d[eé]c|ene|abr|gen|mag|giu|lug|ott|dic)\\p{L}{0,7}\\.?";
const META = [
  /^[\s.,:;()[\]\/–\u2014-]+/u,
  /^(?:https?:\/\/|www\.)\S+/i,
  /^(?:doi|hdl|handle)?[\s:]*(?:https?:\/\/\S+|10\.\d{4,9}\/\S+)/i,
  /^(?:pmid|pmcid|pmc|isbn(?:-1[03])?|issn|e-?issn|arxiv|eid|cd|art(?:icle|\.)?|paper|id|no|nr|n|vol|v|pp?|s)\b[.:]?\s*(?:(?:id|no|nr|number)\b[.:]?\s*)?[a-z]{0,4}[\d./xX–\u2014-]+(?:v\d+)?(?:\s*\[[\w.\-]+\])?/i,
  /^(?:(?:1[5-9]|20)\d\d[a-z]?|\d{1,5}(?:st|nd|rd|th)?|[a-z]?\d+\s?[-–\u2014]\s?[a-z]?\d+|e\d+|de(?= \d| \p{L}+ de)|of(?= \d))(?![\p{L}\d])/iu,
  new RegExp(`^${MONTH}(?:\\s?[/–-]\\s?${MONTH})?(?![\\p{L}])`, "iu"),
  /^(?:available|retrieved|accessed|viewed|visited|cited|updated|released|last (?:accessed|checked|visited|updated)|published|epub|e-?pub|disponible|disponível|disponibile|recuperado|consult(?:ado|é|ato)|acess?ado|acesso|abgerufen|zugriff|verfügbar|besucht|geraadpleegd)(?: online| ahead of print)?(?=\s*[:.,;)\]]|\s*$|\s*https?:|\s+(?:from|at|on|in|en|em|el|le|il|am|de|unter|via|\d|https?:|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|\p{L}+ \d))(?:\s+(?:from|at|on|en|em|el|le|il|am|de|unter|via)(?=[\s:]|$))?/iu,
  /^(?:from|at|on|url|doi|link|online|internet|pubmed|crossref|google scholar|medline|cochrane|in press|ahead of print|print|electronic|eds?|hrsg|editors?|erratum|supplement|suppl|abstract|open access|u\.?s\.? patent)(?=\s*[.,:;)\]]|\s*$|\s*https?:)/i,
  /^(?:article |text |paper |abstract )?in (?:english|german|french|spanish|chinese|russian|japanese|portuguese|italian|polish|korean|turkish|persian|hebrew|dutch|czech|danish|swedish|norwegian|finnish|hungarian|ukrainian|romanian|croatian|serbian|greek|arabic)(?=[\s.,;)\]]|$)(?:,? with (?:an )?english (?:abstract|summary))?/i,
];
// The length of the part of a tail that consists of such things.
function metaLength(t) {
  for (let i = 0; ; ) {
    const rest = t.slice(i), m = META.map((r) => r.exec(rest)?.[0].length ?? 0).reduce((a, b) => Math.max(a, b), 0) || imprint(rest);
    if (!m) return i;
    i += m;
  }
}
// "New York: Wiley", "Springer, Berlin", "University of Chicago Press"
function imprint(t) {
  const m = /^(?:\p{Lu}[\p{L}.'’-]*|&|and|of|the|und|et|y|e)(?:(?:\s*[:,]\s*|\s+)(?:\p{Lu}[\p{L}.'’-]*|&|and|of|the|und|et|y|e)(?![\p{L}'’-])){0,8}/u.exec(t)?.[0] ?? "";
  return m && !talks(m) && PUBLISHER.test(m) && /^\s*(?:[.,;:()]|\d|$)/.test(t.slice(m.length)) ? m.length : 0;
}
const onlyMeta = (t) => metaLength(t) >= t.trimEnd().length;
const ADDRESS = /^(?:(?:available (?:at|from|online)|retrieved from|verfügbar unter|disponible en|disponível em|url|doi)[\s:]*)?(?:https?:\/\/\S+|10\.\d{4,9}\/\S+)[\s.]*$/i;
// Pages, a DOI, an address: an entry that has one of them has nothing more to say.
const PAGES = /\b\d{1,4}(?:\s?\([^)]{1,15}\))?\s?[,:;]\s?(?:pp?\.? ?|article )?[a-z]{0,3}\d{1,6}\s?[-–\u2014]\s?[a-z]?\d+|\bpp?\.? ?[a-z]?\d+\s?[-–\u2014]\s?\d+|\bpp\.? ?\d{2,}|\b\d{1,4}\s?\([^)]{1,15}\)\s?[,:]\s?(?:pp?\.? ?)?[a-z]?\d+|https?:\/\/\S+|\b10\.\d{4,9}\/\S+|\barxiv[:.\s]*\d{4}\.\d{4,5}/i;
const FINISHED = /(?:[.\])>”"!?]|\d|https?:\/\/\S+|10\.\d{4,9}\/\S+)$/;
const OPEN = /(?:\b(?:pp?|vol|no|nr|and|of|in|the|a|an|for|on|to|with|by|from|und|der|die|das|de|la|et|y|e|eds?)\.?|[,:;&(\-‐–/]|\b\p{Lu}\.)$/iu;

// Is an entry over before the next line? "ahead" is that line with everything that belongs to it, "gap" says that a blank line stands between.
// When this is wrong, a few words of a real entry stay here. The other mistake would send somebody's private sentence away.
function isOver(sofar, next, ahead, gap) {
  if (ADDRESS.test(next) || (/(?:https?:\/\/|\b10\.\d{4,9}\/)\S*[/.\-_=]$/.test(sofar) && !/\s/.test(next))) return false;
  const finished = FINISHED.test(sofar) && !OPEN.test(sofar), chatter = talks(ahead);
  if (gap) {
    if (OPEN.test(sofar)) return chatter && !/^\p{Ll}/u.test(next);
    if (looksLikeStart(next)) return true;
    if (!finished && /^\p{Ll}/u.test(next)) return chatter && looksLikeReference(sofar) && titleIsOver(sofar);
    return chatter || PAGES.test(sofar) || !(PAGES.test(next) || onlyMeta(next));
  }
  if (OPEN.test(sofar) || /^[\p{Ll}\d]/u.test(next) && !finished) return false;
  if (finished && PAGES.test(sofar)) return !onlyMeta(next) && !onlyMeta(ahead);
  if (!looksLikeReference(sofar) || !titleIsOver(sofar)) return chatter && SPEAKS.test(next);
  return chatter || (/^\p{Lu}/u.test(next) && isClosed(sofar) && (finished || !/^[\p{L}&'’ -]+\.?$/u.test(next)) && !onlyMeta(next) && !PAGES.test(ahead));
}
// Works of institutions have no author's name: "World Health Organization. Obesity, fact sheet 311, June 2016." A note about a person must not pass as one.
const ORIGIN = /\b(?:organi[sz]ations?|institut\w*|universit\w*|college|commission|ministry|council|agency|association|society|foundation|fund|department|bureau|committee|centre|center|federation|united nations|journal|proceedings|proc\.|conf\.|conference|symposium|dissertation|thesis|standards?|report|handbook|encyclop[a-z]*|ed\.|eds\.|vol\.|ministerio|minist[eè]re|bundesamt|bundesministerium|pat\. appl\.?)(?![\p{L}])|\[[JMDC]\]/iu;
// The usual parts of a bibliography, and the letters of the alphabet.
const PART = /^(?:\p{Lu}|.*(?<!\p{L})(?:sources?|books?|articles?|papers?|journals?|literature|publications?|reports?|websites?|web|online|print|theses|chapters?|legislation|references|works|quellen|literatur|bücher|aufsätze|artikel|zeitschriften|livres|ouvrages|fuentes|libros|artículos|fontes|livros|artigos|fonti|libri|articoli|boeken|artikelen|książki|artykuły)(?!\p{L}).*)$/iu;
const TOWN = /[.,;(] ?\p{Lu}[\p{L}.'’-]+(?:,? \p{Lu}[\p{L}.'’-]*){0,3}: ?\p{Lu}[^.:]{2,60}\.?$/u;   // "New York: Harper & Row."
const hasOrigin = (e) => ORIGIN.test(e) || PUBLISHER.test(e);
function isInstitution(e) {
  const stops = (e.match(/[\p{Ll}\d)]\. \p{Lu}/gu) ?? []).length;
  return looksLikeReference(e) && hasOrigin(e) && !talks(e) && !unquoted(e).match(TELLING) && (stops > 1 || (stops > 0 && /(?:[,;.(] ?|\p{Lu}\p{Ll}+ )(?:19|20)\d\d[).]*$/u.test(e)));
}
// "New York: Scribner." or "Springer, 1999." behind the title: nothing more is to come.
function isClosed(s) {
  const r = readParts(s), at = r.title ? r.raw.indexOf(r.title) : -1, rest = at < 0 ? "" : r.raw.slice(at + r.title.length);
  return /(?:[,;:(]\s*(?:\p{L}+\.? ?\d{0,2},? )?(?:19|20)\d\d[a-z]?[)\]]?\.?|(?:19|20)\d\d[a-z]?[)\]]?\.)$/u.test(rest)
    || /(?:^|[.,;(])\s*(?!(?:In|En|Vol)\b)\p{Lu}[\p{L}.'’-]+(?:,? \p{Lu}[\p{L}.'’-]*){0,3}: ?(?:\p{Lu}[\p{L}.'’-]*|&|and|of)(?: (?:\p{Lu}[\p{L}.'’-]*|&|and|of)){0,5}\)?\.?$/u.test(rest)
    || (/[.)]$/.test(rest) && PUBLISHER.test(rest.split(/[.;] /).at(-1)));
}
const titleIsOver = (s) => { const r = readParts(s), at = r.title ? r.raw.indexOf(r.title) : -1; return at >= 0 && words(r.raw.slice(at + r.title.length)).length > 0; };

// When the next word would have fitted on the line with room to spare, somebody ended the paragraph there. That is as good as a blank line.
const widthOf = (lines) => { const w = lines.map((l) => l.trim().length).filter(Boolean).sort((a, b) => a - b); return w[Math.floor(w.length * 0.9)] ?? 0; };
const endsEarly = (line, next, width) => width >= 40 && line.trim().length + /^\S*/.exec(next.trim())[0].length + 1 < width * 0.75;

// Nothing longer is read as one entry. Without this limit a table or a DNA sequence behind the list would cost minutes.
const LONGEST = 4000;

// The lines of one numbered entry: the entry itself, and the paragraphs that only stand behind it.
function takeEntry(lines, left, width = widthOf(lines)) {
  const own = [];
  let gap = false, over = false, rest = [];
  const drop = () => { if (rest.length) left.push(join(rest)); rest = []; };
  lines.forEach((l, i) => {
    if (!l.trim()) { gap = true; drop(); return; }
    if (!over && own.length) over = join(own).length > LONGEST || isOver(join(own), l.trim(), sentenceAt(lines, i), gap || endsEarly(lines[i - 1], l, width));
    (over ? rest : own).push(l);
    gap = false;
  });
  drop();
  return join(own);
}
// The sentence that begins in line i.
function sentenceAt(lines, i) {
  const next = lines.slice(i + 1, i + 6), end = next.findIndex((l) => !l.trim() || looksLikeStart(l.trim()));
  const text = join([lines[i], ...(end < 0 ? next : next.slice(0, end))]), stop = sentenceEnd(text);
  return stop < 0 ? text : text.slice(0, stop + 1);
}

export function cleanText(t) {
  return plainSigns(t.replace(/^\uFEFF/, "")).replace(/\u00AD/g, "").replace(/[\u200B-\u200D\u2060]/g, "")
    .replace(/ﬁ/g, "fi").replace(/ﬂ/g, "fl").replace(/ﬀ/g, "ff").replace(/ﬃ/g, "ffi").replace(/ﬄ/g, "ffl").replace(/[\u00A0\u2000-\u200A\u202F]/g, " ").replace(/\t/g, "    ");
}

// Joins the lines of one reference. A hyphen at the line end is dropped when a small letter follows.
function join(lines) {
  let s = "";
  for (const line of lines) {
    const l = line.trim();
    if (!l) continue;
    if (!s) s = l;
    else if (/https?:\/\/\S*$|10\.\d{4,9}\/\S*$/.test(s) && /[/.\-_=]$/.test(s) && !/\s/.test(l.slice(0, 6))) s += l;
    else if (/\p{Ll}[-‐]$/u.test(s) && /^\p{Ll}/u.test(l)) s = s.slice(0, -1) + l;
    else if (/[-‐–/]$/.test(s)) s += l;
    else s += " " + l;
  }
  return s.replace(/\s+/g, " ").trim();
}

// A book may have one list for each chapter.
function findSections(lines) {
  const heads = lines.flatMap((l, i) => (l.length < 60 && HEADING.test(l) && lines.slice(i + 1, i + 12).some((x) => looksLikeReference(x) || YEAR.test(x)) ? [i] : []));
  return heads.map((at, k) => {
    let end = heads[k + 1] ?? lines.length;
    for (let i = at + 2; i < end; i++) if (lines[i].length < 60 && (AFTER.test(lines[i]) || (k + 1 < heads.length && CHAPTER.test(lines[i]))) && !YEAR.test(lines[i])) { end = i; break; }
    return lines.slice(at + 1, end);
  });
}

const NUMBERS = [/^\s*\[\^?(\d{1,4})\]:?\s*/, /^\s*\((\d{1,4})\)\s+/, /^\s*(\d{1,4})[.)]\s+/, /^\s*(\d{1,4})\s{1,}(?=\p{Lu})/u, /^\s*(\d{1,3})(?=\p{Lu}\p{Ll})/u];

function byNumber(lines, headed, left) {
  for (const re of NUMBERS) {
    let next = null, hits = 0;
    const cuts = [];
    lines.forEach((l, i) => {
      const m = re.exec(l);
      if (!m) return;
      const n = +m[1];
      if (next === null ? n <= 400 && !(n > 31 && lines.length < 5) : n >= next && n <= next + 3) { cuts.push(i); next = n + 1; hits++; }
    });
    // Under a heading a note may stand before the first entry. Elsewhere this would be a stray number in a text.
    const lead = lines.slice(0, cuts[0]).filter((l) => l.trim());
    if (hits < 2 || (lead.length > 3 && !(headed && lead.length <= 15 && +re.exec(lines[cuts[0]])[1] === 1))) continue;
    // Real numbering covers the text. A few stray digits do not.
    const blocks = cuts.map((c, k) => lines.slice(c, cuts[k + 1] ?? lines.length));
    const good = blocks.filter((b) => looksLikeReference(join(b)) || /https?:\/\/\S/.test(join(b))).length;
    if (good < Math.max(1, hits * 0.6)) continue;
    if (lead.length) left.push(join(lead));
    const width = widthOf(lines);
    return blocks.map((b) => takeEntry([b[0].replace(re, ""), ...trimNoise(b.slice(1))], left, width));
  }
  return null;
}

// Page numbers and running heads that a PDF copy leaves between the lines.
const trimNoise = (ls) => ls.filter((l, i) => /[-–,:(/]\s*$/.test(ls[i - 1] ?? "") || !/^\s*(?:page\s*)?\d{1,4}(?:\s*(?:of|\/)\s*\d+)?\s*$/i.test(l));

function byLine(lines, headed) {
  const kept = trimNoise(lines);
  const indents = kept.filter((l) => l.trim()).map((l) => /^ */.exec(l)[0].length);
  const min = Math.min(...indents), hanging = indents.some((n) => n >= min + 2) && indents.filter((n) => n === min).length >= 2;
  const out = [];
  // Some lines are far longer than any page is wide: nobody wrapped this text, so each line is an entry.
  const long = kept.filter((l) => l.trim().length > 130).length;
  if (long >= 2 || (long && kept.length < 4)) {
    let gap = false;
    for (const [i, l] of kept.map((x) => x.trim().replace(/^[-*•▪]\s+/, "")).entries()) {
      if (!l) { gap = true; continue; }
      const tail = /^(?:https?:|doi\b|10\.\d)/i.test(l);
      if (!out.length || looksLikeReference(l) || looksLikeStart(l) || (gap && !tail) || isOver(out.at(-1), l, sentenceAt(kept, i), gap)) out.push(l); else out[out.length - 1] = join([out.at(-1), l]);
      gap = false;
    }
    return out;
  }
  const width = widthOf(kept);
  let cur = [], gap = false;
  const push = () => { if (cur.length) out.push(join(cur)); cur = []; };
  kept.forEach((line, i) => {
    const l = line.trim();
    if (!l) {
      // A blank line ends an entry, unless the entry is obviously unfinished.
      if (cur.length && (!headed || looksLikeReference(join(cur)))) push();
      gap = true;
      return;
    }
    if (cur.length && (join(cur).length > LONGEST || isOver(join(cur), l, sentenceAt(kept, i), gap || endsEarly(kept[i - 1], l, width)))) push();
    gap = false;
    if (/^[-*•▪]\s+/.test(l)) { push(); cur.push(l.replace(/^[-*•▪]\s+/, "")); return; }
    if (!cur.length) { cur.push(l); return; }
    const sofar = join(cur);
    const indent = /^ */.exec(line)[0].length;
    const finished = looksLikeReference(sofar) && /(?:[.\])>”"]|\d|https?:\/\/\S+|10\.\d{4,9}\/\S+)$/.test(sofar) && !/(?:\b(?:pp?|vol|no|and|of|in|the|eds?)\.?|[,:;&]|\b\p{Lu}\.)$/iu.test(sofar);
    // A sentence before or after an entry does not belong to it.
    // An address in front of an entry has a number and no year. A list of authors has neither.
    const before = (looksLikeStart(l) || isInstitution(l)) && !looksLikeEntry(sofar) && !OPEN.test(sofar) && (talks(sofar) || (/[.!?:]$/.test(sofar) && !looksLikeStart(sofar)) || (/\d/.test(sofar) && !YEAR.test(sofar) && !/[.:] /.test(sofar)));
    const after = finished && indent <= min && looksLikeEntry(sofar) && /(?:\d|10\.\d+\/\S+)[.)]?$/.test(sofar) && words(l).length >= 4 && /^\p{Lu}/u.test(l) && !/^(?:https?|doi|pmid|available|accessed|retrieved|epub|e-?pub|in|isbn|url|online)\b/i.test(l);
    if (before || (hanging ? indent === min && looksLikeReference(sofar) : (finished && looksLikeStart(l)) || after)) push();
    cur.push(l);
  });
  push();
  return out;
}

// One long paragraph with [1] ... [2] ... inside.
function inline(lines, left) {
  const full = lines.filter((l) => l.trim());
  if (!full.length || full.length > 40 || !/^\s*\[\d/.test(full[0])) return null;
  const text = lines.join("\n");
  const marks = [...text.matchAll(/(?:^|\s)\[(\d{1,3})\]\s+/g)];
  const cuts = [];
  let next = null;
  for (const m of marks) if (next === null || +m[1] === next) { cuts.push(m); next = +m[1] + 1; }
  if (cuts.length < 2) return null;
  return cuts.map((m, i) => takeEntry(text.slice(m.index + m[0].length, cuts[i + 1]?.index ?? text.length).trim().split("\n"), left));
}

export function splitBibtex(text) {
  const out = [];
  const re = /@(\w+)\s*\{\s*(?:([^,\s]*)\s*,)?/g;
  for (let m; (m = re.exec(text)); ) {
    const kind = m[1].toLowerCase();
    if (["comment", "string", "preamble"].includes(kind)) {
      // Entries inside @comment{...} are switched off, and BibTeX does not read them either.
      let j = text.indexOf("{", m.index) + 1;
      for (let depth = 1; j < text.length && depth; j++) depth += text[j] === "{" ? 1 : text[j] === "}" ? -1 : 0;
      re.lastIndex = j;
      continue;
    }
    const f = {};
    let i = re.lastIndex;
    for (;;) {
      const k = /^[\s,]*([\w-]+)\s*=\s*/.exec(text.slice(i, i + 400));
      if (!k) break;
      i += k[0].length;
      let v = "", c = text[i];
      if (c === "{" || c === '"') {
        let depth = 0, j = i + 1;
        for (; j < text.length; j++) {
          if (text[j] === "\\") { j++; continue; }
          if (text[j] === "{") depth++;
          else if (text[j] === "}") { if (c === "{" && depth === 0) break; depth--; }
          else if (text[j] === '"' && c === '"' && depth === 0) break;
        }
        v = text.slice(i + 1, j); i = j + 1;
      } else { v = /^[^,}\n]*/.exec(text.slice(i))[0]; i += v.length; }
      f[k[1].toLowerCase()] = unTex(v);
    }
    re.lastIndex = i;
    if (f.title || f.doi) out.push({ kind, key: m[2], f });
  }
  return out;
}

const ACCENT = { '"': "\u0308", "'": "\u0301", "`": "\u0300", "^": "\u0302", "~": "\u0303", "=": "\u0304", ".": "\u0307", c: "\u0327", v: "\u030C", H: "\u030B", u: "\u0306", r: "\u030A", k: "\u0328" };
export function unTex(s) {
  return s.replace(/\\(La)?TeX\b\s?(?:\{\})?/g, "$1TeX").replace(/\\(["'`^~=.])\s*\{?\\?([a-zA-Z])\}?/g, (_, a, l) => (l + ACCENT[a]).normalize("NFC"))
    .replace(/\\([cvHurk])\s*(?:\{\\?([a-zA-Z])\}|\s([a-zA-Z]))/g, (_, a, l, l2) => ((l ?? l2) + ACCENT[a]).normalize("NFC"))
    .replace(/\\(ss|o|O|l|L|ae|AE|oe|OE|aa|AA)\b\s*(?:\{\})?/g, (_, x) => ({ ss: "ß", o: "ø", O: "Ø", l: "ł", L: "Ł", ae: "æ", AE: "Æ", oe: "œ", OE: "Œ", aa: "å", AA: "Å" })[x])
    .replace(/\\(?:textit|textbf|emph|textsc|texttt|url|mathrm|text|textrm|href)\b/g, "").replace(/\\([&%$#_{}])/g, "$1").replace(/\\[a-zA-Z]+\s?/g, "")
    .replace(/[{}$]/g, "").replace(/~/g, " ").replace(/---?/g, "–").replace(/\s+/g, " ").trim();
}

function fromBibtex({ kind, key, f }) {
  const authors = (f.author ?? f.editor ?? "").split(/\s+and\s+/i).filter(Boolean);
  const people = authors.filter((a) => !/^others$/i.test(a)).map((a) => (a.includes(",") ? a.split(",")[0] : a.split(/\s+/).at(-1)).trim());
  const venue = f.journal ?? f.journaltitle ?? f.booktitle ?? f.howpublished ?? f.publisher ?? f.school ?? f.institution ?? "";
  const year = f.year ?? (f.date ?? "").slice(0, 4);
  const link = f.doi ? `https://doi.org/${f.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")}` : f.eprint && /^\d{4}\.\d{4,5}/.test(f.eprint) ? `arXiv:${f.eprint}` : f.url ?? "";
  const raw = `${authors.join("; ")} (${year}). ${f.title ?? ""}. ${venue}${f.volume ? ` ${f.volume}` : ""}${f.number ? `(${f.number})` : ""}${f.pages ? `, ${f.pages}` : ""}. ${link}${f.isbn ? ` ISBN ${f.isbn}` : ""}`.replace(/\s+/g, " ").replace(/\. \. /g, ". ").trim();
  const ref = parseReference(raw);
  Object.assign(ref, { key, title: f.title ?? "", titleSure: Boolean(f.title), authors: people, year: +year || null, volume: f.volume, pages: f.pages });
  const byKind = { article: "article", inproceedings: "conference", conference: "conference", proceedings: "book", book: "book", inbook: "chapter", incollection: "chapter", phdthesis: "thesis", mastersthesis: "thesis", thesis: "thesis", techreport: "report", report: "report", online: "web", electronic: "web", manual: "other", unpublished: "other" };
  if (byKind[kind] && ref.type !== "preprint") ref.type = byKind[kind];
  if (kind === "misc" && !ref.arxiv && !ref.doi && ref.type === "article") ref.type = "other";
  if (ref.type === "article" || ref.type === "conference") ref.venue = venue;
  return ref;
}

// The whole way: text in, list of parsed references out.
// Markdown on one line: table rows, and links whose address moves to the end of the entry.
function plainLine(l) {
  if (/^\s*\|.*\|\s*$/.test(l)) l = /^[\s|:-]+$/.test(l) ? "" : l.trim().slice(1, -1).replace(/^\s*(\d{1,3})\.?\s*\|/, "[$1] ").replace(/\s*\|\s*/g, " ");
  const urls = [];
  l = l.replace(/(?<!!)\[([^\]]+)\]\((https?:(?:[^()\s]|\([^()\s]*\))+)\)/g, (_, t, u) => { if (!l.includes(u, l.indexOf(`(${u})`) + u.length)) urls.push(u); return /^https?:/.test(t) ? "" : t; });
  return urls.length ? `${l.trimEnd()} ${urls.join(" ")}` : l;
}

// The result is an array with two more fields. clear: this is a reference list and nothing else, so it may be sent.
// skipped: lines of the list that could not be read as a reference.
export function readReferences(input) {
  const text = cleanText(input);
  if (/@\w+\s*\{[^,]*,\s*[\w-]+\s*=/.test(text)) return Object.assign(splitBibtex(text.replace(/^\s*%.*$/gm, "")).map(fromBibtex), { clear: true, skipped: [] });
  if (/\\bibitem/.test(text)) return fromTex(uncomment(text));
  const lines = text.split("\n").map(plainLine);
  const lists = findSections(lines).map((l) => readList(l, true)).filter((l) => l.entries.length);
  const good = lists.filter((l) => l.entries.length >= l.left.length);
  const used = good.length ? good : lists.length ? [lists.at(-1)] : [readList(lines, false)];
  const refs = used.flatMap((l) => l.entries), entries = refs.map((r) => r.raw);
  const left = used.flatMap((l) => [...l.left, ...l.cut]).filter((e) => words(e).length >= 2);
  // Nothing in a reference list disappears without a word.
  return Object.assign(refs, { clear: good.length > 0 || (!lists.length && !left.length && entries.filter((e) => looksLikeEntry(e) === 2).length * 2 >= entries.length), skipped: lists.length ? left : [], lists: used.length });
}

// Comments of LaTeX. An escaped percent sign and one in an address are none.
const uncomment = (t) => t.replace(/\\begin\{comment\}[^]*?(?:\\end\{comment\}|$)|\\iffalse\b[^]*?(?:\\fi\b|$)/g, "")
  .replace(/(\\(?:url|href|path)\s*\{[^}\n]*\})|(^|[^\\])((?:\\\\)*)%.*$/gm, (_, address, before, slashes) => address ?? before + slashes);
function fromTex(text) {
  const keep = [], [first, ...parts] = text.split(/\\bibitem\s*(?:\[[^\]]*\])?\s*\{[^}]*\}/);
  const left = [unTex(first.split(/\\begin\s*\{thebibliography\}\s*(?:\{[^}]*\})?/)[1] ?? "")];
  for (const part of parts) {
    const lines = part.split(/\\(?:end\s*\{|(?:sub)*section\b|chapter\b|appendix\b)/)[0].replace(/\\newblock/g, " ").replace(/\\par\b/g, "\n\n").split("\n").map((l) => unTex(l));
    const r = parseReference(takeEntry(lines.slice(lines.findIndex((l) => l)), left));
    if (r.remark) left.push(r.remark);
    if (looksLikeReference(r.raw)) keep.push(r); else left.push(r.raw);
  }
  return Object.assign(keep, { clear: true, skipped: left.filter((e) => words(e).length >= 2) });
}

// "My therapist told me to read this: Beck, A. T. (1961). ..." Returns what stands before the entry, and the entry.
function splitLead(e) {
  if (!looksLikeStart(e)) for (const m of e.slice(0, 400).matchAll(/[.:!?]["”)]?\s+(?=\p{Lu})/gu)) {
    const at = m.index + m[0].length, before = e.slice(0, at), rest = e.slice(at);
    if (words(before).length >= 3 && (talks(before) || before.match(TELLING)) && looksLikeStart(rest) && !PAGES.test(before) && looksLikeEntry(rest) === 2) return [before.trim(), rest];
  }
  return ["", e];
}

function readList(lines, headed) {
  const full = lines.filter((l) => l.trim()), cut = [], numbered = byNumber(lines, headed, cut);
  const blocks = numbered ?? inline(lines, cut) ?? byLine(lines, headed);
  // Remarks go first, so that they do not decide what the entry is.
  const own = blocks.map((e) => { if (e.length > (headed ? LONGEST : 1500)) return { raw: e }; const [before, rest] = splitLead(e), r = parseReference(rest); cut.push(before, r.remark ?? ""); return r; });
  const keep = ({ raw: e }) => e.length <= (headed ? LONGEST : 1500) && (looksLikeEntry(e) || (headed && !talks(e) && (isInstitution(e) || (numbered && words(e).length >= 4 && YEAR.test(e) && hasOrigin(e)))));
  // "Interview with patient 7": behind a new heading something else may begin. From there on an entry has to name where it was published.
  let strange = false;
  const kept = new Set(own.filter((r) => { const ok = keep(r) && !(strange && !hasOrigin(r.raw) && !PAGES.test(r.raw) && !TOWN.test(r.raw)); if (headed && !ok && !talks(r.raw) && !PART.test(r.raw) && r.raw.length < 60 && /^\p{Lu}.*[^.,;:]$/u.test(r.raw)) strange = true; return ok; }));
  return { entries: own.filter((r) => kept.has(r)), left: own.filter((r) => !kept.has(r)).map((r) => r.raw), cut: cut.filter(Boolean) };
}

const LANG = {
  en: "the of and in for on with to from by an is are as its between among using",
  de: "der die das und für von im zur zum des den ein eine über bei mit auf",
  fr: "le la les des du et une dans sur pour aux chez par au",
  es: "el los las del y una por para con sobre en la entre",
  pt: "os do da dos das uma em na no para com sobre e",
  it: "il di della delle e nel dei una per con gli del sulla",
  pl: "w z na i do oraz dla przez się", nl: "het een van en voor bij met op de", id: "dan dalam pada untuk dengan terhadap", tr: "ve bir ile için",
};
const LANGWORDS = Object.fromEntries(Object.entries(LANG).map(([k, v]) => [k, new Set(v.split(" "))]));
export function language(title) {
  const letters = title.match(/\p{L}/gu) ?? [];
  if (letters.filter((c) => !/\p{Script=Latin}|\p{Script=Greek}/u.test(c)).length > letters.length * 0.2) return "other";
  const ws = title.toLowerCase().match(/\p{L}+/gu) ?? [];
  const score = Object.fromEntries(Object.entries(LANGWORDS).map(([k, set]) => [k, ws.filter((w) => set.has(w)).length]));
  const [top, n] = Object.entries(score).sort((a, b) => b[1] - a[1])[0];
  if (n > score.en) return top;
  const marks = (title.match(/[äöüßéèêàçñáíóúãõłżźćśąęıåø]/gi) ?? []).length;
  return score.en === 0 && marks >= 2 ? "other" : "en";
}

const REAL_JOURNAL = /proc(?:eedings|\.)?,? (?:of the )?(?:nat(?:iona)?l\.? acad|royal soc|r\.? soc|ieee\b(?! (?:int|conf|comp|\d))|(?:london|edinburgh|cambridge|american|amer\.?) (?:math|phil)|inst(?:itution|\.)? (?:of )?(?:mech|civil)|biol|phys|nutr|geol|zool|aristot)/i;
const CONFERENCE = /\b(?:proceedings of|proc\. |in proceedings|conference|conf\.|symposium|symp\.|workshop|advances in neural information processing|neurips|nips|icml|iclr|cvpr|iccv|eccv|emnlp|naacl|aaai|ijcai|sigkdd|kdd|sigir|sigmod|sigchi|interspeech|icassp|iros|icra|miccai|usenix|lecture notes in|lncs)\b/i;
const PUBLISHER = /\b(?:university press|press\b|verlag|springer(?:-verlag)?|wiley|elsevier|routledge|academic press|mcgraw|palgrave|sage publications|publish(?:er|ers|ing)|birkh[aä]user|pearson|penguin|harper|random house|mit press|crc|editora|editorial|éditions|gallimard|suhrkamp|o'reilly|addison|prentice|lippincott|saunders|mosby|thieme|karger|kluwer|blackwell|free press|basic books|norton)\b/i;

const DOI = /\b(10\.\d{4,9}(?:\.\d+)*\/[^\s"<>“”]+)/i;
function readDoi(s) {
  let m = DOI.exec(s);
  if (!m) return null;
  let doi = m[1];
  // "10.1016/j. cell.2019.05.031": a space that crept in after a dot or slash.
  const rest = s.slice(m.index + m[0].length);
  const more = /^ ([a-z0-9][a-z0-9.\-_/()]*\d[a-z0-9.\-_/()]*)/i.exec(rest);
  if (/[./\-_]$/.test(doi) && more && !YEAR.test(more[1].slice(0, 5))) doi += more[1];
  doi = doi.replace(/(?:https?:.*|&.*)$/i, "").replace(/[.,;:\]'’}*]+$/, "");
  while (/\)$/.test(doi) && (doi.match(/\(/g) ?? []).length < (doi.match(/\)/g) ?? []).length) doi = doi.slice(0, -1);
  return doi.replace(/[.,;:]+$/, "").toLowerCase();
}

const PERSON = [
  new RegExp(`^${NAME}, ?${INITIALS}(?=[,;.&:( ]|$)(?:,? (?:Jr|Sr|II|III)\\.?)?`, "u"),
  new RegExp(`^(?:${UP}\\.[ -]?(?:${UP}\\.[ -]?)*)${NAME}(?:,? (?:Jr|Sr|II|III)\\.?)?`, "u"),
  new RegExp(`^${NAME} (?:${UP}{1,4}|(?:${UP}\\.[ -]?){1,4})(?=[,;.:&( ]|$)(?: (?:Jr|Sr|2nd|3rd))?`, "u"),
];
const FULLNAME_FIRST = new RegExp(`^${NAME}, ${UP}[\\p{L}'’\\-]+(?: ${UP}[\\p{L}.'’\\-]*)*`, "u");
const FULLNAME_NEXT = new RegExp(`^${UP}[\\p{L}'’\\-]+(?: ${UP}\\.?| ${UP}[\\p{L}'’\\-]+)*(?= ?(?:,|\\.|;|and\\b|&|$|\\())`, "u");

// "Diederik P. Kingma and Jimmy Ba. Adam: ..." Lists with full first names, as BibTeX and many computer science papers print them.
const TOKEN = `(?:${UP}[\\p{L}'’‐-]*\\p{Ll}[\\p{L}'’‐-]*|${UP}\\.?(?:-${UP}\\.?)?|(?:van|von|der|den|de|di|da|del|della|la|le|el|al|bin|ibn|dos|du|ter|ten|zu))`;
const PLAIN = `(?:${TOKEN} ){1,4}(?:[a-z]{2,3}[-'’])?${UP}[\\p{L}'’‐-]*\\p{Ll}[\\p{L}'’‐-]*(?:,? (?:Jr|Sr|II|III)\\b\\.?)?`;
const PLAIN_LIST = new RegExp(`^(${PLAIN}(?:, ${PLAIN})*(?:,? (?:and|&) ${PLAIN})?)(,? et al\\.?|,? and others\\.?)?(?=\\.? \\(?(?:1[5-9]|20)\\d\\d|\\. ["“‘]?[\\p{Lu}\\d]|[,.]? ?["“‘]|\\s\\()`, "u");
const PLAIN_START = new RegExp(`^${PLAIN}(?:, | and | & |\\. |,$| and$)`, "u");
// Words that stand in titles and names of institutions, but hardly in names of people.
const NOBODY = /\b(?:The|Of|In|On|For|With|From|And|An?|World|Health|Nations?|National|International|European|American|African|Asian|Global|Institute|University|College|School|Department|Ministry|Bureau|Council|Agency|Cent(?:er|re)|Committee|Commission|Association|Society|Organi[sz]ation|Foundation|Federation|Group|Team|Consortium|Collaboration|Network|Office|Government|Bank|Press|Company|Study|Studies|Survey|Report|Review|Handbook|Introduction|Guide|Manual|Principles|Methods?|Models?|Theory|Analysis|Systems?|Learning|Data|Statistics|Statistical|Science|Sciences|Research|Education|Development|Management|Policy|Law|Economics?|Social|Political|Human|Climate|Change|Disease|Diseases|Cancer|Medicine|Medical|Clinical|Care|Food|Water|Energy|Environment(?:al)?|Journal|Proceedings|Software|Computing|Networks?|Deep|Machine|Artificial|Intelligence|Language|History|Culture|Art|Design|Associates|Publish\w*|Springer|Verlag|Wiley|Elsevier|Cambridge|Oxford|Conference|Symposium|Workshop|Transactions|Letters|Annals|Bulletin|Advances|New|Modern|Advanced|Applied|General)\b/;
function readFullNames(s) {
  const m = PLAIN_LIST.exec(s);
  if (!m || NOBODY.test(m[1])) return null;
  const people = m[1].split(/,? (?:and|&) |, (?!(?:Jr|Sr|II|III)\b)/).map((n) => n.replace(/,? (?:Jr|Sr|II|III)\b\.?$/, "").trim());
  // At least one first name must be written out, or this is one of the usual styles with initials.
  if (!people.some((n) => /^\p{Lu}\p{L}*\p{Ll}/u.test(n)) || people.some((n) => /,/.test(n))) return null;
  return { names: people.map((n) => /(?:^| )((?:(?:van|von|der|den|de|di|da|del|della|la|le|el|al|bin|ibn|dos|du|ter|ten|zu) )*\S+)$/.exec(n)[1]), end: m[0].length, etal: Boolean(m[2]) };
}

// Reads the author list at the start and returns the surnames and where the list ends.
function readAuthors(s) {
  const plain = readFullNames(s);
  if (plain) return plain;
  const names = [];
  let i = 0, etal = false, full = false;
  for (let guard = 0; guard < 80; guard++) {
    const rest = s.slice(i);
    const m = [...PERSON, ...(full ? [FULLNAME_NEXT] : [])].map((r) => r.exec(rest)).filter(Boolean).sort((a, b) => b[0].length - a[0].length)[0] ?? (names.length === 0 ? FULLNAME_FIRST.exec(rest) : null) ?? (full || (names.length === 1 && /(?:and|&) $/.test(s.slice(0, i))) ? FULLNAME_NEXT.exec(rest) : null);
    if (!m || (names.length && m[0].length > 60)) break;
    if (names.length === 0 && FULLNAME_FIRST.test(rest) && !PERSON.some((r) => r.test(rest))) full = true;
    names.push(surnameOf(m[0], full && names.length > 0));
    i += m[0].length;
    const sep = /^(?:\s*(?:\(eds?\.?\)|\((?:hrsg|coord|dir)s?\.?\)|eds?\.),?)?(?:\.?\s*[,;]?\s*(?:&|and\b|und\b|et\b(?! al)|y\b|e\b|en\b|…|\. \. \.|\.{3})\s*|\s*[,;]\s*|\.,\s*)/i.exec(s.slice(i));
    if (!sep) break;
    const after = s.slice(i + sep[0].length);
    if (/^et al/i.test(after)) { i += sep[0].length; break; }
    if (!PERSON.some((r) => r.test(after)) && !(full && FULLNAME_NEXT.test(after)) && !(/and|&/.test(sep[0]) && FULLNAME_NEXT.test(after))) break;
    i += sep[0].length;
  }
  const al = /^[\s,.;]*(?:et\.? al\.?|and others|u\.\s?a\.|and colleagues)/i.exec(s.slice(i));
  if (al) { i += al[0].length; etal = true; }
  const ed = /^[\s,]*\(?(?:eds?|hrsg)\.?\)?/i.exec(s.slice(i));
  if (ed) i += ed[0].length;
  return { names, end: i, etal };
}
function surnameOf(s, firstNameFirst) {
  if (s.includes(",")) return s.split(",")[0].trim();
  const t = s.replace(/,? (?:Jr|Sr|II|III|2nd|3rd)\.?$/, "").trim();
  if (firstNameFirst || /^\p{Lu}\./u.test(t)) return t.replace(/^(?:\p{Lu}\.[ -]?)+/u, "").split(" ").slice(firstNameFirst ? -1 : 0).join(" ");
  return t.replace(/ (?:\p{Lu}\.?[ -]?){1,4}$/u, "").trim();
}

// Ends of sentences, skipping "J. Chem.", "vs.", initials and the like.
function sentenceEnd(s, from = 0) {
  const re = /[.?!](?=["”’']?\s+["“(\[]?[\p{Lu}\d(\[]|["”’']?\s*$)|\.(?=\s+(?:in|https?|doi|arxiv)\b)/giu;
  re.lastIndex = from;
  for (let m; (m = re.exec(s)); ) {
    const last = /(\S+)$/.exec(s.slice(0, m.index))?.[1] ?? "";
    if (m[0] === "." && (/^(?:vs|cf|no|vol|st|dr|mr|mrs|ca|approx|e\.g|i\.e|etc|al|fig|sp|spp|var|subsp|u\.s|u\.k)$/i.test(last) || /^\(?\p{Lu}$/u.test(last))) continue;
    return m.index;
  }
  return -1;
}

export function parseReference(input) {
  const ref = readParts(input), at = remarkAt(ref);
  return at ? Object.assign(readParts(ref.raw.slice(0, at)), { remark: ref.raw.slice(at).trim() }) : ref;
}

// Where does an entry stop and somebody's remark on the same line begin?
function remarkAt(ref) {
  const { raw } = ref, title = ref.title ? raw.indexOf(ref.title) : -1;
  let from = title < 0 ? 0 : title + ref.title.length;
  // Behind the pages or the address only dates, numbers, addresses and a publisher are kept.
  const last = [...raw.slice(from).matchAll(new RegExp(PAGES, "gi"))].reduce((k, m) => (k && !onlyMeta(raw.slice(k, from + m.index)) ? k : from + m.index + m[0].length), 0);
  if (last && (title >= 0 || looksLikeReference(raw.slice(0, last)))) { const k = last + metaLength(raw.slice(last)); return /[\p{L}\d]/u.test(raw.slice(k)) ? raw.slice(0, k).replace(/[\s(\[,;:/–-]+$/, "").length : 0; }
  if (title < 0) return 0;
  for (let b; (b = sentenceEnd(raw, from)) >= 0; from = b + 1) {
    const head = raw.slice(0, b + 1), tail = raw.slice(b + 1), next = tail.trimStart();
    if (!/[\p{L}\d]/u.test(next) || !looksLikeReference(head)) continue;
    const stop = sentenceEnd(next), sentence = stop < 0 ? next : next.slice(0, stop + 1);
    const over = b > title + ref.title.length && isClosed(head) && !PAGES.test(next);
    if (talks(sentence)) return b + 1;
    const k = raw.length - next.length + metaLength(next);
    if (over && /[\p{L}\d]/u.test(raw.slice(k))) return raw.slice(0, k).replace(/[\s(\[,;:/–-]+$/, "").length;
  }
  return 0;
}

function readParts(input) {
  const raw = decode(input).replace(/^\s*(?:\[\^?\d{1,4}\]:?|\[[A-Za-z+]{1,12}\d{2,4}[a-z]?\]|\(\d{1,4}\)|\d{1,3}[.)])\s+/, "").replace(/[*_]{1,2}([^*_]+)[*_]{1,2}/g, "$1").trim();
  const ref = { raw };
  ref.doi = readDoi(raw);
  ref.arxiv = (/arxiv(?:\.org\/(?:abs|pdf)\/|[:.\s]*(?:preprint)?[\s:]*(?:arxiv[:.\s]*)?)(\d{4}\.\d{4,5}|[a-z-]+(?:\.[A-Z]{2})?\/\d{7})/i.exec(raw) ?? [])[1] ?? null;
  if (ref.doi?.startsWith("10.48550/arxiv.")) { ref.arxiv ??= ref.doi.slice(15); }
  ref.pmid = (/\bPMID:?\s*(\d{4,8})\b/i.exec(raw) ?? [])[1] ?? null;
  ref.isbn = (/\bISBN(?:-1[03])?:?\s*([\d\-– ]{9,16}[\dXx])/i.exec(raw) ?? [])[1]?.replace(/[^\dXx]/g, "") ?? null;
  ref.url = (/https?:\/\/[^\s<>"]+/i.exec(raw) ?? [])[0]?.replace(/[.,;)\]]+$/, "") ?? null;
  if (ref.url && /doi\.org\//i.test(ref.url)) ref.url = null;

  // Text without links and access dates, for everything that follows.
  const s = raw.replace(/\b(?:doi|https?|www)\b[:.]?\s*\S*(?:10\.\d{4,9}\/\S+)?/gi, " ").replace(DOI, " ").replace(/\b(?:retrieved|accessed|zugriff|consulté|cited|last checked|visited)(?: on)?[^.;)\]]*?\b20\d\d\b(?:,? from)?[^\s]*/gi, " ")
    .replace(/\b(?:acesso em|acess?ado em|acedido em|consultado (?:el|en|em)|consulté le|abgerufen am|zugriff am|zuletzt|besucht am|consultato il|fecha de consulta)\b.{0,30}?\b20\d\d\b\.?/gi, " ").replace(/\b(?:disponível em|disponible en|available (?:at|from)|verfügbar unter):?(?=\s|$)/gi, " ").replace(/,?\s*\[?s\. ?[ln]\.\]?(?=[\s,.;:])/gi, "").replace(/\s+/g, " ").trim();

  const { names, end, etal } = readAuthors(s);
  ref.authors = names;
  ref.etal = etal;

  // Year: the one in brackets wins, then the one before a semicolon, then the last lonely one.
  const all = [...s.matchAll(/(?<![\d\-–/:])\b(1[5-9]\d\d|20[0-4]\d)([a-z])?\b(?![-–]\d{2,}|\d|:\d)/g)];
  const mark = (m) => {
    const before = s.slice(Math.max(0, m.index - 14), m.index), after = s.slice(m.index + m[0].length, m.index + m[0].length + 3);
    return (/\($/.test(before) && /^[),]/.test(after) ? 6 : 0) + (/^\s?;/.test(after) ? 5 : 0) + (/^[.,)]/.test(after) || !after ? 2 : 0) + (/(?:[.,(]|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*\.?,? ?$/i.test(before) ? 2 : 0) - (/(?:pp?\.? ?|\d[-–] ?|:|vol\.? ?|no\.? ?)$/i.test(before) ? 5 : 0) - (/^ ?[:(]\d/.test(after) ? 3 : 0);
  };
  const ranked = all.map((m) => ({ y: +m[1], at: m.index, len: m[0].length, k: mark(m) })).sort((a, b) => b.k - a.k || b.at - a.at);
  ref.year = ranked[0]?.y ?? null;
  ref.years = [...new Set(ranked.filter((r, i) => !i || r.k >= 2).map((r) => r.y))];   // "Space 2004 Conference" is a name and not a date

  // Physics style without a title: "A.V. Radyushkin, Phys. Rev. D 58, 114008 (1998)".
  const bare = names.length && /^[\s,.:]*((?:\p{Lu}[\p{L}.&]*(?: |(?=[\s,\d]))){1,7}?)\s*,?\s*(?:vol\.? ?)?([A-H]?\d{1,4})(?:\s?\([\d-]+\))?\s*,\s*(?:pp?\.? ?)?([A-Z]?\d{1,7})(?:\s?[-–]\s?\w+)?\s*,?\s*\((1[5-9]\d\d|20\d\d)\)/u.exec(s.slice(end));
  if (bare) return Object.assign(ref, { title: "", titleSure: false, venue: bare[1].trim(), volume: bare[2], pages: bare[3], year: +bare[4], type: "article", lang: "en" });

  // Title: quoted, or after the bracketed year, or the sentence after the authors.
  let title = "", rest = "", sure = false;
  const q = /(?:^|[\s,.(])["“„«]\s?(.{12,400}?)[,.?!]?\s?["”“»](?=[\s,.;:]|$)/u.exec(s) ?? /(?:^|[\s,.])[‘'](\p{Lu}.{15,400}?)[,.?!]?['’](?=[\s,.;]\s?|$)(?! \p{Ll})/u.exec(s);
  const y = ranked.find((r) => r.k >= 2 && r.at >= end - 2 && r.at < s.length * 0.62 && !/^\s*[;,]\s*\d|^\):? ?\d/.test(s.slice(r.at + r.len)) && r.at - end < 130 && words(s.slice(end, r.at)).length <= (names.length ? 6 : 16));
  if (q && words(q[1]).length >= 2) {
    title = q[1]; rest = s.slice(q.index + q[0].length); sure = true;
  } else {
    let from = end;
    if (y && words(s.slice(y.at)).length > 2) { const close = /^[a-z]?[^)\s]{0,3}(?:,? [\p{L}]+\.? ?\d{0,2}(?:[-–]\d+)?)?\)?/u.exec(s.slice(y.at + 4)); from = y.at + 4 + (s[y.at - 1] === "(" ? close[0].length : 0); sure = names.length > 0 || s[y.at - 1] === "("; }
    const tail = s.slice(from).replace(/^[\s.,:;)\]]+/, "").replace(/^\((?:n\. ?d\.?|in press|forthcoming|submitted|accepted|no date)[^)]*\)[\s.,:]*/i, "");
    const stop = sentenceEnd(tail);
    // Elsevier and physics style: only commas between title and journal.
    const comma = names.length && /^[^.?!]{15,300}?, (?=(?:\p{Lu}\p{L}*(?:\. ?| |(?=[\d(]))){1,9}(?:\d|\(|vol))/u.exec(tail);
    if (comma && (stop < 0 || comma[0].length - 2 < stop || tail.slice(0, stop).length > 240)) { title = tail.slice(0, comma[0].length - 2); rest = tail.slice(comma[0].length); sure = sure || names.length > 0; }
    else if (stop > 0) {
      // "More coffee, less crime? The relationship between ...": the title goes on after the question.
      const second = "?!".includes(tail[stop]) ? sentenceEnd(tail, stop + 1) : -1;
      const cut = second > 0 && !/\d/.test(tail.slice(stop, stop + 25)) && /\d/.test(tail.slice(second)) ? second : stop;
      title = tail.slice(0, cut + (tail[cut] === "?" ? 1 : 0)); rest = tail.slice(cut + 1); sure = sure || names.length > 0;
    }
    else { title = tail; }
  }
  // "Cement chemistry, Thomas Telford": nothing follows, so the last part is the publisher.
  const comma = title.lastIndexOf(", "), tail = title.slice(comma + 2);
  const pub = !/\w/.test(rest) && comma > 0 && tail.length < 100 && /\p{L}{3}.*\s./u.test(title.slice(0, comma)) && /^(?:\p{Lu}[\p{L}.&'’-]*(?:\s|\.?$)){1,5}$/u.test(tail) && [title, title.slice(0, comma), tail.replace(/\.$/, "")];
  if (pub && names.length) { title = pub[1]; rest = `${pub[2]}. `; }
  title = title.replace(/\s*\[(?:internet|online|preprint|in [a-z]+|electronic version|abstract|phd|doctoral)[^\]]*\]\s*$/i, "").replace(/^[\s.,:;]+|[\s.,:;]+$/g, "").trim();
  ref.title = title;
  // A "title" that reads like a list of people was cut at the wrong place.
  const people = new RegExp(`^(?:${PLAIN}|${NAME},? ${INITIALS})(?:, (?:${PLAIN}|${NAME},? ${INITIALS}))*,? (?:and|&) (?:${PLAIN}|${NAME},? ${INITIALS})$`, "u").test(title) && !NOBODY.test(title);
  ref.titleSure = sure && !people && words(title).length >= 3 && words(title).length <= 45;
  rest = rest.replace(/^[\s.,;:”"]+/, "");

  const spelled = /\bv(?:ol(?:ume)?)?\.?\s*(\d{1,4})(?:,? (?:no|n|issue|iss)\.? ?(\d+))?(?:.{0,30}?\bpp?\.? ?([a-z]?\d+(?:\s?[-–\u2014]\s?[a-z]?\d+)?))?/i.exec(rest);
  const v = spelled ?? /\b(\d{1,4})\s?\((?:issue |no\.? ?|suppl\.? ?)?(?!(?:1[5-9]|20)\d\d\))([\w\-–/ .]{1,14})\)\s*[:,]?\s*(?:pp?\.? ?|article )?([a-z]?\d+(?:\s?[-–\u2014]\s?[a-z]?\d+)?)?/i.exec(rest) ?? /(?:^|[\s,;.])(?!(?:1[5-9]|20)\d\d\b)(\d{1,4})()\s?[:,]\s?(?:pp?\.? ?)?([a-z]?\d+(?:\s?[-–\u2014]\s?[a-z]?\d+)?)/i.exec(rest);
  if (v) { ref.volume = v[1]; ref.issue = v[2] || undefined; ref.pages = v[3]?.replace(/\s/g, "").replace(/[–\u2014]/g, "-"); }
  if (ref.pages === String(ref.year) && raw.split(ref.pages).length === 2) ref.pages = undefined;   // "Frontiers in Plant Science, 7, 2016"
  ref.pages ??= /\b(?:art(?:icle)?\.?|paper) ?(?:no\.?|number|id)? ?([a-z]{0,3}\d{2,})\b/i.exec(rest)?.[1];
  ref.query = raw.replace(/https?:\/\/\S+/g, " ").replace(/\b10\.\d{4,9}\/\S+/g, " ").trim();
  ref.venue = venueOf(rest, v);
  ref.type = typeOf(ref, s, rest);
  ref.lang = language(title || s);
  if (/\[(?:in|article in|german|french|spanish|chinese|russian|japanese|portuguese|italian|polish|korean|turkish)\b[^\]]*\]|\((?:in|article in) (?:german|french|spanish|chinese|russian|japanese|portuguese|italian|polish|korean|turkish|persian|hebrew)\b/i.test(raw) || /^\[[^\]]{15,}\]/.test(title)) ref.lang = "other";
  return ref;
}

function venueOf(rest, v) {
  let t = rest.replace(/^in:?\s+/i, "");
  const cut = [v ? t.indexOf(v[0].trim()) : -1, t.search(/[,.]?\s*(?:\bvol(?:ume)?\b|\bv\. ?\d|\bpp?\.|\(?\b(?:1[5-9]|20)\d\d\b|\bno\. ?\d|\bdoi\b|\bpmid\b|\d)/i)].filter((n) => n > 0);
  if (cut.length) t = t.slice(0, Math.min(...cut));
  return t.replace(/\s*\((?:\w+\.?|online|print)?\)?\s*$/i, "").replace(/^[\s.,;:]+|[\s,;:(]+$/g, "").replace(/\s*\[internet\]\.?$/i, "").slice(0, 160);
}

function typeOf(ref, s, rest) {
  const paged = ref.volume && (ref.pages || ref.issue);
  if (/\bU\.? ?S\.? [Pp]at(?:ent|\.)|\b(?:European|German|Japanese|Chinese|Korean|International|World) [Pp]atent\b|\b[Pp]atent (?:[Nn]o|[Aa]pplication|[A-Z]{0,2} ?\d)/.test(s)) return "law";
  if (/\b(?:thesis|dissertation|diss\.|ph\.?\s?d\.?,|doktorarbeit|masterarbeit|habilitation|tesis|th[eè]se de|tese de)\b/i.test(s) && !paged) return "thesis";
  if (/\bv\.? [A-Z][a-z]+.*\b\d+ (?:U\.?\s?S\.?|F\.|S\. ?Ct)|\bU\.S\.C\b|§|\bBGBl?\b|\bEuropean (?:Parliament|Commission|Union)\b|\b(?:Directive|Regulation) (?:\(E[UC]\)|\d)|\b[Pp]atent\b|\bPublic Law\b|\bAct (?:of )?\d{4}\b/.test(s) && !paged) return "law";
  if (ref.arxiv || /\b(?:arxiv|biorxiv|medrxiv|chemrxiv|psyarxiv|osf preprints|research square|ssrn)\b/i.test(s)) return "preprint";
  if (/\b(?:abstract|suppl(?:ement)?\.?|poster|letter to the editor)\b/i.test(rest) && !ref.doi) ref.minor = true;
  if (/[[(](?:meeting |conference |poster )?(?:abstract|poster|letter|comment|editorial|review|erratum)[^\])]{0,30}[\])]/i.test(ref.raw)) ref.minor = true;
  if (/\b(?:in press|forthcoming|ahead of print|advance online|submitted (?:to|for))\b/i.test(s)) ref.minor = true;
  if (REAL_JOURNAL.test(rest)) return "article";
  if (CONFERENCE.test(rest) || CONFERENCE.test(ref.venue ?? "")) return "conference";
  if (/\b(?:in|en):? .{3,120}(?:\(eds?\.?\)|\beds?\.|\bedited by\b|\bhrsg\b)/i.test(s) || /\(pp?\. ?\d/.test(rest)) return "chapter";
  if (/\b(?:techn?(?:ical|\.)? rep(?:ort|\.)?|working paper|discussion paper|white paper|world health organi[sz]ation|who press|\bISO\b ?\/?\w* ?\d|\bRFC ?\d|bericht|rapport|informe|report no)\b/i.test(s) && !paged) return "report";
  if (paged) return "article";
  if (PUBLISHER.test(rest) || ref.isbn || /\b(?:\d(?:st|nd|rd|th) ed(?:ition|n)?\b|\bedn?\.?\)|auflage|: [A-Z][\p{L} &]+,? \(?(?:1[5-9]|20)\d\d)/iu.test(rest)) return "book";
  if (ref.url || /\[(?:internet|online)\]|available (?:at|from|online)|retrieved from|accessed/i.test(ref.raw)) return "web";
  if (ref.volume) return "article";
  return ref.doi ? "article" : "other";
}
