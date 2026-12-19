import { createHash } from "node:crypto";
import { build, transform } from "esbuild";

export const SCRIPTS = [
  "script.js",
  "banner.js",
  "ux.js",
  "feedback.js",
  "badge.js",
  "media.js",
  "forms.js",
  "experiments.js",
  "search.js",
] as const;
export type ScriptName = (typeof SCRIPTS)[number];

const ENTRY: Record<ScriptName, string> = {
  "script.js": "./src/main.ts",
  "banner.js": "./src/banner-main.ts",
  "ux.js": "./src/ux-main.ts",
  "feedback.js": "./src/feedback-main.ts",
  "badge.js": "./src/badge-main.ts",
  "media.js": "./src/media-main.ts",
  "forms.js": "./src/forms-main.ts",
  "experiments.js": "./src/experiments-main.ts",
  "search.js": "./src/search-main.ts",
};

/**
 * Builds one script in memory. `minified` is what websites load (dist/<name>); `readable` is the same code
 * unminified, without types or comments, for people who want to read what runs.
 * Deterministic for a given source and lockfile, so anyone can rebuild it and compare hashes (releases.json).
 */
export async function bundleScript(name: ScriptName): Promise<{ minified: string; readable: string }> {
  const run = async (minify: boolean) =>
    (
      await build({
        entryPoints: [new URL(ENTRY[name], import.meta.url).pathname],
        bundle: true,
        minify,
        format: "iife",
        target: ["es2018", "safari13"],
        write: false,
        legalComments: "none",
      })
    ).outputFiles[0]!.text;
  // esbuild keeps comments inside expressions; drop every comment-only line, then check it still parses.
  const readable = (await run(false)).replace(/^[ \t]*\/\/.*\n/gm, "");
  await transform(readable, { loader: "js" });
  return { minified: await run(true), readable };
}

/** The tracking script (script.js). */
export const bundleTracker = () => bundleScript("script.js");

/** Every script: script.js and the optional companions (banner.js, ux.js, feedback.js, badge.js, media.js, forms.js, experiments.js, search.js). */
export async function bundleAll(): Promise<Record<ScriptName, { minified: string; readable: string }>> {
  const built = await Promise.all(SCRIPTS.map(async (name) => [name, await bundleScript(name)] as const));
  return Object.fromEntries(built) as Record<ScriptName, { minified: string; readable: string }>;
}

/**
 * The script's fingerprint as published: SHA-256 in hex, as shasum prints it. Of the built script only: the collector
 * adds a one-line banner naming the instance, so a hash of the whole response (such as Subresource Integrity's)
 * differs per instance.
 */
export function scriptHashes(code: string): { sha256: string; bytes: number } {
  return { sha256: createHash("sha256").update(code).digest("hex"), bytes: Buffer.byteLength(code) };
}

/** One published version of a script. `script` is omitted for script.js (the entries from before the companions). */
export type TrackerRelease = { date: string; script?: ScriptName; sha256: string; bytes: number };
