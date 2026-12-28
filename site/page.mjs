import { checkAll } from "../skills/footnope/scripts/check.mjs";
import { readReferences } from "../skills/footnope/scripts/parse.mjs";
import { textFromFile } from "../skills/footnope/scripts/read.mjs";
import { entryParts, reportHtml, summaryHtml } from "../skills/footnope/scripts/report.mjs";
import { Services } from "../skills/footnope/scripts/services.mjs";

const $ = (id) => document.getElementById(id);
const answers = new Map();   // kept until the page is closed
const services = new Services({ browser: true, cache: { get: (k) => answers.get(k), set: (k, v) => answers.set(k, v) } });

// Five real works, one of them with a wrong year, and three that were made up for this example.
const EXAMPLE = `References

Curcio, G., Ferrara, M., & De Gennaro, L. (2006). Sleep loss, learning capacity and academic performance. Sleep Medicine Reviews, 10(5), 323-337.
Diekelmann, S., & Born, J. (2010). The memory function of sleep. Nature Reviews Neuroscience, 11(2), 114-126.
Hartley, M. J., & Osei, P. (2016). Phone curfews and sleep debt in first-year students: A randomized trial. Sleep, 39(8), 1533-1541.
Moreno, D., & Whitlock, E. (2014). Dormitory noise and the overnight consolidation of vocabulary. Journal of Sleep Research, 23(4), 402-410.
Rasch, B., & Born, J. (2009). About sleep's role in memory. Physiological Reviews, 93(2), 681-766.
Stickgold, R. (2005). Sleep-dependent memory consolidation. Nature, 437(7063), 1272-1278.
Vance, K., Alvarez, T., & Shah, N. (2019). Weekend catch-up sleep and exam recall in secondary schools. Journal of Adolescent Health, 64(5), 611-618. https://doi.org/10.1038/nature04286
Walker, M. (2017). Why we sleep: Unlocking the power of sleep and dreams. Scribner.`;

async function inflate(bytes, raw) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(raw ? "deflate-raw" : "deflate")).getReader();
  const parts = [];
  // Many PDFs have a spare byte behind the packed data. What came before it is fine.
  try { for (let r; !(r = await reader.read()).done; ) parts.push(r.value); } catch { /* keep what was read */ }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

let entries = [], run = 0;
async function check(agreed) {
  const refs = readReferences($("list").value);
  if (!refs.length) { $("say").textContent = "No references found in this text. One reference on each line always works."; return; }
  const mine = ++run, skipped = refs.skipped, ask = !refs.clear && agreed !== true;
  $("skipped").hidden = !skipped.length;
  $("skipped").textContent = `These lines could not be read as a reference: ${skipped.map((l) => `“${l.slice(0, 160)}”`).join(" ")}`;
  $("say").textContent = "";
  $("write").hidden = true; $("read").hidden = false; $("save").hidden = true; $("send").hidden = !ask; $("care").hidden = ask;
  entries = refs.map((r) => ({ text: r.raw }));
  $("refs").replaceChildren(...refs.map((r) => { const li = document.createElement("li"); li.className = ask ? "" : "wait"; li.innerHTML = '<span class="txt"></span><span class="side"></span>'; li.firstChild.textContent = r.raw; return li; }));
  if (ask) {
    const n = refs.length === 1 ? "this entry" : `these ${refs.length} entries`;
    $("sum").textContent = `This text has no clear reference list. Only ${n} would be sent to the services. Nothing has been sent yet.`;
    $("send").textContent = `Send ${n}`;
    $("send").onclick = () => check(true);
    return;
  }
  const count = (v) => entries.filter((e) => e.verdict === v).length;
  const summary = () => ({ total: refs.length, found: count("found"), detailsWrong: count("details wrong"), notFound: count("not found"), couldNotCheck: count("could not check") });
  const progress = () => { const left = entries.filter((e) => !e.verdict).length; $("sum").innerHTML = left ? `${refs.length - left} of ${refs.length} checked. ${count("not found") ? `<b class="no">${count("not found")} not found.</b>` : ""}` : summaryHtml(summary()); };
  progress();
  scrollTo(0, 0);
  await checkAll(refs, services, { onResult: (i, r) => {
    if (mine !== run) return;
    Object.assign(entries[i], r);
    const li = $("refs").children[i], p = entryParts(entries[i]);
    li.className = p.kind;
    li.innerHTML = `<span class="txt">${p.text}</span><span class="side">${p.lines.map((l) => `<span>${l}</span>`).join("")}</span>${p.kind === "no" ? '<svg class="ring" viewBox="0 0 54 46" aria-hidden="true"><path d="M31 5C15 2 4 12 5 25c1 12 13 17 25 16 13-1 21-10 19-21C47 9 35 4 20 7"/></svg>' : ""}`;
    progress();
  } });
  if (mine !== run) return;
  $("save").hidden = false;
  $("save").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([reportHtml(entries, summary())], { type: "text/html" }));
    a.download = "reference-check.html"; a.click(); URL.revokeObjectURL(a.href);
  };
}
async function take(file) {
  if (!file) return;
  try { $("list").value = await textFromFile(new Uint8Array(await file.arrayBuffer()), file.name, inflate); $("say").textContent = ""; await check(); }
  catch (e) { $("say").textContent = e.message; }
}
$("go").onclick = () => check();
$("example").onclick = () => { $("list").value = EXAMPLE; $("list").focus(); $("list").setSelectionRange(0, 0); $("list").scrollTop = 0; };
$("file").onchange = (e) => { take(e.target.files[0]); e.target.value = ""; };
$("again").onclick = () => { run++; $("read").hidden = true; $("write").hidden = false; $("list").focus(); };
for (const t of ["dragover", "dragleave", "drop"]) addEventListener(t, (e) => { e.preventDefault(); $("write").classList.toggle("over", t === "dragover"); if (t === "drop" && !$("write").hidden) take(e.dataTransfer.files[0]); });
