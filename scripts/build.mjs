/**
 * Produce the two things the deploy consumes:
 *
 *   dist/worker/index.js  — the bundled Worker
 *   dist/client/**        — the static files plus client.js, bundled from src/client/0-main.ts
 *
 * The deploy discovers the entry itself and rewrites `wrangler.jsonc` from
 * trusted metadata, so these PATHS are the contract — not this repo's config.
 * `cloudflare:workers` stays external: it is a runtime module, not a package.
 */

import { cp, mkdir, rm } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const app = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = resolve(app, "dist");

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

const result = await Bun.build({
    entrypoints: [resolve(app, "src/worker.ts")],
    outdir: resolve(dist, "worker"),
    naming: "index.js",
    target: "browser",
    format: "esm",
    // Keep the runtime module unresolved; bundling it would break the DO class.
    external: ["cloudflare:workers"],
    // Readable stack traces in Workers Logs are worth more than a few saved KB for
    // a game this size.
    minify: false,
    sourcemap: "none",
});

if (!result.success) {
    for (const log of result.logs) {
        console.error(log);
    }
    throw new Error("worker bundle failed");
}

// The game. Never minified, and shipped with a source map, so it can be read and fixed in the browser.
const client = await Bun.build({
    entrypoints: [resolve(app, "src/client/0-main.ts")],
    outdir: resolve(dist, "client"),
    naming: { entry: "client.js", chunk: "[name]-[hash].js" },
    target: "browser",
    format: "esm",
    splitting: true,
    minify: false,
    sourcemap: "linked",
});

if (!client.success) {
    for (const log of client.logs) {
        console.error(log);
    }
    throw new Error("client bundle failed");
}

await cp(resolve(app, "public"), resolve(dist, "client"), { recursive: true });

console.log("built dist/worker/index.js + dist/client/");
