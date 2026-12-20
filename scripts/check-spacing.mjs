// Fails when a Tailwind spacing class is off the scale: 4, 8, 12, 16, 24, 32, 48, 64 px.
// Checks padding, margin, gap, space-x/y and inset offsets. Sizes (w-, h-, size-) are not checked.
// 0, px and 0.5 (2px hairline) are allowed. Run: node scripts/check-spacing.mjs
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const OK = new Set(["0", "px", "0.5", "1", "2", "3", "4", "6", "8", "12", "16", "auto", "full"]);
const PROP = "(?:p[xytblrse]?|m[xytblrse]?|gap(?:-x|-y)?|space-[xy]|inset(?:-x|-y)?|top|bottom|left|right)";
const RE = new RegExp(`(?<![\\w-])-?${PROP}-(\\d+(?:\\.\\d+)?|px|auto|full|\\[[^\\]\\s]+\\]|[a-z][\\w-]*)(?![\\w.\\[-])`, "g");
const SKIP_WORD = /^(?:x|y|\d+\/\d+)$/;

const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(js|css)$/.test(name)) files.push(p);
  }
};
["pages", "components", "styles"].forEach(walk);

let bad = 0;
for (const f of files) {
  readFileSync(f, "utf8").split("\n").forEach((line, i) => {
    for (const m of line.matchAll(RE)) {
      const v = m[1];
      if (m[0].startsWith("-")) continue; // negative offsets are handle geometry
      if (/^(?:top|bottom|left|right|inset)-/.test(m[0]) && +v >= 20) continue; // large offsets are panel and rail positions
      if (v.startsWith("[") && /^(?:top|bottom|left|right|inset|m[rltb]?)-/.test(m[0])) continue; // layout offsets and panel widths
      if (OK.has(v) || SKIP_WORD.test(v)) continue;
      if (/^[a-z]/.test(v)) continue; // named tokens such as p-tap, top-bar
      if (v.startsWith("[")) {
        const px = /^\[(\d+(?:\.\d+)?)px\]$/.exec(v);
        const rem = /^\[(\d+(?:\.\d+)?)rem\]$/.exec(v);
        const n = px ? +px[1] : rem ? +rem[1] * 16 : null;
        if (n === null || [0, 1, 2, 4, 8, 12, 16, 24, 32, 48, 64].includes(n)) continue; // calc, var, env: left alone
      }
      console.log(`${f}:${i + 1}  ${m[0]}`);
      bad++;
    }
  });
}
console.log(bad ? `${bad} off-scale spacing class(es)` : "spacing ok");
process.exit(bad ? 1 : 0);
