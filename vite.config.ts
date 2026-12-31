import { defineConfig } from "vite";

export default defineConfig({
    base: "",
    // publicDir: "public",
    server: {
        port: 3000,
    },
    build: {
        outDir: "dist",
        emptyOutDir: true,
        // Readable stack traces in the browser are worth more than a few saved KB for a game this size.
        minify: false,
        sourcemap: true,
    },
});
