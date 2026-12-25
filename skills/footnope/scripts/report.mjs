// One page with the result, without scripts and without anything loaded from the network.
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const link = (u) => (/^https:\/\//.test(u ?? "") ? `<a href="${esc(u)}" rel="noreferrer noopener">${esc(u.replace(/^https:\/\//, ""))}</a>` : "");
const KIND = { found: "ok", "details wrong": "off", "not found": "no", "could not check": "na" };

export const STYLE = `
:root{--paper:#f4f1e8;--ink:#1d1b16;--soft:#7a7464;--rule:#d8d2c0;--red:#c3170f;--wash:#fbe1dc;--amber:#8a5a00;--green:#2f6b3a}
@media (prefers-color-scheme:dark){:root{--paper:#1b1a17;--ink:#ece7da;--soft:#9b9482;--rule:#38352d;--red:#ff6a5c;--wash:#43201c;--amber:#e0a93f;--green:#86c08f}}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:17px/1.5 Charter,"Bitstream Charter","Iowan Old Style","Sitka Text",Cambria,serif}
main{max-width:46rem;margin:0 auto;padding:2.5rem 1.25rem 4rem}
h1{font-size:2rem;line-height:1.1;margin:0 0 .4rem;letter-spacing:-.01em}
.sum{color:var(--soft);margin:0 0 1.2rem}.sum b{color:var(--ink)}.sum b.no{color:var(--red)}
.care{border-top:3px double var(--ink);border-bottom:1px solid var(--rule);padding:.7rem 0;margin:0 0 1.6rem}
ol.refs{list-style:none;margin:0;padding:0;counter-reset:n}
ol.refs>li{counter-increment:n;position:relative;padding:.55rem .7rem .55rem 3rem;border-bottom:1px solid var(--rule);overflow-wrap:anywhere}
ol.refs>li::before{content:counter(n);position:absolute;left:.4rem;top:.6rem;width:1.8rem;text-align:right;color:var(--soft);font-variant-numeric:tabular-nums}
.tag{display:block;font-size:.82rem;letter-spacing:.02em;margin-top:.15rem;color:var(--soft)}
.ok .tag b{color:var(--green)}.off .tag b{color:var(--amber)}
li.no{background:var(--wash)}li.no .txt{color:var(--red);text-decoration:line-through;text-decoration-thickness:1.5px}li.no .tag{color:var(--ink)}li.no .tag b{color:var(--red)}
.na .txt{color:var(--soft)}
a{color:inherit;text-underline-offset:2px}
footer{margin-top:2rem;color:var(--soft);font-size:.85rem}`;

export function entryHtml(e) {
  const lines = [];
  for (const p of e.problems ?? []) lines.push(esc(p.text));
  if (e.reason) lines.push(esc(e.reason));
  if (e.closest) lines.push(`Closest: “${esc(e.closest.title)}” ${link(e.closest.url)}`);
  if (e.match) lines.push(link(e.match.url));
  const word = { found: "Found", "details wrong": "Found, but details are wrong", "not found": "Not found", "could not check": "Could not check" }[e.verdict];
  return `<li class="${KIND[e.verdict]}"><span class="txt">${esc(e.text)}</span>${lines.map((l, i) => `<span class="tag">${i ? "" : `<b>${word}.</b> `}${l}</span>`).join("")}</li>`;
}

export function summaryHtml(s) {
  return `<b>${s.total}</b> references: ${s.found} found, ${s.detailsWrong} with wrong details, <b class="${s.notFound ? "no" : ""}">${s.notFound} not found</b>, ${s.couldNotCheck} could not be checked.`;
}

export function reportHtml(entries, summary) {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Reference check</title><style>${STYLE}</style><main><h1>Reference check</h1><p class="sum">${summaryHtml(summary)}</p><p class="care"><b>Not found is a reason to look, not a proof.</b> Open the journal or ask the author before you accuse anybody. Books, theses, laws and web pages are often in no index, so they end up as “could not check”.</p><ol class="refs">${entries.map(entryHtml).join("\n")}</ol><footer>Made with footnope on ${new Date().toISOString().slice(0, 10)}. Asked: Crossref, DataCite, Europe PMC, arXiv, Open Library and doi.org, as far as each entry needed them.</footer></main></html>`;
}
