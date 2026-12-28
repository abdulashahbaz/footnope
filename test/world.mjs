// A tiny pretend internet for the tests: a few real works, one journal, and
// switches to break single services. Nothing here touches the network.
const WORKS = [
  { DOI: "10.1038/nature14539", title: ["Deep learning"], author: [{ family: "LeCun", given: "Yann" }, { family: "Bengio", given: "Yoshua" }, { family: "Hinton", given: "Geoffrey" }], issued: { "date-parts": [[2015, 5, 27]] }, "container-title": ["Nature"], volume: "521", page: "436-444", type: "journal-article", ISSN: ["0028-0836"] },
  { DOI: "10.1111/jomf.12100", title: ["Work schedules and family meals: A longitudinal study of parents"], author: [{ family: "Garcia", given: "Ana" }, { family: "Miller", given: "Tom" }, { family: "Okoye", given: "Ife" }], issued: { "date-parts": [[2014]] }, "container-title": ["Journal of Marriage and Family"], volume: "76", page: "500-515", type: "journal-article", ISSN: ["0022-2445"] },
  { DOI: "10.1037/h0000001", title: ["Reading habits of urban foxes"], author: [{ family: "Fuchs", given: "Rita" }], issued: { "date-parts": [[1999]] }, "container-title": ["Journal of Marriage and Family"], volume: "61", page: "1-9", type: "journal-article", ISSN: ["0022-2445"] },
  { DOI: "10.1017/reprint", title: ["Work schedules and family meals: A longitudinal study of parents"], author: [{ family: "Garcia", given: "Ana" }, { family: "Miller", given: "Tom" }, { family: "Okoye", given: "Ife" }], issued: { "date-parts": [[2022]] }, "container-title": ["Readings on Families"], page: "3-20", type: "book-chapter" },
  { DOI: "10.65215/copy", title: ["Attention is all you need"], author: [{ family: "Vaswani", given: "Ashish" }, { family: "Shazeer", given: "Noam" }], issued: { "date-parts": [[2025]] }, publisher: "Somebody Else", type: "posted-content" },
];
const JOURNALS = {
  "0022-2445": { title: "Journal of Marriage and Family", ISSN: ["0022-2445"], breakdowns: { "dois-by-issued-year": Array.from({ length: 30 }, (_, i) => [1995 + i, 90]) } },
  "9999-0001": { title: "Journal of Thin Coverage", ISSN: ["9999-0001"], breakdowns: { "dois-by-issued-year": [[2016, 3], [2018, 40], [2019, 41]] } },
};
const say = (status, body) => ({ ok: status >= 200 && status < 300, status, headers: new Headers(), json: async () => body, text: async () => String(body) });
const wordsOf = (s) => new Set(s.toLowerCase().match(/[a-z]{4,}/g) ?? []);
const find = (works, text) => { const q = wordsOf(text ?? ""); return works.map((w) => [[...wordsOf(w.title[0])].filter((x) => q.has(x)).length, w]).filter(([n]) => n).sort((a, b) => b[0] - a[0]).map(([, w]) => w); };

export function world({ down = [], hidden = false, more = [], moreJournals = {}, hits } = {}) {
  const works = [...WORKS, ...more], journals = { ...JOURNALS, ...moreJournals };
  const search = (text) => find(works, text).slice(0, hits);
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    const u = new URL(url);
    if (down.some((d) => u.host.includes(d))) return say(503, {});
    if (u.host === "api.crossref.org") {
      const p = u.pathname;
      let m;
      if ((m = /^\/works\/(.+)$/.exec(p))) { const w = works.find((x) => x.DOI === decodeURIComponent(m[1])); return w ? say(200, { message: w }) : say(404, {}); }
      if ((m = /^\/journals\/([\dX-]+)\/works$/.exec(p))) {
        const who = u.searchParams.get("query.author")?.toLowerCase();
        return say(200, { message: { items: (who ? works.filter((w) => w.author.some((a) => a.family.toLowerCase() === who)) : search(u.searchParams.get("query.bibliographic"))).filter((w) => w.ISSN?.includes(m[1])) } });
      }
      if ((m = /^\/journals\/([\dX-]+)$/.exec(p))) return journals[m[1]] ? say(200, { message: journals[m[1]] }) : say(404, {});
      if (p === "/journals") return say(200, { message: { items: hidden ? [] : Object.values(journals) } });
      if (u.searchParams.has("query.container-title")) return say(200, { message: { items: works.filter((w) => w["container-title"]?.[0].toLowerCase() === u.searchParams.get("query.container-title").toLowerCase()) } });
      // A record with "by" comes out for that kind of search only, as it happens when many records resemble each other.
      const kind = u.searchParams.has("query.title") ? "query.title" : "query.bibliographic";
      return say(200, { message: { items: search(u.searchParams.get(kind)).filter((w) => !w.by || w.by === kind) } });
    }
    if (u.host === "doi.org") return u.pathname.startsWith("/api/handles/") ? say(404, { responseCode: 100 }) : say(404, {});
    if (u.host === "www.ebi.ac.uk") return say(200, { resultList: { result: [] } });
    if (u.host === "api.datacite.org") return u.pathname === "/dois" ? say(200, { data: [] }) : say(404, {});
    if (u.host === "openlibrary.org") return say(200, { docs: [] });
    if (u.host === "export.arxiv.org") return say(200, "<feed></feed>");
    throw new Error(`the test asked an unknown host: ${u.host}`);
  };
  return { fetch, calls };
}
