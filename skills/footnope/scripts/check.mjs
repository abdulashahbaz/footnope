// Decides about one reference. The order of the rules matters:
// calling a real work "not found" is the worst error this program can make, so
// that verdict needs a proof (see `proof` below). Without one the answer is
// "could not check", never a guess.
import { content, contradicts, findTitle, hasFormula, hasName, sameJournal, spellOut, surnameParts, titleSimilarity, vagueJournal, words } from "./match.mjs";
import { language } from "./parse.mjs";

export const FOUND = "found", DETAILS = "details wrong", NOT_FOUND = "not found", UNCHECKED = "could not check";

const main = (t) => t.split(/\s*(?::|\?|\.|–|\u2014| - )\s+/)[0];
const near = (y, years, slack = 1) => years.some((x) => Math.abs(x - y) <= slack);
const firstPage = (p) => /[a-z]?\d+/i.exec(p ?? "")?.[0].toLowerCase();

// Volumes and first pages contradict each other only when both sides have the same kind of number.
// "e1000", "aac4716" and "072001" are article numbers, and 1-12 often counts the pages of one article.
const number = (p) => /\d+/.exec(p ?? "")?.[0].replace(/^0+(?=\d)/, "");
const pageKind = (p) => (/^[a-z]/i.test(p) || number(p).length > 4 ? "article number" : "page");
function comparePlace(ref, rec) {
  const a = number(ref.pages), b = number(rec.pages), v = String(rec.volume ?? "").match(/\d+/g), w = number(ref.volume);
  const page = !a ? "unknown" : Math.abs(a - b) <= 1 || rec.doi?.endsWith(`.${ref.pages}`) ? "ok" : !b || a === "1" || b === "1" || pageKind(ref.pages) !== pageKind(rec.pages) ? "unknown" : "off";
  const volume = !w || !v ? "unknown" : v.includes(w) ? "ok" : [...v, w].some((x) => +x >= 1500) ? "unknown" : "off";
  return { page, volume };
}

const ending = (t) => t.slice(main(t).length);
const otherEnding = (a, b) => content(ending(a)).length >= 2 && content(ending(b)).length >= 2 && titleSimilarity(ending(a), ending(b)) < 0.55;

// "Cash transfers and sleep in cities" is not the work "Cash transfers". A subtitle behind a colon is no such case.
const titleGoesOn = (ref, at, end) => at >= 0 && ref.titleSure && /^\s+\p{Ll}/u.test(ref.raw.slice(end)) && content(ref.raw.slice(end, at + ref.title.length)).length >= 2;

// How does a cited reference compare with one record of a service?
export function compare(ref, rec) {
  const c = { rec, title: 0, problems: [], notes: [] };
  const at = ref.title ? ref.raw.indexOf(ref.title.slice(0, 25)) : -1;
  let spot = null, tooLong = false;
  for (const t of new Set([rec.title, main(rec.title), ...(rec.titles ?? [])])) {
    if (!t || (t !== rec.title && content(t).length < 3 && content(rec.title).length >= 3)) continue;
    let s = 0;
    if (ref.title) {
      s = titleSimilarity(ref.title, t);
      const m = main(ref.title);
      if (s < 0.9 && t === rec.title && m !== ref.title && content(m).length >= 4) s = Math.max(s, titleSimilarity(m, t) >= 0.95 ? 0.93 : 0);
    }
    const f = findTitle(t, ref.raw);
    // Further back than the place where the title was read, it is more likely the book around a chapter.
    if (f.coverage >= 0.92 && at >= 0 && ref.titleSure && f.start - at >= 12) c.elsewhere ||= content(t).length >= 4 && !sameJournal(t, ref.venue ?? "");
    else if (f.coverage >= 0.92) {
      // Same main title, but both go on, and differently: half of the title is wrong.
      if (t === main(rec.title) && t !== rec.title && ref.title && otherEnding(ref.title, rec.title)) { s = Math.min(s, 0.75); tooLong = true; }
      else if (!f.goesOn && !titleGoesOn(ref, at, f.end) && (f.leadIn ?? 0) <= 2) s = Math.max(s, f.coverage);
      else tooLong = true;
      spot = f;
    }
    if (t !== rec.title && s >= 0.8 && ref.title && otherEnding(ref.title, rec.title)) { s = 0.75; tooLong = true; }
    if (s > c.title) c.title = s;
  }
  c.short = content(rec.title).length < 3;

  // Authors. Surnames are looked up in the part of the text before the title.
  const zoneEnd = spot?.start > 8 ? spot.start : at > 8 ? at : ref.raw.length;
  const zone = words(ref.raw.slice(0, zoneEnd)), everywhere = words(ref.raw);
  const people = (rec.authors ?? []).filter((a) => words(a.family).length && !a.group);
  const known = people.map((a) => a.family);
  c.authors = "unknown";
  if (known.length && (ref.authors.length || zone.length)) {
    const inZone = known.map((n) => hasName(n, zone));
    const hits = inZone.filter(Boolean).length;
    const recWords = words(rec.authors.map((a) => `${a.family} ${a.given}`).join(" "));
    const cited = ref.authors.filter((n) => surnameParts(n).join("").length > 1);
    const strangers = cited.filter((n) => !hasName(n, recWords));
    if (!hits && known.some((n) => hasName(n, everywhere)) && !ref.authors.length) c.authors = "ok";
    else if (!hits && cited.length && strangers.length <= cited.length / 2) c.authors = "ok";     // given name and surname swapped in the record
    else if (!hits) c.authors = ref.authors.length ? "none" : "unknown";
    else if (known.length >= 2 && strangers.length >= 2 && strangers.length >= ref.authors.length / 2) c.authors = "strangers";
    else if (known.length >= 2 && strangers.length && cited.length > known.length && (ref.titleSure || c.title >= 0.95)) c.authors = "added";
    else if (!inZone[0] && !hasName(people[0].given, zone)) c.authors = "first";
    else if (known.length >= 2 && ref.authors.length >= 2 && !hasName(ref.authors[0], words(`${people[0].family} ${people[0].given}`)) && hasName(ref.authors[0], recWords)) c.authors = "order";
    else c.authors = "ok";
    c.strangers = strangers;
  }

  const years = rec.years ?? [];
  c.year = !ref.year || !years.length ? "unknown" : near(ref.year, years) || ref.years.some((y) => y !== ref.year && near(y, years, 0) && !new RegExp(`\\b${y}\\b`).test(ref.title ?? "")) ? "ok" : "off";
  c.venue = !ref.venue || !rec.venue?.length ? "unknown" : rec.venue.some((v) => sameJournal(ref.venue, v) || venueOverlap(ref.venue, v)) ? "ok" : "off";
  // Same volume and page. Some records keep the article number only in the DOI: 10.1103/PhysRevD.58.114008
  const page = firstPage(ref.pages);
  c.slot = Boolean(page && ref.volume && rec.volume && ref.volume.replace(/^[a-z]/i, "") === String(rec.volume) && (page === firstPage(rec.pages) || (!rec.pages && page.length > 3 && rec.doi?.endsWith(`.${page}`))));

  Object.assign(c, { page: "unknown", volume: "unknown" }, ref.type === "article" && !rec.preprint && !rec.book ? comparePlace(ref, rec) : {});

  // "The tragedy of the commons" is a fine way to cite a title that goes on for three lines, and the other way round.
  if (c.title < 0.9 && ref.title && ["ok", "order"].includes(c.authors) && c.year === "ok" && (c.venue === "ok" || c.slot)) {
    const cutHere = titleSimilarity(ref.title, main(rec.title)) >= 0.95, cutThere = main(rec.title) === rec.title && titleSimilarity(main(ref.title), rec.title) >= 0.95;
    if (cutHere || cutThere) c.title = 0.95;
  }

  const who = people.length ? `${people[0].family}${people.length > 1 ? " and others" : ""}` : "";
  const journals = ref.type === "article" && !rec.preprint && (/journal/i.test(rec.type ?? "") || rec.source === "Europe PMC");
  const offs = journals ? [c.page, c.volume, c.venue].filter((x) => x === "off").length : 0;
  // A title that is only similar needs a place that fits.
  if (c.title < 0.95 && !c.slot && (offs >= 2 || (offs && ["none", "strangers"].includes(c.authors)))) { c.alike = c.title >= 0.8; c.title = Math.min(c.title, 0.75); }
  const strongTitle = c.title >= 0.9 || (c.title >= 0.8 && c.authors === "ok" && c.year !== "off");
  const bookish = ["book", "chapter", "report", "thesis", "other", "web"].includes(ref.type);
  if (strongTitle && (!c.short || (["ok", "order"].includes(c.authors) && c.year !== "off") || (c.authors !== "none" && c.slot))) {
    if (c.authors === "none") c.problems.push({ kind: "authors", text: `the record names other authors: ${nameList(people)}` });
    if (c.authors === "strangers" || c.authors === "added") c.problems.push({ kind: "authors", text: `${list(c.strangers.slice(0, 3))} ${c.strangers.length > 1 ? "are" : "is"} not among the authors in the record: ${nameList(people)}` });
    // One name that the record does not have can be a slip of the record, so it is told and decides nothing. A record with one author may be short of the others.
    else if (c.strangers?.length && known.length >= 2 && ["ok", "order"].includes(c.authors)) c.told = `${list(c.strangers.slice(0, 3))} ${c.strangers.length > 1 ? "are" : "is"} not among the authors in the record: ${nameList(people)}`;
    if (c.authors === "first") c.problems.push({ kind: "authors", text: `the first author in the record is ${people[0].family}` });
    if (c.authors === "order") c.problems.push({ kind: "authors", text: `the first author in the record is ${people[0].family}, not ${ref.authors[0]}` });
    if (c.year === "off") {
      const text = `the record says ${[...new Set(years)].sort().slice(0, 3).join(" or ")}, the reference says ${ref.year}`;
      // Books come in many editions, and old works get registered again years later in another place.
      const copy = years.every((y) => y > ref.year) && !c.slot && (c.venue === "off" || (c.venue !== "ok" && !/journal|proceedings/i.test(rec.type ?? "")));
      c.copy = copy;
      (rec.book || bookish || copy || /^(?:book|monograph|report|edited|reference)/i.test(rec.type ?? "") ? c.notes : c.problems).push({ kind: "year", text });
    }
    if (journals && c.year !== "off" && !c.copy) {
      const elsewhere = c.venue === "off" && c.page !== "ok" && c.volume !== "ok";
      if (elsewhere) (c.page === "off" || c.volume === "off" ? c.problems : c.notes).push({ kind: "journal", text: `the record says it appeared in ${rec.venue[0]}${rec.volume ? `, volume ${rec.volume}` : ""}${rec.pages ? `, page ${rec.pages}` : ""}` });
      else {
        // Old journals were counted again later, in one series instead of several.
        if (c.volume === "off") (ref.year < 1950 && c.page === "ok" ? c.notes : c.problems).push({ kind: "volume", text: `the record says volume ${rec.volume}, the reference says ${ref.volume}` });
        if (c.page === "off") c.problems.push({ kind: "page", text: `the record says page ${rec.pages}, the reference says ${ref.pages}` });
      }
    }
    if (ref.titleSure && ref.lang === "en") {
      const pairs = [[ref.title, rec.title], [ref.title, main(rec.title)], [main(ref.title), rec.title], [main(ref.title), main(rec.title)]].map((p) => [titleSimilarity(...p), ...p]);
      const pair = pairs[0][0] >= 0.8 ? pairs[0] : pairs.sort((a, b) => b[0] - a[0])[0];
      if (pair[0] >= 0.8 && contradicts(pair[1], pair[2])) c.problems.push({ kind: "title", text: `the record has a title that says something else: “${rec.title}”` });
    }
    // Same title, other people, other year: a namesake and not this work.
    const namesake = c.authors === "none" && (c.year === "off" || bookish || content(rec.title).length < 5) && !c.slot && !(c.year === "ok" && content(rec.title).length >= 6);
    c.kind = namesake && (content(rec.title).length < 6 || bookish) ? "other" : c.problems.length ? "details" : "same";
  } else if ((c.title >= 0.45 || tooLong) && ["ok", "order", "added"].includes(c.authors) && c.year === "ok" && (tooLong || c.venue === "ok" || c.slot)) {
    c.kind = ref.lang !== "en" ? "same" : "details";
    (c.kind === "same" ? c.notes : c.problems).push({ kind: "title", text: `the record by ${who} has another title: “${rec.title}”` });
  } else if (c.slot && c.authors === "ok" && c.year === "ok") {
    // An English title at the right place of a German article is a translation.
    c.kind = ref.lang !== "en" || !ref.title || language(rec.title) !== "en" ? "same" : "details";
    if (ref.title) (c.kind === "same" ? c.notes : c.problems).push({ kind: "title", text: `at this place in the journal the record has the title “${rec.title}”` });
  } else c.kind = "other";
  // Title, authors, journal, volume and page together name one work. A reprint elsewhere may fit the year better, but it is not the one that was cited.
  const place = c.slot && c.venue === "ok" && c.title >= 0.9 && ["ok", "order"].includes(c.authors) ? 60 : 0;
  c.rank = place + (c.kind === "same" ? 100 : c.kind === "details" ? 50 : 0) + c.title * 10 - c.problems.length * 5 - c.notes.length * 2 + (c.venue === "ok" ? 2 : 0) + (c.authors === "ok" ? 2 : 0) + (c.year === "ok" ? 1 : 0);
  return c;
}
const list = (a) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`);
const nameList = (p) => list(p.slice(0, 3).map((a) => a.family)) + (p.length > 3 ? " and others" : "");
function venueOverlap(a, b) {
  const x = content(spellOut(a)), y = content(spellOut(b));
  if (!x.length || !y.length) return false;
  const [s, l] = x.length < y.length ? [x, y] : [y, x];
  return s.filter((w) => l.some((v) => v === w || (w.length > 2 && v.startsWith(w)) || (v.length > 2 && w.startsWith(v)))).length / s.length >= 0.75;
}

const best = (ref, items) => items.map((r) => compare(ref, r)).sort((a, b) => b.rank - a.rank)[0];
const brief = (rec) => ({ title: rec.title, authors: (rec.authors ?? []).slice(0, 6).map((a) => a.family), year: rec.years?.[0] ?? null, venue: rec.venue?.[0] ?? null, url: rec.url, source: rec.source });

export async function checkReference(ref, services, list = []) {
  const pool = [], silent = new Set(), asked = new Set(), notes = [];
  const add = (name, r) => { if (r.off) return []; asked.add(name); if (!r.ok) silent.add(name); pool.push(...r.items); return r.items; };
  const top = () => best(ref, pool);
  // A record without journal, volume and pages cannot vouch for the place that is cited.
  const open = (c) => ref.type === "article" && ref.venue && (ref.volume || ref.pages) && c.venue !== "ok" && !c.slot;
  const conflict = () => pool.map((r) => compare(ref, r)).find((c) => c.kind === "details" && c.title >= 0.95 && ["ok", "order"].includes(c.authors) && c.year === "ok" && c.problems.every((p) => ["journal", "volume", "page"].includes(p.kind)));
  const done = (c) => c?.kind === "same" && !open(c);
  const answer = (verdict, extra) => ({ verdict, ...extra, notes: [...(extra.notes ?? []), ...notes], asked: [...asked], silent: [...silent] });
  const good = (c, more = []) => answer(c.problems.length + more.length ? DETAILS : FOUND, { problems: [...more, ...c.problems], notes: [...c.notes.map((n) => n.text), c.told].filter(Boolean), match: brief(c.rec) });

  // 1. Identifiers are the strongest evidence, for and against.
  let badId = null;   // { text } when a DOI, arXiv number or PMID contradicts the reference
  // Numbers with 10.5555 are given out by the ACM library itself and are registered nowhere.
  if (ref.doi && !/^10\.5555\//.test(ref.doi)) {
    const r = await services.doi(ref.doi);
    asked.add("Crossref"); asked.add("doi.org");
    if (!r.ok) silent.add("doi.org");
    else if (r.item) {
      const c = compare(ref, r.item);
      if (c.kind === "same") return good(c);
      if (c.kind === "details" && c.title >= 0.9) { pool.push(r.item); if (c.authors === "ok" || c.year === "ok") return good(c); }
      if (!ref.title && !ref.authors.length) return good({ ...c, problems: [], notes: [] });
      if (["ok", "order"].includes(c.authors) && c.year === "ok" && (ref.lang !== "en" || c.venue === "ok")) return good({ ...c, problems: ref.lang === "en" ? [{ kind: "title", text: `the DOI leads to a work of these authors with another title: “${r.item.title}”` }] : [], notes: [{ text: `the record has the title “${r.item.title}”` }] });
      badId = { kind: "doi", text: `the DOI ${ref.doi} belongs to another work: “${r.item.title}”${r.item.authors?.[0]?.family ? ` (${r.item.authors[0].family}, ${r.item.years?.[0] ?? "no year"})` : ""}` };
      // In a list that was cut in the wrong place, this DOI may be the one of the neighbour.
      if (list.some((o) => o !== ref && compare(o, r.item).kind === "same")) { badId.stray = true; badId.text += ", which is another entry of this list"; }
    } else if (r.registered) notes.push(`the DOI ${ref.doi} is registered, but its agency gives no details`);
    else badId = { kind: "doi", text: `the DOI ${ref.doi} is not registered anywhere`, unregistered: true };
  }
  if (ref.arxiv && !badId) {
    const r = await services.arxivId(ref.arxiv);
    const items = add("arXiv", r);
    if (r.ok) {
      const c = items[0] && compare(ref, items[0]);
      if (c && c.kind !== "other") { if (c.kind === "same") return good(c); }
      else badId = { kind: "arxiv", text: items[0] ? `arXiv:${ref.arxiv} is another work: “${items[0].title}”` : `arXiv has no paper with the number ${ref.arxiv}` };
    }
  }
  if (ref.pmid && !badId) {
    const r = await services.pmid(ref.pmid);
    const items = add("Europe PMC", r);
    if (r.ok && items[0]) { const c = compare(ref, items[0]); if (c.kind === "same") return good(c); if (c.kind === "other") badId = { kind: "pmid", text: `PMID ${ref.pmid} is another work: “${items[0].title}”` }; }
  }
  const settle = (c) => good(c.kind === "same" && open(c) ? conflict() ?? c : c, badId && !badId.unregistered ? [badId] : badId ? [{ ...badId }] : []);

  if (!ref.title && !ref.authors.length) return answer(UNCHECKED, { reason: "This line could not be read as a reference." });

  // 2. Europe PMC answers fastest, Crossref knows most and copes with every style.
  const title = ref.titleSure || content(ref.title).length >= 4 ? ref.title : "";
  const searchable = content(title).length >= 2;
  const bookish = ["book", "chapter", "other", "report", "thesis"].includes(ref.type) || Boolean(ref.isbn);
  let t;
  if (ref.titleSure && ["article", "preprint"].includes(ref.type) && content(title).length >= 3) {
    add("Europe PMC", await services.europePmc(title));
    t = top();
    if (done(t) && !t.notes.length) return settle(t);
  }
  add("Crossref", await services.crossref(ref.query ?? ref.raw));
  t = top();
  if (done(t) && !t.copy) return settle(t);

  if (searchable) {
    if (bookish) add("Open Library", await services.openLibrary(title, ref.authors[0], ref.isbn));
    if (["conference", "preprint", "other", "thesis", "report", "web"].includes(ref.type) || badId) add("DataCite", await services.datacite(title));
    if (["conference", "preprint"].includes(ref.type)) add("arXiv", await services.arxiv(title));
    if (!asked.has("Europe PMC") && !["book", "law", "web"].includes(ref.type)) add("Europe PMC", await services.europePmc(title));
    t = top();
    // The same text may have appeared in several places. Look for the one that is cited before the place is called wrong.
    if (t && t.title >= 0.9 && (t.kind === "same" ? open(t) : t.problems.some((p) => ["journal", "volume", "page"].includes(p.kind)))) { add("Crossref", await services.crossrefTitle(title, ref.authors[0], 20)); t = top(); }
    if (t?.kind === "same") return settle(t);
  }

  // 3. Does a service cover this journal in this year? Only then is silence a proof.
  let proof = null;
  const doubt = unfit(ref);
  const solid = ref.titleSure && content(ref.title).length >= 4 && ref.lang === "en" && !ref.minor && ref.year && !doubt;
  if (searchable && ref.type === "article" && ref.venue && ref.year && t?.kind !== "details") {
    const cover = await coverage(ref, pool, services);
    asked.add("Crossref");
    if (!cover.ok) silent.add("Crossref");
    else if (!cover.journal) notes.push(`Crossref shows no journal under the name “${ref.venue}”`);
    else if (!cover.enough) notes.push(`Crossref has too few articles of ${cover.journal} around ${ref.year}`);
    else {
      const r = await services.inJournal(cover.issn, `${ref.title} ${ref.authors[0] ?? ""}`, ref.year - 1, ref.year + 1);
      add("Crossref", r);
      t = top();
      if (t?.kind === "same") return settle(t);
      if (r.ok && ref.authors.length && solid) {
        // The same work may stand there under another title, for example in its first language.
        const own = await services.byAuthor(cover.issn, ref.authors[0], ref.year - 1, ref.year + 1);
        add("Crossref", own);
        const there = pool.filter((x) => x.source === "Crossref" && x.issn?.includes(cover.issn));
        const foreign = there.filter((x) => language(x.title) !== "en").length;
        if ((foreign >= there.length / 4 && foreign) || foreignJournal(cover.title)) notes.push(`${cover.journal} also prints articles that are not in English`);
        else if (own.ok) proof = { kind: "journal", text: `Crossref lists ${cover.count.toLocaleString("en-US")} articles that ${cover.journal} published from ${ref.year - 1} to ${ref.year + 1}, and a search among them does not find this one.` };
      }
    }
  }
  if (t?.kind === "details") return settle(t);

  // 4. Before anything turns red, a last look for the title alone, in case the journal or the authors are what is wrong.
  // Also when the title is short or stands behind many authors, where the first search is weak.
  const accuse = (proof || badId) && solid && !silent.size;
  if (accuse || (searchable && !["law", "web"].includes(ref.type) && (content(title).length < 5 || ref.raw.indexOf(title) > 200))) {
    add("Crossref", await services.crossrefTitle(title));
    if (services.openalexKey) add("OpenAlex", await services.openAlex(title));
    t = top();
    if (t?.kind === "same" || t?.kind === "details") return settle(t);
  } else if (services.openalexKey && searchable) { add("OpenAlex", await services.openAlex(title)); t = top(); if (t?.kind === "same" || t?.kind === "details") return settle(t); }

  const twin = pool.find((r) => sameSpot(ref, r)) ?? pool.find((r) => compare(ref, r).alike);
  const closest = twin ? brief(twin) : t && t.title >= 0.4 ? brief(t.rec) : null;
  // A wrong DOI is a reason to look, but people copy the wrong number for real works too. It is no proof without the journal.
  if (badId && proof) proof = { ...proof, text: `${cap(badId.text)}. ${proof.text}` };
  if (twin) return answer(UNCHECKED, { reason: `${badId ? `${cap(badId.text)}. ` : ""}A similar record exists: “${twin.title}”${twin.authors?.[0]?.family ? ` (${twin.authors[0].family}, ${twin.years?.[0] ?? "no year"})` : ""}. It may be the same work, for example in another language. Compare the two.`, closest, problems: badId ? [badId] : [] });
  // A known title stands elsewhere in the entry, so it was probably taken apart wrongly.
  if (pool.some((r) => compare(ref, r).elsewhere)) return answer(UNCHECKED, { reason: "The title could not be read with certainty.", closest, problems: [] });
  if (proof && solid && !silent.size) return answer(NOT_FOUND, { reason: proof.text, proof: proof.kind, closest });
  return answer(UNCHECKED, { reason: `${badId ? `${cap(badId.text)}. ` : ""}${why(ref, silent, services, notes, doubt)}`, closest, problems: badId ? [badId] : [] });
}
// Works that the services may well have under a title that looks different. Never red.
function unfit(ref) {
  if (hasFormula(ref.title)) return "The title has formulas or special signs, which every service writes in its own way.";
  if (ref.type !== "article") return null;
  if (ref.year < 1950) return "Articles from before 1950 are often listed under another title, or in another language.";
  if (ref.year >= new Date().getFullYear()) return "Articles of the running year may not be listed yet.";
  if (foreignJournal(ref.venue ?? "")) return "This journal prints articles in other languages, and the title may be a translation.";
  if (vagueJournal(ref.venue ?? "")) return `The short name “${ref.venue}” fits more than one journal.`;
  return null;
}
const foreignJournal = (name) => NOT_ENGLISH.test(spellOut(name)) || NOT_ENGLISH.test(name) || (language(name) !== "en" && !/^biochimica et biophysica/i.test(name));
const NOT_ENGLISH = /\b(?:zeitschrift|dtsch|deutsche[rs]?|angew(?:andte)?|c\.? ?r\.? acad|naturwissenschaften|annalen|annales|archiv|archives (?:de|des|du)|berichte|jahrb[uü]cher|abhandlungen|sitzungsberichte|mitteilungen|monatshefte|comptes|revue|cahiers|revista|rivista|anales|annali|bollettino|boletín|boletim|nuovo cimento|cuadernos|estudios|estudos|psychologische|physikalische|chemische|medizinische|doklady|izvestiya|zhurnal|uspekhi|acta (?:chirurgica|medica)|tidsskrift|tijdschrift|časopis|dergisi)\b/iu;

// Same year and first page, and the same first author or the same journal. Without a page the author, the journal and the volume must fit.
function sameSpot(ref, rec) {
  const page = number(ref.pages), sameVenue = rec.venue?.some((v) => sameJournal(ref.venue ?? "", v)), author = rec.authors?.[0] && ref.authors[0] && hasName(rec.authors[0].family, words(ref.authors[0]));
  if (!page) return Boolean(author && sameVenue && ref.volume && ref.volume === String(rec.volume) && near(ref.year, rec.years ?? []));
  if (!rec.years?.length || !near(ref.year, rec.years) || !(number(rec.pages) === page || rec.doi?.endsWith(`.${ref.pages}`))) return false;
  return Boolean(author || sameVenue);
}
const cap = (s) => s[0].toUpperCase() + s.slice(1);

// A year counts as covered with this many articles, and with this share of what is usual for the journal.
const LEAST = 20, SHARE = 0.5;

// Finds the journal in Crossref and counts what it has around the cited year.
async function coverage(ref, pool, services) {
  const found = [];
  const follow = async (records) => {
    const issns = [...new Set(records.filter((r) => r.source === "Crossref" && r.issn?.length && r.venue.some((v) => sameJournal(ref.venue, v))).map((r) => r.issn[0]))].slice(0, 2);
    for (const issn of issns) {
      const r = await services.journal(issn);
      if (!r.ok) return false;
      if (r.item) found.push(r.item);
    }
    return true;
  };
  if (!(await follow(pool))) return { ok: false };
  if (!found.length) {
    const r = await services.journals(spellOut(ref.venue));
    if (!r.ok) return { ok: false };
    found.push(...r.items.filter((j) => sameJournal(ref.venue, j.title)));
  }
  if (!found.length) {
    const r = await services.journalArticles(spellOut(ref.venue), ref.year);
    if (!r.ok || !(await follow(r.items))) return { ok: false };
  }
  const sum = (j, a, b) => { let n = 0; for (let y = a; y <= b; y++) n += j.perYear[y] ?? 0; return n; };
  const j = found.sort((a, b) => sum(b, ref.year - 1, ref.year + 1) - sum(a, ref.year - 1, ref.year + 1))[0];
  if (!j?.issn.length) return { ok: true, journal: null };
  const count = sum(j, ref.year - 1, ref.year + 1);
  // Every one of the three years must be there, and not thinner than usual for this journal.
  const window = [];
  for (let y = ref.year - 5; y <= ref.year + 5; y++) if (j.perYear[y]) window.push(j.perYear[y]);
  const usual = window.sort((a, b) => a - b)[Math.floor(window.length / 2)] ?? 0;
  const now = new Date().getFullYear();
  const enough = [ref.year - 1, ref.year, ref.year + 1].every((y) => y >= now || (j.perYear[y] ?? 0) >= Math.max(LEAST, usual * SHARE));
  const cited = words(ref.venue).join("") === words(j.title).join("");
  return { ok: true, journal: cited ? ref.venue : j.title, title: j.title, issn: j.issn[0], count, enough };
}

function why(ref, silent, services, notes, doubt) {
  if (silent.size) return `Not every service answered (${[...silent].map((s) => `${s}: ${services.failed[s] ?? "no answer"}`).join("; ")}). Try again later.`;
  const kind = { book: "This looks like a book. Many books are in no open index", chapter: "This looks like a chapter in a book. Many are in no open index", thesis: "This looks like a thesis. Most are only in the library of the university", web: "This is a web page. Open the link yourself", law: "This looks like a law, a court decision or a patent. Scholarly services do not list them", report: "This looks like a report. Many are in no open index", conference: "This looks like a conference paper. Many proceedings are in no open index", preprint: "This looks like a preprint, but it names no number that could be checked" }[ref.type];
  if (doubt && hasFormula(ref.title)) return doubt;
  if (ref.lang !== "en" && !["web", "law"].includes(ref.type)) return "No service knows it, but works in this language are only partly covered.";
  if (kind) return `${kind}.`;
  if (!ref.title) return "The entry has no title that could be compared, and no record fits its journal, volume and page.";
  if (ref.minor) return "Abstracts, letters, supplements and works in press are often not listed.";
  if (doubt) return doubt;
  const other = notes.find((n) => /not in English$/.test(n));
  if (other) return `No service knows it, but ${other}, and the title may be a translation.`;
  const journal = notes.find((n) => /^Crossref (?:shows no journal|has too few)/.test(n));
  if (journal) return `No service knows it, and ${journal}, so this is no proof.`;
  if (!ref.titleSure) return "The title could not be read with certainty.";
  return "No service knows it, but that proves nothing for this kind of work.";
}

// Checks a list. Several references are in work at once, but every service still gets one request at a time.
export async function checkAll(refs, services, { atOnce = 6, onResult = () => {} } = {}) {
  const results = new Array(refs.length);
  let next = 0;
  const worker = async () => {
    while (next < refs.length) {
      const i = next++;
      try { results[i] = await checkReference(refs[i], services, refs); }
      catch (e) { results[i] = { verdict: UNCHECKED, reason: `This entry could not be handled (${e.message}).`, problems: [], notes: [], asked: [], silent: [] }; }
      onResult(i, results[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(atOnce, refs.length) }, worker));
  return results;
}
