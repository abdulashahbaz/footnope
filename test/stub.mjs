import { world } from "./world.mjs";
globalThis.fetch = world().fetch;
