#!/usr/bin/env node
// footnope: finds references that do not exist. Command line tool.
import { readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { createInterface } from "node:readline/promises";
import { constants, inflateRawSync, inflateSync } from "node:zlib";
import { DiskCache } from "./cache.mjs";
import { checkAll, DETAILS, FOUND, NOT_FOUND, UNCHECKED } from "./check.mjs";
import { readReferences } from "./parse.mjs";
import { textFromFile } from "./read.mjs";
import { reportHtml } from "./report.mjs";
import { Services } from "./services.mjs";

const HELP = `footnope finds references that do not exist.

  footnope paper.docx            check the reference list of a file
  footnope refs.txt more.bib     Word, PDF, Markdown, LaTeX, BibTeX or plain text
  pbpaste | footnope -           check text from the clipboard

  --html FILE     also write a report that opens in any browser
  --json          print the result as JSON
  --only-bad      hide the entries that were found
  --split         only show how the text was split, ask nobody
  --yes           send the entries although the text has no clear reference list
  --no-cache      do not use or keep answers on disk
  --mailto ADDR   your own address for Crossref, which then allows more requests (off by default)

Exit code: 0 nothing suspicious, 1 something to look at, 2 the check could not run.
If the text is not clearly a reference list, the entries are shown first and
nothing is sent until you agree.
The entries go to Crossref, DataCite, Europe PMC, arXiv, Open Library and doi.org.
Only what --split shows can be sent. With OPENALEX_API_KEY set, OpenAlex is asked too.`;

export const CAUTION = "“Not found” is a reason to look, not a proof. A person has to check before anybody is accused of anything.";

const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(`--${n}`); if (i < 0) return false; args.splice(i, 1); return true; };
const value = (n) => { const i = args.indexOf(`--${n}`); if (i < 0) return undefined; const [, v] = args.splice(i, 2); if (v === undefined || v.startsWith("--")) stop(`--${n} needs a value.`); return v; };
function stop(message) { console.error(`footnope: ${message}`); process.exit(2); }

if (flag("help") || args.includes("-h")) { console.log(HELP); process.exit(0); }
if (flag("version")) { console.log("footnope 1.0.0"); process.exit(0); }
const json = flag("json"), onlyBad = flag("only-bad"), split = flag("split"), noCache = flag("no-cache"), yes = flag("yes");
const html = value("html"), mailto = value("mailto") ?? process.env.FOOTNOPE_MAILTO;
const unknown = args.find((a) => a.startsWith("--"));
if (unknown) stop(`${unknown} is not an option. See footnope --help.`);
if (!args.length && process.stdin.isTTY) { console.log(HELP); process.exit(0); }

const inflate = async (bytes, raw) => {
  const o = { finishFlush: constants.Z_SYNC_FLUSH };
  try { return new Uint8Array(raw ? inflateRawSync(bytes, o) : inflateSync(bytes, o)); } catch { return new Uint8Array(0); }
};

const refs = [], skipped = [];
let clear = true;
for (const name of args.length ? args : ["-"]) {
  let bytes;
  try { bytes = readFileSync(name === "-" ? 0 : name); } catch (e) { stop(e.code === "ENOENT" ? `there is no file ${name}` : e.code === "EISDIR" ? `${name} is a folder. Name the files in it.` : `${name} could not be read (${e.message})`); }
  try {
    const list = readReferences(await textFromFile(new Uint8Array(bytes), basename(name), inflate));
    refs.push(...list.map((r) => ({ ...r, file: name })));
    skipped.push(...list.skipped);
    clear &&= list.clear || !list.length;
  } catch (e) { stop(e.message); }
}
if (!refs.length) stop("no references found. The text needs a heading such as “References”, or one reference on each line.");

if (split) {
  refs.forEach((r, i) => console.log(`${String(i + 1).padStart(3)}  ${r.raw}`));
  for (const l of skipped) console.log(`skipped  ${l}`);
  console.error(`\n${refs.length} references. Nobody was asked.`);
  process.exit(0);
}

// What is not clearly a reference list may be private. Show it, and send nothing before somebody agrees.
if (!clear && !yes) {
  const say = `This text has no clear reference list. ${refs.length === 1 ? "This entry" : `These ${refs.length} entries`} would be sent to Crossref and the other services. Nothing was sent.`;
  if (json) { console.log(JSON.stringify({ tool: "footnope 1.0.0", sent: false, reason: say, next: "Show these entries to the person. Only if they agree, run the same command again with --yes.", entries: refs.map((r) => r.raw) }, null, 2)); process.exit(2); }
  console.error(`\n${say}\n`);
  refs.forEach((r, i) => console.error(`${String(i + 1).padStart(3)}  ${r.raw}`));
  if (!process.stdin.isTTY || !process.stderr.isTTY) stop("nothing was sent. If these entries may be sent, run the same command again with --yes.");
  const io = createInterface({ input: process.stdin, output: process.stderr });
  const answer = await io.question("\nSend them? [y/N] ");
  io.close();
  if (!/^y(?:es)?$/i.test(answer.trim())) stop("nothing was sent.");
}

const tty = process.stdout.isTTY, color = process.env.FORCE_COLOR || (tty && !process.env.NO_COLOR);
const paint = (codes, s) => (color ? `\x1b[${codes}m${s}\x1b[0m` : s);
const LOOK = { [FOUND]: ["32", "found"], [DETAILS]: ["1;33", "DETAILS WRONG"], [NOT_FOUND]: ["1;97;41", " NOT FOUND "], [UNCHECKED]: ["2", "could not check"] };
const width = Math.min(process.stdout.columns || 100, 110);

function wrap(text, indent) {
  const lines = [""];
  for (const w of text.split(" ")) { if ((lines.at(-1) + w).length + 1 > width - indent && lines.at(-1)) lines.push(w); else lines[lines.length - 1] += (lines.at(-1) ? " " : "") + w; }
  return lines.join(`\n${" ".repeat(indent)}`);
}
function show(i, r) {
  if (onlyBad && r.verdict === FOUND) return;
  const [code, label] = LOOK[r.verdict];
  const pad = " ".repeat(16 - label.length);
  const say = (codes, text) => console.log(`${" ".repeat(21)}${paint(codes, wrap(text, 21))}`);
  const loud = r.verdict === NOT_FOUND ? "1;31" : r.verdict === FOUND ? "0" : "0";
  console.log(`${String(i + 1).padStart(3)}  ${paint(code, label)}${pad}${paint(loud, wrap(refs[i].raw, 21))}`);
  for (const p of r.verdict === DETAILS ? r.problems : []) say("33", `→ ${p.text}`);
  if (r.reason) say(r.verdict === NOT_FOUND ? "31" : "2", `→ ${r.reason}`);
  if (r.closest) say("2", `closest work: “${r.closest.title}” ${r.closest.url}`);
  for (const n of r.verdict === UNCHECKED ? [] : r.notes ?? []) say("2", `note: ${n}`);
  if (r.match) say("2", r.match.url);
  console.log();
}

const services = new Services({ cache: noCache ? undefined : new DiskCache(), mailto, openalexKey: process.env.OPENALEX_API_KEY });
if (!json) console.log(`\n${paint("1", "footnope")}  ${refs.length} reference${refs.length === 1 ? "" : "s"}\n`);

const ready = [];
let next = 0;
const progress = () => { if (process.stderr.isTTY && !json) process.stderr.write(next < refs.length ? `\r\x1b[2K     asking about ${next + 1} of ${refs.length} …\r` : "\r\x1b[2K"); };
progress();
const results = await checkAll(refs, services, { onResult: (i, r) => {
  ready[i] = r;
  if (process.stderr.isTTY && !json) process.stderr.write("\r\x1b[2K");
  while (ready[next]) { if (!json) show(next, ready[next]); next++; }
  progress();
} });

const count = (v) => results.filter((r) => r.verdict === v).length;
const summary = { total: refs.length, found: count(FOUND), detailsWrong: count(DETAILS), notFound: count(NOT_FOUND), couldNotCheck: count(UNCHECKED) };
const entries = results.map((r, i) => ({ number: i + 1, text: refs[i].raw, ...r }));
if (html) { writeFileSync(html, reportHtml(entries, summary)); if (!json) console.log(`Report: ${html}\n`); }
if (json) console.log(JSON.stringify({ tool: "footnope 1.0.0", caution: CAUTION, summary, entries, skipped }, null, 2));
else {
  console.log(`${paint("32", `${summary.found} found`)}   ${paint("33", `${summary.detailsWrong} with wrong details`)}   ${paint(summary.notFound ? "1;31" : "0", `${summary.notFound} not found`)}   ${paint("2", `${summary.couldNotCheck} could not be checked`)}`);
  if (skipped.length) console.log(`\n${skipped.length} line${skipped.length > 1 ? "s" : ""} in the list could not be read as a reference:\n${skipped.map((l) => `  ${l.slice(0, width - 4)}`).join("\n")}`);
  const down = Object.entries(services.failed).filter(([n]) => results.some((r) => r.silent?.includes(n)));
  if (down.length) console.log(`\nSome services had trouble: ${down.map(([n, w]) => `${n} ${w}`).join(", ")}. Run it again later, finished answers are kept.`);
  console.log(`\n${wrap(CAUTION, 0)}\n`);
}
process.exitCode = results.some((r) => r.verdict === NOT_FOUND || r.problems?.length) ? 1 : 0;
