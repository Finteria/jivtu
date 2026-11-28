// Prints every French text the site speaks, one JSON list (used by tools/make-audio.sh and the tests).
// usage: node tools/texts.mjs
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export function allTexts() {
  const ctx = vm.createContext({ localStorage: { getItem: () => null, setItem() {} }, addEventListener() {}, console });
  ctx.window = ctx;
  const run = (p) => vm.runInContext(readFileSync(join(ROOT, p), "utf8"), ctx, { filename: p });
  run("shared/kit.js");
  for (const f of readdirSync(join(ROOT, "apps/sons/decks")).sort()) run(`apps/sons/decks/${f}`);
  run("apps/sons/data/road-trip.js");
  run("shared/race.js");
  return ctx.Race.texts(ctx.Jiv.decks, ctx.ROAD_TRIP);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) process.stdout.write(JSON.stringify(allTexts(), null, 1) + "\n");
