// What is not clearly a reference list may be private. Nothing of it may leave the computer before somebody agrees.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { parseReference, readReferences } from "../skills/footnope/scripts/parse.mjs";
import { world } from "./world.mjs";

const LECUN = "LeCun, Y., Bengio, Y., & Hinton, G. (2015). Deep learning. Nature, 521(7553), 436-444. https://doi.org/10.1038/nature14539";
const STORY = `The patient, Maria Keller, was admitted on 3 March 2023 and told us that her employer had dismissed her.

In 2021 her brother reported the family to the police, and the file was closed without charges.

We compared this with earlier work (Beck, 1961) and found the same pattern in 2024.`;
const MEMO = `Confidential case report\n\n${STORY}\n\n${LECUN}\n`;

const tool = fileURLToPath(new URL("../skills/footnope/scripts/footnope.mjs", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "footnope-private-"));
after(() => rmSync(dir, { recursive: true, force: true }));
let n = 0;
function run(args, input) {
  const log = join(dir, `log${++n}`);
  const r = spawnSync(process.execPath, ["--import", new URL("./stub.mjs", import.meta.url).href, tool, ...args], { input, encoding: "utf8", env: { ...process.env, FOOTNOPE_CACHE: join(dir, `cache${n}`), FOOTNOPE_LOG: log, NO_COLOR: "1" } });
  return { ...r, sent: existsSync(log) ? readFileSync(log, "utf8") : "" };
}

test("command line: a memo is shown and not sent", () => {
  const r = run([], MEMO);
  assert.equal(r.sent, "");
  assert.equal(r.status, 2);
  assert.match(r.stderr, /no clear reference list[^]*LeCun[^]*--yes/);
  assert.doesNotMatch(r.stderr, /Keller|police/);
});
test("command line: programs hear that nothing was sent", () => {
  const r = run(["--json"], MEMO), said = JSON.parse(r.stdout);
  assert.equal(r.sent, "");
  assert.equal(r.status, 2);
  assert.equal(said.sent, false);
  assert.deepEqual(said.entries, [LECUN]);
});
test("command line: --yes sends the entries and nothing of the text around them", () => {
  const r = run(["--yes"], MEMO);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.sent, /10\.1038\/nature14539/);
  assert.doesNotMatch(r.sent, /Keller|police|Beck/);
});
test("command line: a list with a heading needs no question, and the text before it stays here", () => {
  for (const heading of ["References", "Works consulted", "Selected bibliography", "Further reading"]) {
    const r = run([], MEMO.replace(LECUN, `${heading}\n\n${LECUN}`));
    assert.equal(r.status, 0, heading);
    assert.match(r.sent, /nature14539/);
    assert.doesNotMatch(r.sent, /Keller|police|Beck/);
  }
});

test("web page: a memo is shown with a button, and nothing is sent before it is pressed", async () => {
  const w = world(), els = {};
  const element = () => ({ textContent: "", innerHTML: "", hidden: false, children: [], firstChild: { textContent: "" }, classList: { toggle() {} }, focus() {}, setSelectionRange() {}, replaceChildren(...c) { this.children = c; } });
  Object.assign(globalThis, { fetch: w.fetch, addEventListener() {}, scrollTo() {}, document: { getElementById: (id) => (els[id] ??= element()), createElement: element } });
  await import("../site/page.mjs");
  document.getElementById("list").value = MEMO;
  els.go.onclick();
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(w.calls.length, 0);
  assert.equal(els.send.hidden, false);
  assert.match(els.sum.textContent, /Nothing has been sent yet/);
  assert.deepEqual(els.refs.children.map((li) => li.firstChild.textContent), [LECUN]);
  await els.send.onclick();
  assert.ok(w.calls.length > 0);
  assert.equal(els.send.hidden, true);
  for (const c of w.calls) assert.doesNotMatch(decodeURIComponent(c.url), /Keller|police|Beck/);
});

const BECK = "Beck, A. T. (1961). An inventory for measuring depression. Archives of General Psychiatry, 4(6), 561-571.";
const private_ = {
  "a sentence before an entry": `The patient Maria Keller sleeps badly.\n${BECK}`,
  "a sentence after an entry": `${BECK}\nThe patient Maria Keller sleeps badly.`,
  "a line about a person with a year": `Maria Keller lives in Basel since 2021 and works at the bank.\n\n${BECK}`,
  "a story that cites": `In 2021 Maria Keller was admitted to the clinic (Beck, 1961) and told us about her employer, see Hayek (1945).\n\n${BECK}`,
  "a story with a DOI and a volume": `We told Maria Keller that her symptoms were known since 1961 (Archives, 4(6), 561-571, https://doi.org/10.1038/nature14539).\n\n${BECK}`,
  "notes that begin like an author": "Keller, M. moved to Basel in 2021.\nKeller, M. lost the flat in 2022.",
  "a numbered list of people": "1. Maria Keller, 34, lost her job in 2021.\n2. Peter Lang, 40, was dismissed in 2022.",
};
for (const [name, text] of Object.entries(private_)) test(`not taken for a clear list: ${name}`, () => {
  const r = readReferences(text);
  assert.equal(r.clear, false);
  if (!/^1\./.test(text)) assert.doesNotMatch(r.map((x) => x.raw).join(), /Keller/);
});
test("inside a list, sentences are left out and named", () => {
  const r = readReferences(`References\n${BECK}\nThe patient Maria Keller sleeps badly.\n${LECUN}\nMaria Keller lives in Basel since 2021 and works at the bank.`);
  assert.equal(r.clear, true);
  assert.equal(r.length, 2);
  assert.equal(r.skipped.length, 2);
  assert.match(r.skipped.join(), /sleeps badly.*lives in Basel/);
});
test("a remark in the same line as an entry is not part of the question to the services", () => {
  assert.equal(parseReference(`${BECK} The patient Maria Keller sleeps badly.`).query, BECK.slice(0, -1));
  assert.equal(parseReference(BECK).query, BECK);
});
test("a list without a heading is clear when it has nothing but entries", () => assert.equal(readReferences(`${BECK}\n${LECUN}`).clear, true));
