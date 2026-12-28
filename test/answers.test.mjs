// Files and answers can contain anything: control characters, web pages with status 200, page numbers between the lines.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { DiskCache } from "../skills/footnope/scripts/cache.mjs";
import { checkReference, DETAILS, FOUND, NOT_FOUND, UNCHECKED } from "../skills/footnope/scripts/check.mjs";
import { decode } from "../skills/footnope/scripts/match.mjs";
import { parseReference, readReferences } from "../skills/footnope/scripts/parse.mjs";
import { entryParts, reportHtml } from "../skills/footnope/scripts/report.mjs";
import { Services } from "../skills/footnope/scripts/services.mjs";
import { world } from "./world.mjs";

const dir = mkdtempSync(join(tmpdir(), "footnope-answers-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const quick = (options) => { const s = new Services({ pause: 1, ...options }); for (const q of Object.values(s.queues)) q.gap = 0; return s; };
const CONTROL = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/;
const NASTY = "\u001b\u009b\u0007\u0000\u202e&#27;";

test("control characters of a record reach neither the text nor the JSON nor the page", async () => {
  const more = [{ DOI: "10.1/x", title: [`Sleeping ${NASTY}habits of urban owls in winter`], author: [{ family: `Fu${NASTY}chs`, given: "R." }, { family: "Lang", given: "P." }], issued: { "date-parts": [[2001]] }, "container-title": [`Journal of ${NASTY}Owls`], volume: `7${NASTY}`, page: `11-19${NASTY}`, type: "journal-article" }];
  const r = await checkReference(parseReference(`Fuchs, R., & Lang, P. (1999). Sleeping habits of urban${NASTY} owls in winter. Journal of Owls, 8, 30-39.`), quick({ fetch: world({ more }).fetch }));
  assert.equal(r.verdict, DETAILS);
  const entry = { number: 1, text: parseReference(`Fuchs${NASTY}, R. (1999). Owls.`).raw, ...r };
  for (const out of [entry.text, r.match.title, r.match.venue, ...r.match.authors, ...r.problems.map((p) => p.text), entryParts(entry).lines.join(), reportHtml([entry], { total: 1 })]) assert.doesNotMatch(out, CONTROL);
  assert.doesNotMatch(JSON.stringify(r), /\\u00|\\b|\\f/);
});
test("control characters of a file are not printed", () => {
  const tool = fileURLToPath(new URL("../skills/footnope/scripts/footnope.mjs", import.meta.url));
  const input = `References\n1. Whitfield, R. T., & Osei, M. K. (2018). Parental ${NASTY}\u001b[2Jnight shifts and the emotional climate of shared breakfasts. Journal of Marriage and Family, 80(4), 912-929.\n2. LeCun, Y., Bengio, Y., & Hinton, G. (2015). Deep learning. Nature, 521(7553), 436-444.\n\nA line${NASTY} that stays here.\n`;
  for (const args of [[], ["--json"], ["--split"]]) {
    const r = spawnSync(process.execPath, ["--import", new URL("./stub.mjs", import.meta.url).href, tool, ...args], { input, encoding: "utf8", env: { ...process.env, FOOTNOPE_CACHE: join(dir, "cli"), NO_COLOR: "1", FORCE_COLOR: "" } });
    assert.match(r.stdout, /Whitfield/);
    assert.match(r.stdout, /that stays here/);
    assert.doesNotMatch(r.stdout + r.stderr, CONTROL);
    assert.doesNotMatch(r.stdout, /\\u00|\\u20/);
  }
});
test("a line break stays a line break, and senseless numbers of signs stop nothing", () => {
  assert.equal(readReferences("References\rLeCun, Y. (2015). Deep learning. Nature, 521(7553), 436-444.\u000cFuchs, R. (1999). Reading habits of urban foxes. Journal of Foxes, 61, 1-9.\u0085Osei, M. (2001). Rain in the city. Journal of Rain, 6, 11-19.").length, 3);
  assert.equal(decode("a &#99999999999; b\tc"), "a b c");
});

const page = { ok: true, status: 200, headers: new Headers({ "content-type": "text/html" }), json: async () => { throw new SyntaxError("Unexpected token <"); }, text: async () => "<!doctype html><title>Welcome to the hotel</title>" };
const silentPage = { ...page, headers: new Headers() };
const wrongForm = { ...silentPage, json: async () => ({ error: "maintenance" }), text: async () => "<feed>cut o" };
const CITED = "Vaswani, A., & Shazeer, N. (2017). Attention is all you need. arXiv:1706.03762.";
for (const [name, answer] of Object.entries({ "a web page": page, "a web page that does not say so": silentPage, "another form": wrongForm, "a web page with status 404": { ...page, ok: false, status: 404 } })) test(`${name} is no answer and is not kept`, async () => {
  const cache = new DiskCache(join(dir, name.replace(/\W/g, "")));
  for (const text of [CITED, "LeCun, Y. (2015). Deep learning. Nature, 521(7553), 436-444. https://doi.org/10.1038/nature14539", "Whitfield, R. T., & Osei, M. K. (2018). Parental work schedules and shared meals. Journal of Marriage and Family, 80(4), 912-929."]) {
    const r = await checkReference(parseReference(text), quick({ cache, fetch: async () => answer }));
    assert.equal(r.verdict, UNCHECKED);
    assert.ok(r.silent.length);
    assert.doesNotMatch(r.reason, /has no paper|not registered|no journal/);
  }
  assert.equal(readdirSync(cache.dir).length, 0);
});
test("a wrong answer that an older version kept is asked again", async () => {
  const cache = new DiskCache(join(dir, "old")), w = world(), url = "https://api.crossref.org/works/10.1038%2Fnature14539";
  cache.set(url, "<!doctype html>");
  const r = await checkReference(parseReference("LeCun, Y., Bengio, Y., & Hinton, G. (2015). Deep learning. Nature, 521(7553), 436-444. https://doi.org/10.1038/nature14539"), quick({ cache, fetch: w.fetch }));
  assert.equal(r.verdict, FOUND);
  assert.ok(w.calls.some((c) => c.url === url));
  assert.equal(cache.get(url).message.title[0], "Deep learning");
});
test("a true answer without a hit still counts", async () => {
  const r = await checkReference(parseReference("Whitfield, R. T., & Osei, M. K. (2018). Parental work schedules and shared meals. Journal of Marriage and Family, 80(4), 912-929."), quick({ fetch: world().fetch }));
  assert.equal(r.verdict, NOT_FOUND);
});

test("page numbers between the lines are dropped, and numbers that belong to an entry are not", () => {
  const A = ["LeCun, Y., Bengio, Y., & Hinton, G. (2015). Deep", "learning. Nature, 521(7553), 436-", "444."], B = ["Fuchs, R. (1999). Reading habits of urban foxes. Journal", "of Marriage and Family, 61,", "1-9."];
  const want = ["LeCun, Y., Bengio, Y., & Hinton, G. (2015). Deep learning. Nature, 521(7553), 436-444.", "Fuchs, R. (1999). Reading habits of urban foxes. Journal of Marriage and Family, 61, 1-9."];
  for (const noise of ["12", "Page 3", "3 of 10", " 4 / 10 "]) for (const [a, b] of [["1. ", "2. "], ["", ""]]) {
    const text = ["References", a + A[0], noise, ...A.slice(1), noise, b + B[0], noise, ...B.slice(1), noise].join("\n");
    assert.deepEqual(readReferences(text).map((r) => r.raw), want, `${noise} ${a}`);
  }
  const split = readReferences(`References\n1. ${A[0]}\nlearning. Nature, 521(7553), 436-\n444\n2. ${B.join("\n")}`);
  assert.equal(split[0].pages, "436-444");
});

test("long and senseless text is read in a moment, and nothing of it passes as an entry", () => {
  const A = "Smith, J. (1990). A study of cats. Journal of Cats, 1(3), 1-9.";
  for (const [name, text] of Object.entries({
    "one line of citations": "In 2021 Smith, J. met (Doe, 2020) and ".repeat(2000), "capitals": `References\n1. ${A}\n2. Smith J. (1990). A study of cats, ${"ACGT".repeat(5000)}`,
    "short lines": `References\n${A}\n${"Aa bb.\n".repeat(1500)}`, "many sentences": `References\n1. ${A}\n2. Smith J. (1990). ${"A b. ".repeat(4000)}`,
  })) {
    const start = performance.now(), refs = readReferences(text);
    assert.ok(performance.now() - start < 5000, name);
    assert.deepEqual(refs.map((r) => r.raw), name === "one line of citations" ? [] : [A], name);
  }
});
test("a short run of capitals does not stop the reader either", () => {
  const start = performance.now();
  readReferences(`References\n1. Smith J. (1990). A study of cats, ${"ACGT".repeat(12)}`);
  assert.ok(performance.now() - start < 1500);
});
