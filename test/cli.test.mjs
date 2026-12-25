import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";

const tool = fileURLToPath(new URL("../skills/footnope/scripts/footnope.mjs", import.meta.url));
const stub = new URL("./stub.mjs", import.meta.url).href;
const dir = mkdtempSync(join(tmpdir(), "footnope-test-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const run = (args, input = "") => spawnSync(process.execPath, ["--import", stub, tool, ...args], { input, encoding: "utf8", env: { ...process.env, FOOTNOPE_CACHE: join(dir, "cache"), FORCE_COLOR: "", NO_COLOR: "1", OPENALEX_API_KEY: "" } });

const list = `References
LeCun, Y., Bengio, Y., & Hinton, G. (2015). Deep learning. Nature, 521(7553), 436-444. https://doi.org/10.1038/nature14539
Whitfield, R. T., & Osei, M. K. (2018). Parental night shifts and the emotional climate of shared breakfasts. Journal of Marriage and Family, 80(4), 912-929.
`;
test("a list with one invented entry", () => {
  const file = join(dir, "refs.txt"), html = join(dir, "report.html");
  writeFileSync(file, list);
  const r = run([file, "--html", html]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stdout, /1 found {3}0 with wrong details {3}1 not found {3}0 could not be checked/);
  assert.match(r.stdout, /A person has to check before anybody is accused/);
  const page = readFileSync(html, "utf8");
  assert.match(page, /class="no"/);
  assert.doesNotMatch(page, /<script|<link|src=/);
});
test("JSON for programs, and the answers are kept", () => {
  const r = JSON.parse(run(["--json"], list).stdout);
  assert.deepEqual(r.entries.map((e) => e.verdict), ["found", "not found"]);
  assert.match(r.caution, /not a proof/);
});
test("--split asks nobody", () => assert.match(run(["--split"], list).stdout, /2 {2}Whitfield/));
test("helpful errors", () => {
  assert.match(run(["nothing.txt"]).stderr, /there is no file nothing\.txt/);
  assert.match(run(["--wat"]).stderr, /--wat is not an option/);
  assert.equal(run([], " ").status, 2);
});
