// Keeps the answers of the services on disk, so that nobody is asked twice.
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const defaultDir = () => process.env.FOOTNOPE_CACHE || (process.platform === "win32" && process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, "footnope", "cache") : join(process.env.XDG_CACHE_HOME || join(homedir(), ".cache"), "footnope"));

export class DiskCache {
  constructor(dir = defaultDir(), days = 30) { this.dir = dir instanceof URL ? fileURLToPath(dir) : dir; this.age = days * 864e5; mkdirSync(this.dir, { recursive: true }); this.sweep(); }
  // The questions tell what somebody has read, so old ones do not stay.
  sweep() {
    for (const f of readdirSync(this.dir)) if (/^[\da-f]{32}\.json$/.test(f)) try { if (Date.now() - statSync(join(this.dir, f)).mtimeMs > this.age) unlinkSync(join(this.dir, f)); } catch { /* somebody else was faster */ }
  }
  file(key) { return join(this.dir, createHash("sha256").update(key).digest("hex").slice(0, 32) + ".json"); }
  get(key) {
    const f = this.file(key);
    try { return Date.now() - statSync(f).mtimeMs > this.age ? undefined : JSON.parse(readFileSync(f, "utf8")).value; } catch { return undefined; }
  }
  set(key, value) { try { writeFileSync(this.file(key), JSON.stringify({ key, value })); } catch { /* a full disk must not stop the check */ } }
}
