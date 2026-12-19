import { mkdirSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { bundleAll, SCRIPTS } from "./bundle";

const built = await bundleAll();
mkdirSync(new URL("./dist", import.meta.url), { recursive: true });
for (const name of SCRIPTS) {
  const { minified, readable } = built[name];
  writeFileSync(new URL(`./dist/${name}`, import.meta.url), minified);
  writeFileSync(new URL(`./dist/${name.replace(/\.js$/, ".readable.js")}`, import.meta.url), readable);
  console.log(`${name}: ${minified.length} bytes, ${gzipSync(minified).length} bytes gzipped`);
}
