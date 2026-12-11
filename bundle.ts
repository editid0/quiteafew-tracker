import { createHash } from "node:crypto";
import { build, transform } from "esbuild";

/**
 * Builds the tracking script in memory. `minified` is what websites load (dist/script.js); `readable` is the same
 * code unminified, without types or comments, for people who want to read what runs.
 * Deterministic for a given source and lockfile, so anyone can rebuild it and compare hashes (releases.json).
 */
export async function bundleTracker(): Promise<{ minified: string; readable: string }> {
  const run = async (minify: boolean) =>
    (
      await build({
        entryPoints: [new URL("./src/main.ts", import.meta.url).pathname],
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

/**
 * The script's fingerprint as published: SHA-256 in hex, as shasum prints it. Of the built script only: the collector
 * adds a one-line banner naming the instance, so a hash of the whole response (such as Subresource Integrity's)
 * differs per instance.
 */
export function scriptHashes(code: string): { sha256: string; bytes: number } {
  return { sha256: createHash("sha256").update(code).digest("hex"), bytes: Buffer.byteLength(code) };
}

export type TrackerRelease = { date: string; sha256: string; bytes: number };
