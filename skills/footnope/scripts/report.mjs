// The result as HTML: a report file for the command line tool, and the pieces the web page needs.
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const link = (u) => (/^https:\/\//.test(u ?? "") ? `<a href="${esc(u)}" target="_blank" rel="noreferrer noopener">${esc(u.replace(/^https:\/\//, ""))}</a>` : "");
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const KIND = { found: "ok", "details wrong": "off", "not found": "no", "could not check": "na" };
const WORD = { found: "Found", "details wrong": "Details wrong", "not found": "Not found", "could not check": "Could not check" };

// Marks the words of the entry that do not fit the record.
function marked(e) {
  let html = esc(e.text);
  if (e.verdict !== "details wrong") return html;
  for (const p of e.problems) {
    const bad = p.kind === "year" ? /the reference says (\d{4})/.exec(p.text)?.[1] : p.kind === "doi" ? /the DOI (\S+)/.exec(p.text)?.[1] : null;
    if (bad) html = html.replace(esc(bad), "<mark>$&</mark>");
  }
  return html;
}

// { kind, text, lines }, both already safe HTML
export function entryParts(e) {
  const lines = (e.problems ?? []).filter(() => e.verdict === "details wrong").map((p) => `${esc(cap(p.text))}.`);
  if (e.reason) lines.push(esc(e.reason));
  if (e.match) for (const n of e.notes ?? []) lines.push(`${esc(cap(n))}.`);
  if (e.closest) lines.push(`Closest work: “${esc(e.closest.title)}” ${link(e.closest.url)}`);
  if (e.match) lines.push(link(e.match.url));
  lines[0] = `<b>${WORD[e.verdict]}.</b> ${lines[0] ?? ""}`;
  return { kind: KIND[e.verdict], text: marked(e), lines };
}

export function summaryHtml(s) {
  return `<b>${s.total} references:</b> ${s.found} found, ${s.detailsWrong} with wrong details, <b class="${s.notFound ? "no" : ""}">${s.notFound} not found</b>, ${s.couldNotCheck} could not be checked.`;
}

const STYLE = `
:root{--paper:#fff;--ink:#15181a;--grey:#6c7274;--line:#dfe2e0;--red:#c9101b;--blue:#1c4fc4;color-scheme:light dark}
@media (prefers-color-scheme:dark){:root{--paper:#121416;--ink:#e8eae8;--grey:#969c9e;--line:#2b2f31;--red:#ff6058;--blue:#8fb2ff}}
*{box-sizing:border-box}
body{margin:0 auto;max-width:76rem;padding:2.5rem clamp(1rem,4vw,3rem);background:var(--paper);color:var(--ink);font:15px/1.6 "IBM Plex Mono","Cascadia Mono","SF Mono",Menlo,Consolas,monospace}
h1{font-size:1.7rem;margin:0 0 .5rem;letter-spacing:-.03em}
p{max-width:62rem}.no{color:var(--red)}
ol{list-style:none;margin:1.4rem 0;padding:0;border-top:1px solid var(--ink);counter-reset:n}
li{counter-increment:n;position:relative;display:grid;grid-template-columns:minmax(0,1.55fr) minmax(0,1fr);gap:.2rem 2.5rem;padding:.6rem 0 .6rem 3rem;border-bottom:1px solid var(--line);overflow-wrap:anywhere;break-inside:avoid}
li::before{content:counter(n);position:absolute;left:0;top:.6rem;width:2rem;text-align:right;color:var(--grey)}
.side{font-size:.87rem;color:var(--grey)}.side span{display:block}
li.no .txt,li.no::before{color:var(--red);font-weight:bold}li.no .side,li.off .side{color:var(--ink)}li.no .side b{color:var(--red)}
li.off .side b,li.off::before,mark{color:var(--blue)}mark{background:none;text-decoration:underline;text-underline-offset:4px;text-decoration-thickness:2px}
li.na .txt{color:var(--grey)}a{color:inherit;text-underline-offset:3px}
footer{color:var(--grey);font-size:.87rem}
@media (max-width:52rem){li{grid-template-columns:minmax(0,1fr)}}`;

export function reportHtml(entries, summary) {
  const items = entries.map((e) => { const p = entryParts(e); return `<li class="${p.kind}"><span class="txt">${p.text}</span><span class="side">${p.lines.map((l) => `<span>${l}</span>`).join("")}</span></li>`; });
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Reference check</title><style>${STYLE}</style><h1>Reference check</h1><p>${summaryHtml(summary)}</p><p><b>Not found is a reason to look, not a proof.</b> A person has to check before anybody is accused. Books, theses, laws and web pages are often in no index, so they end up as “could not check”.</p><ol>${items.join("\n")}</ol><footer>Made with footnope on ${new Date().toISOString().slice(0, 10)}, from Crossref, Europe PMC, DataCite, arXiv, Open Library and doi.org.</footer></html>`;
}
