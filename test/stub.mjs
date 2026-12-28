// Replaces the network for the tests of the command line tool. With FOOTNOPE_LOG every address is written down.
import { appendFileSync } from "node:fs";
import { world } from "./world.mjs";
const { fetch } = world();
globalThis.fetch = (url, init) => { if (process.env.FOOTNOPE_LOG) appendFileSync(process.env.FOOTNOPE_LOG, `${decodeURIComponent(url)}\n`); return fetch(url, init); };
