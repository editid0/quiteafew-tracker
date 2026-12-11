#!/usr/bin/env node
// Checks a tracking script against the published list of every version (releases.json):
//   npx quiteafew-verify https://stats.example.com/script.js   the script a website loads
//   npx quiteafew-verify dist/script.js                         a file, such as your own build (npm run build)
// The server adds a one-line banner naming the instance; it isn't part of the hash, so it's dropped first.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const target = process.argv[2] ?? new URL("./dist/script.js", import.meta.url).pathname;
const releases = JSON.parse(readFileSync(new URL("./releases.json", import.meta.url), "utf8"));
let code = /^https?:\/\//.test(target) ? await (await fetch(target)).text() : readFileSync(target, "utf8");
if (code.startsWith("/*") || code.startsWith("//")) code = code.slice(code.indexOf("\n") + 1);
const sha256 = createHash("sha256").update(code).digest("hex");
const match = releases.find((r) => r.sha256 === sha256);
if (match) {
  console.log(`${target}\nsha256 ${sha256}\nmatches the release of ${match.date}`);
} else {
  console.error(`${target}\nsha256 ${sha256}\nmatches no published release (see releases.json)`);
  process.exit(1);
}
