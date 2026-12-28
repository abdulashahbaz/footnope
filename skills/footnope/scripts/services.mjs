// The public services, one polite queue for each. No key, no e-mail address.
//
// Every call returns { ok: true, items } or { ok: false }. "No such work" and
// "the service did not answer" must never be mixed up, so nothing here turns an
// error into an empty list.
import { content, decode, plainSigns, words } from "./match.mjs";

export const CLIENT = "footnope/1.0 (checks reference lists; open source command line tool)";
const enc = encodeURIComponent;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Every text of an answer without control characters.
const tidy = (x) => (typeof x === "string" ? plainSigns(x) : Array.isArray(x) ? x.map(tidy) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, tidy(v)])) : x);
// A login page of a hotel or an error page also comes with status 200. It is neither believed nor kept.
const fits = (form, data) => { try { return data === null || Boolean(form(data)); } catch { return false; } };

class Queue {
  constructor(name, gap, timeout = 45000) { Object.assign(this, { name, gap, timeout, last: Promise.resolve(), ready: 0, failures: 0, calls: 0, ms: 0 }); }
  add(job) {
    const run = this.last.then(async () => {
      const wait = this.ready - Date.now();
      if (wait > 0) await sleep(wait);
      const start = Date.now();
      try { return await job(); } finally { this.calls++; this.ms += Date.now() - start; this.ready = Math.max(this.ready, Date.now() + this.gap); }
    });
    this.last = run.catch(() => {});
    return run;
  }
}

export class Services {
  // cache: { get(key), set(key, value) }. mailto and openalexKey belong to the person who runs the tool and are off by default.
  constructor({ cache, mailto, openalexKey, offline = false, browser = false, fetch: f = globalThis.fetch, disable = [], pause = 1500 } = {}) {
    Object.assign(this, { cache, mailto, openalexKey, offline, browser, pause, fetch: (...a) => f(...a), disable: new Set(disable) });
    this.queues = {
      Crossref: new Queue("Crossref", mailto ? 350 : 1000),   // 1 query a second without an address, 3 with one
      DataCite: new Queue("DataCite", 700),                     // 500 in 5 minutes
      "Europe PMC": new Queue("Europe PMC", 300),
      arXiv: new Queue("arXiv", 3000),                          // 1 every 3 seconds
      "Open Library": new Queue("Open Library", 1100),
      OpenAlex: new Queue("OpenAlex", 200),                     // only asked with a key: free searches are refused under load
      "doi.org": new Queue("doi.org", 300),
    };
    this.asked = new Set();
    this.failed = {};
  }

  async get(service, url, { accept = "application/json", text = false, missing = false, form = () => true } = {}) {
    if (this.disable.has(service)) return { ok: false, off: true };
    const key = url.replace(/[?&](?:mailto|api_key)=[^&]*/g, "");
    const hit = await this.cache?.get(key);
    if (hit !== undefined && fits(form, hit)) { this.asked.add(service); return { ok: true, data: tidy(hit) }; }
    if (this.offline) return { ok: false };
    const q = this.queues[service];
    return q.add(async () => {
      if (q.failures >= 3) return { ok: false };              // it is down, stop knocking
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const headers = { accept };
          if (!this.browser) headers["user-agent"] = CLIENT + (this.mailto && service === "Crossref" ? ` mailto:${this.mailto}` : "");
          const r = await this.fetch(url, { headers, signal: AbortSignal.timeout(q.timeout) });
          const page = /text\/html/i.test(r.headers.get("content-type") ?? "");
          if ((r.ok || (missing && r.status === 404)) && page) { this.failed[service] = "sent a web page instead of an answer"; break; }
          if (r.ok || (missing && r.status === 404)) {
            const data = r.status === 404 ? null : tidy(text ? await r.text() : await r.json());
            if (!fits(form, data)) { this.failed[service] = "sent something unreadable"; break; }
            q.failures = 0;
            this.asked.add(service);
            await this.cache?.set(key, data);
            return { ok: true, data };
          }
          this.failed[service] = `answered with status ${r.status}`;
          if (![429, 500, 502, 503, 504].includes(r.status)) return { ok: false };
          const after = Math.min(+r.headers.get("retry-after") || 0, 30) * 1000;
          await sleep(Math.max(after, this.pause * 2 ** attempt));
        } catch (e) {
          this.failed[service] = e?.name === "TimeoutError" ? "did not answer in time" : "could not be reached";
          if (attempt < 2) await sleep(this.pause * 2 ** attempt);
        }
      }
      q.failures++;
      return { ok: false };
    });
  }

  async list(service, url, read, opts) {
    const r = await this.get(service, url, { form: (d) => read(d), ...opts });
    if (!r.ok) return { ok: false, items: [], off: r.off };
    try { return { ok: true, items: read(r.data).filter((x) => x.title) }; } catch { this.failed[service] = "sent something unreadable"; return { ok: false, items: [] }; }
  }

  crossrefUrl(path, params) {
    const p = Object.entries(params).map(([k, v]) => `${k}=${enc(v)}`).join("&");
    return `https://api.crossref.org/${path}?${p}${this.mailto ? `&mailto=${enc(this.mailto)}` : ""}`;
  }
  crossref(text, rows = 6) {
    return this.list("Crossref", this.crossrefUrl("works", { "query.bibliographic": text.slice(0, 500), rows, select: FIELDS }), (d) => d.message.items.map(fromCrossref));
  }
  crossrefTitle(title, author, rows = 6) {
    return this.list("Crossref", this.crossrefUrl("works", { "query.title": title.slice(0, 300), ...(author ? { "query.author": author } : {}), rows, select: FIELDS }), (d) => d.message.items.map(fromCrossref));
  }
  inJournal(issn, title, from, to, rows = 8) {
    return this.list("Crossref", this.crossrefUrl(`journals/${issn}/works`, { "query.bibliographic": title.slice(0, 300), filter: `from-pub-date:${from},until-pub-date:${to}`, rows, select: FIELDS }), (d) => d.message.items.map(fromCrossref));
  }
  byAuthor(issn, author, from, to) {
    return this.list("Crossref", this.crossrefUrl(`journals/${issn}/works`, { "query.author": author, filter: `from-pub-date:${from},until-pub-date:${to}`, rows: 20, select: FIELDS }), (d) => d.message.items.map(fromCrossref));
  }
  async journals(name) {
    const r = await this.get("Crossref", this.crossrefUrl("journals", { query: name, rows: 12 }), { form: (d) => d.message.items.map(fromJournal) });
    return r.ok ? { ok: true, items: r.data.message.items.map(fromJournal) } : { ok: false, items: [] };
  }
  // The journal search puts short, common names far down its list. Articles that carry the name lead to the ISSN too.
  journalArticles(name, year) {
    return this.list("Crossref", this.crossrefUrl("works", { "query.container-title": name, filter: `type:journal-article,from-pub-date:${year - 1},until-pub-date:${year + 1}`, rows: 20, select: FIELDS }), (d) => d.message.items.map(fromCrossref));
  }
  async journal(issn) {
    const r = await this.get("Crossref", `https://api.crossref.org/journals/${issn}`, { missing: true, form: (d) => d.message.title });
    return r.ok ? { ok: true, item: r.data ? fromJournal(r.data.message) : null } : { ok: false };
  }

  // { ok, item } where item is null when the DOI is not registered anywhere.
  async doi(doi) {
    const path = doi.split("/").map(enc).join("/");
    if (!/^10\.48550\//.test(doi)) {
      const r = await this.get("Crossref", `https://api.crossref.org/works/${enc(doi)}`, { missing: true, form: (d) => d.message.DOI });
      if (r.ok && r.data) return { ok: true, item: fromCrossref(r.data.message) };
    }
    const h = await this.get("doi.org", `https://doi.org/api/handles/${path}`, { missing: true, form: (d) => typeof d.responseCode === "number" });
    if (!h.ok) return { ok: false };
    if (!h.data || h.data.responseCode !== 1) return { ok: true, item: null };
    const d = await this.get("DataCite", `https://api.datacite.org/dois/${enc(doi)}`, { missing: true, form: (d) => d.data.attributes });
    if (d.ok && d.data) return { ok: true, item: fromDatacite(d.data.data) };
    // Registered with another agency (Japan, Korea, China, Italy and others).
    const c = this.browser ? { ok: false } : await this.get("doi.org", `https://doi.org/${path}`, { accept: "application/vnd.citationstyles.csl+json", missing: true, form: (d) => typeof d === "object" });
    if (c.ok && c.data?.title) return { ok: true, item: fromCsl(c.data) };
    return { ok: true, item: undefined, registered: true };
  }

  datacite(title) {
    const q = content(title).slice(0, 12).map((w) => `titles.title:${w}`).join(" AND ");
    return this.list("DataCite", `https://api.datacite.org/dois?query=${enc(q)}&page%5Bsize%5D=6`, (d) => d.data.map(fromDatacite));
  }
  europePmc(title) {
    const q = content(title).filter((w) => w.length > 2).slice(0, 10).map((w) => `TITLE:"${w}"`).join(" AND ");
    return this.list("Europe PMC", `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${enc(q)}&format=json&pageSize=6&resultType=lite`, (d) => d.resultList.result.map(fromEpmc));
  }
  pmid(id) {
    return this.list("Europe PMC", `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${enc(`EXT_ID:${id} AND SRC:MED`)}&format=json&pageSize=2&resultType=lite`, (d) => d.resultList.result.map(fromEpmc));
  }
  arxivId(id) {
    if (this.browser) return this.doi(`10.48550/arxiv.${id}`).then((r) => ({ ok: r.ok, items: r.item ? [r.item] : [] }));
    return this.list("arXiv", `https://export.arxiv.org/api/query?id_list=${enc(id)}&max_results=1`, fromAtom, { text: true, accept: "application/atom+xml" });
  }
  arxiv(title) {
    if (this.browser) return Promise.resolve({ ok: false, items: [], off: true });   // arXiv does not allow calls from web pages; DataCite holds its records
    const q = content(title).filter((w) => w.length > 2).slice(0, 8).map((w) => `ti:${w}`).join(" AND ");
    return this.list("arXiv", `https://export.arxiv.org/api/query?search_query=${enc(q)}&max_results=6`, fromAtom, { text: true, accept: "application/atom+xml" });
  }
  openLibrary(title, author, isbn) {
    const main = title.split(/[:.?!]\s/)[0];
    const q = isbn ? `isbn:${isbn}` : `${content(words(main).length >= 3 ? main : title).slice(0, 10).join(" ")} ${author ? words(author).join(" ") : ""}`.trim();
    return this.list("Open Library", `https://openlibrary.org/search.json?q=${enc(q)}&limit=8&fields=key,title,subtitle,author_name,publish_year`, (d) => d.docs.map(fromOpenLibrary));
  }
  openAlex(title) {
    const q = content(title).slice(0, 14).join(" ");
    const key = this.openalexKey ? `&api_key=${enc(this.openalexKey)}` : "";
    return this.list("OpenAlex", `https://api.openalex.org/works?filter=title.search:${enc(q)}&per-page=6&select=id,doi,title,authorships,publication_year,primary_location,biblio,type${key}`, (d) => d.results.map(fromOpenAlex));
  }
}

const FIELDS = "DOI,title,subtitle,original-title,short-title,author,editor,issued,published-print,published-online,container-title,short-container-title,volume,page,type,ISSN,publisher";
const yearsOf = (...ds) => [...new Set(ds.map((d) => d?.["date-parts"]?.[0]?.[0]).filter(Boolean))];
const person = (a) => ({ family: a.family ?? a.literal ?? a.name ?? "", given: a.given ?? "", group: !a.family });

function fromCrossref(m) {
  const title = decode(m.title?.[0] ?? ""), sub = decode(m.subtitle?.[0] ?? "");
  const whole = sub && !words(title).join(" ").includes(words(sub).join(" ")) ? `${title}: ${sub}` : title;
  return { source: "Crossref", title: whole, titles: [title, ...(m.title ?? []).slice(1), ...(m["original-title"] ?? []), ...(m["short-title"] ?? [])].map(decode).filter(Boolean),
    authors: (m.author?.length ? m.author : m.editor ?? []).map(person), years: yearsOf(m["published-print"], m["published-online"], m.issued), venue: [...(m["container-title"] ?? []), ...(m["short-container-title"] ?? [])].map(decode),
    volume: m.volume, pages: m.page, type: m.type, issn: m.ISSN ?? [], doi: m.DOI?.toLowerCase(), url: `https://doi.org/${m.DOI}` };
}
function fromJournal(j) {
  return { title: decode(j.title), issn: j.ISSN ?? [], perYear: Object.fromEntries(j.breakdowns?.["dois-by-issued-year"] ?? []) };
}
function fromDatacite(d) {
  const a = d.attributes;
  return { source: "DataCite", title: decode(a.titles?.[0]?.title), titles: (a.titles ?? []).map((t) => decode(t.title)), authors: (a.creators ?? []).map((c) => ({ family: c.familyName ?? c.name ?? "", given: c.givenName ?? "", group: !c.familyName })),
    years: [a.publicationYear, ...(a.dates ?? []).filter((x) => ["Submitted", "Issued", "Available", "Created"].includes(x.dateType)).map((x) => +String(x.date).slice(0, 4))].filter(Boolean), venue: [decode(a.container?.title), typeof a.publisher === "string" ? a.publisher : a.publisher?.name].filter(Boolean), type: a.types?.resourceTypeGeneral, issn: [], doi: a.doi?.toLowerCase(), url: `https://doi.org/${a.doi}` };
}
function fromCsl(m) {
  return { source: "doi.org", title: decode([].concat(m.title)[0]), titles: [].concat(m.title).map(decode), authors: (m.author ?? []).map(person), years: yearsOf(m.issued, m["published-print"], m["published-online"]), venue: [].concat(m["container-title"] ?? []), volume: m.volume, pages: m.page, type: m.type, issn: [], doi: m.DOI?.toLowerCase(), url: `https://doi.org/${m.DOI}` };
}
function fromEpmc(m) {
  return { source: "Europe PMC", title: decode(m.title).replace(/\.$/, ""), titles: [], authors: (m.authorString ?? "").replace(/\.$/, "").split(", ").filter(Boolean).map((a) => ({ family: a.replace(/ [\p{Lu}-]{1,4}$/u, ""), given: "" })), years: [+m.pubYear, +(m.firstPublicationDate ?? "").slice(0, 4)].filter(Boolean),
    venue: [m.journalTitle].filter(Boolean), volume: m.journalVolume, pages: m.pageInfo, type: m.pubType, issn: (m.journalIssn ?? "").split(/;\s*/).filter(Boolean), doi: m.doi?.toLowerCase(), url: m.doi ? `https://doi.org/${m.doi}` : `https://europepmc.org/article/${m.source}/${m.id}` };
}
function fromAtom(xml) {
  if (!/<feed[\s>][^]*<\/feed>\s*$/.test(xml)) throw new Error("This is no answer of arXiv.");
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, e]) => {
    const tag = (t) => decode((new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`).exec(e) ?? [])[1] ?? "");
    const url = tag("id").replace(/^http:/, "https:").replace(/v\d+$/, "");
    if (/api\/errors/.test(url)) return {};
    return { source: "arXiv", title: tag("title"), titles: [], authors: [...e.matchAll(/<name>([^<]+)<\/name>/g)].map((m) => { const p = decode(m[1]).split(" "); return { family: p.at(-1), given: p.slice(0, -1).join(" ") }; }), years: [+tag("published").slice(0, 4), +tag("updated").slice(0, 4)].filter(Boolean), venue: ["arXiv"], issn: [], doi: tag("arxiv:doi").toLowerCase() || undefined, url, preprint: true };
  });
}
function fromOpenLibrary(d) {
  return { source: "Open Library", title: d.subtitle ? `${d.title}: ${d.subtitle}` : d.title, titles: [d.title], authors: (d.author_name ?? []).map((n) => ({ family: n.includes(",") ? n.split(",")[0] : n.split(" ").at(-1), given: n })), years: d.publish_year ?? [], venue: [], issn: [], type: "book", book: true, url: `https://openlibrary.org${d.key}` };
}
function fromOpenAlex(w) {
  return { source: "OpenAlex", title: decode(w.title), titles: [], authors: (w.authorships ?? []).map((a) => { const n = a.raw_author_name ?? a.author?.display_name ?? ""; return { family: n.includes(",") ? n.split(",")[0] : n.split(" ").at(-1), given: n }; }), years: [w.publication_year].filter(Boolean), venue: [w.primary_location?.source?.display_name].filter(Boolean),
    volume: w.biblio?.volume, pages: w.biblio?.first_page, issn: w.primary_location?.source?.issn ?? [], type: w.type, doi: w.doi?.replace("https://doi.org/", ""), url: w.doi ?? w.id };
}
