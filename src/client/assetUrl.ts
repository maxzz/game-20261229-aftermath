/// <reference types="vite/client" />
/**
 * Resolves a file from `public/` against the deployed base, so the game works
 * both at the domain root and in a subfolder (e.g. example.com/games/aftermath/).
 * Pass the path without a leading slash, e.g. "assets/music.mp3".
 */
export function assetUrl(path: string): string {
    const base = new URL(import.meta.env.BASE_URL, document.baseURI);
    return new URL(path.replace(/^\/+/, ""), base).href;
}
