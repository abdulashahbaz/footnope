import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Keeps every answer for good, so that a benchmark run can be repeated without asking again.
export class DiskCache {
  constructor(dir) { this.dir = dir instanceof URL ? fileURLToPath(dir) : dir; mkdirSync(this.dir, { recursive: true }); }
  file(key) { return join(this.dir, createHash("sha256").update(key).digest("hex").slice(0, 32) + ".json"); }
  get(key) { try { return JSON.parse(readFileSync(this.file(key), "utf8")).value; } catch { return undefined; } }
  set(key, value) { writeFileSync(this.file(key), JSON.stringify({ key, value })); }
}
