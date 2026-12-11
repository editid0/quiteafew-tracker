import { mkdirSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { bundleTracker } from "./bundle";

const { minified, readable } = await bundleTracker();
mkdirSync(new URL("./dist", import.meta.url), { recursive: true });
writeFileSync(new URL("./dist/script.js", import.meta.url), minified);
writeFileSync(new URL("./dist/script.readable.js", import.meta.url), readable);
console.log(`tracker: ${minified.length} bytes, ${gzipSync(minified).length} bytes gzipped`);
