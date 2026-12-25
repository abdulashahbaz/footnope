// Collects raw material for the labelled test set from the public Crossref API.
//   node bench/collect.mjs
// Real references are taken word for word from papers under CC BY that were
// published from 2010 to 2021, before chat models were public, so no model can
// have invented them. Writes to bench/raw (not committed). The chosen, frozen
// set is bench/set.json, built by bench/build-set.mjs.
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
const dir = new URL("./raw/", import.meta.url);
mkdirSync(dir, { recursive: true });
const ua = { "user-agent": "footnope-bench (reference checker test set)" };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url) {
  for (let i = 0; i < 6; i++) {
    try {
      const r = await fetch(url, { headers: ua, signal: AbortSignal.timeout(120000) });
      if (r.ok) return (await r.json()).message;
      console.error(r.status, url.slice(0, 120));
      if (r.status !== 429 && r.status < 500) return null;   // our mistake, asking again will not help
    } catch (e) { console.error(String(e)); }
    await wait(5000 * (i + 1));
  }
  return null;
}

const lic = ["http://creativecommons.org/licenses/by/4.0/", "https://creativecommons.org/licenses/by/4.0/", "http://creativecommons.org/licenses/by/3.0/", "http://creativecommons.org/licenses/by/4.0"];
for (let n = 0; n < 12; n++) {
  const f = new URL(`papers-${n}.json`, dir);
  if (existsSync(f)) continue;
  const [from, to] = [["2010", "2015"], ["2016", "2018"], ["2019", "2021"]][n % 3];
  const m = await get(`https://api.crossref.org/works?filter=has-references:true,license.url:${lic[n % 4]},from-pub-date:${from},until-pub-date:${to}&sample=60&select=DOI,title,publisher,container-title,issued,reference,license`);
  if (m) writeFileSync(f, JSON.stringify(m.items));
  console.log("papers", n, m?.items.length);
  await wait(1500);
}
for (const [i, type] of ["journal-article", "journal-article", "journal-article", "proceedings-article", "journal-article", "book"].entries()) {
  const f = new URL(`works-${i}.json`, dir);
  if (existsSync(f)) continue;
  const [from, to] = [["1990", "2005"], ["2006", "2014"], ["2015", "2021"]][i % 3];
  const m = await get(`https://api.crossref.org/works?filter=type:${type},has-references:true,from-pub-date:${from},until-pub-date:${to}&sample=80&select=DOI,title,subtitle,author,publisher,container-title,short-container-title,issued,published-print,volume,issue,page,type`);
  if (m) writeFileSync(f, JSON.stringify(m.items));
  console.log("works", i, type, m?.items.length);
  await wait(1500);
}
