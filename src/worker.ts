/**
 * The Worker entry. The game is a single-player browser game, so static files do all the work and
 * this only answers paths that are not files: page requests get the game, everything else a 404.
 */

import type { Env } from "./env";

export default {
    async fetch(request: Request, env: Env): Promise<Response> {
        if (request.method === "GET" && request.headers.get("Accept")?.includes("text/html")) {
            return env.ASSETS.fetch(new Request(new URL("/", request.url), request));
        }
        return new Response("not found", { status: 404 });
    },
} satisfies ExportedHandler<Env>;
