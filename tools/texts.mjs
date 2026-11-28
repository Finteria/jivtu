// Prints every French text the game speaks, one JSON list (used by tools/make-audio.sh and the tests).
// usage: node tools/texts.mjs
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export function allTexts() {
  const ctx = vm.createContext({});
  ctx.window = ctx;
  vm.runInContext(readFileSync(join(ROOT, "game/rules.js"), "utf8"), ctx, { filename: "game/rules.js" });
  const plain = (s) => String(s).replace(/[\[\]]/g, "");
  const out = new Set();
  for (const s of Object.values(ctx.SOUNDS)) if (s.word) out.add(s.word);
  for (const r of ctx.RULES) {
    for (const [w] of r.examples) out.add(w);
    for (const it of r.items) {
      if (it.t === "hear") [it.a, ...it.d].forEach((x) => out.add(x));
      else out.add(plain(it.w));
    }
  }
  return [...out];
}
if (process.argv[1] === fileURLToPath(import.meta.url)) process.stdout.write(JSON.stringify(allTexts(), null, 1) + "\n");
