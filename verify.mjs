#!/usr/bin/env node
// Checks a tracking script against the published list of every version (releases.json):
//   npx quiteafew-verify https://stats.example.com/script.js   the script a website loads
//   npx quiteafew-verify https://stats.example.com/banner.js   an optional companion script (banner.js, feedback.js, ...)
//   npx quiteafew-verify dist/script.js                         a file, such as your own build (npm run build)
// The server adds a one-line banner naming the instance; it isn't part of the hash, so it's dropped first (only when
// it is exactly that banner).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const target = process.argv[2] ?? new URL("./dist/script.js", import.meta.url).pathname;
const releases = JSON.parse(readFileSync(new URL("./releases.json", import.meta.url), "utf8"));
let code = /^https?:\/\//.test(target) ? await (await fetch(target)).text() : readFileSync(target, "utf8");
// Only the exact banner is dropped: one `/*! … */` comment with nothing after it on the line. Anything else on the
// first line (such as code after the comment) stays and is hashed, so it can't slip past the check.
const banner = /^\/\*! [^\n*]*\*\/\r?\n/.exec(code);
if (banner) code = code.slice(banner[0].length);
else if (code.startsWith("/*") || code.startsWith("//")) {
  console.error(`${target}\nthe first line isn't the expected banner (/*! … */ alone on its line); not verified`);
  process.exit(1);
}
const sha256 = createHash("sha256").update(code).digest("hex");
const match = releases.find((r) => r.sha256 === sha256);
if (match) {
  // Entries without a `script` field are script.js, as published before the companion scripts.
  console.log(`${target}\nsha256 ${sha256}\nmatches the ${match.script ?? "script.js"} release of ${match.date}`);
} else {
  console.error(`${target}\nsha256 ${sha256}\nmatches no published release (see releases.json)`);
  process.exit(1);
}
