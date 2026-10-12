// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsConfigPaths, nitro (build-only using cloudflare as a default target),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsConfigPaths, nitro (build-only using cloudflare as a default target),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
import path from "node:path";
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { mcpPlugin } from "@lovable.dev/mcp-js/stacks/tanstack/vite";
import { VitePWA } from "vite-plugin-pwa";
import { loadEnv } from "vite";
import type { Plugin } from "vite";

// Load all env vars (no prefix) into process.env for server-side code only.
// Do NOT add these to envDefine — that would leak secrets to the client.
const serverEnv = loadEnv(process.env.NODE_ENV ?? "development", process.cwd(), "");
Object.assign(process.env, serverEnv);

// Nitro builds multiple Vite environments with a shared config. vite-plugin-pwa
// otherwise regenerates sw.js from both client and SSR closeBundle hooks, which
// can overwrite the deployable worker with an incomplete asset list.
function generatePwaWorkerForClientOnly(): Plugin {
  return {
    name: "pixelabs:client-only-pwa-worker",
    apply: "build",
    configResolved(config) {
      const pwaBuildPlugin = config.plugins.find(
        (plugin) => plugin.name === "vite-plugin-pwa:build",
      );
      const closeBundle = pwaBuildPlugin?.closeBundle;
      if (!pwaBuildPlugin || !closeBundle || typeof closeBundle === "function") return;

      const handler = closeBundle.handler;
      if (typeof handler !== "function") return;

      pwaBuildPlugin.closeBundle = {
        ...closeBundle,
        handler(error) {
          if (this.environment?.name !== "client") return;
          return handler.call(this, error);
        },
      };
    },
  };
}

// react-email's bundled htmlparser2 imports the legacy `entities/lib/*.js` paths
// from entities v4. parse5 (also in the graph) imports the new `entities/decode`
// / `entities/escape` paths from entities v6+. Keep the hoisted `entities` at v6
// to satisfy parse5, and route only the legacy v4 deep imports to a separately
// installed `entities-v4` (npm alias of entities@4.5.0).
export default defineConfig({
  tanstackStart: {
    server: { entry: "server" },
  },
  vite: {
    build: {
      // Ship modern JavaScript only. The default target adds downlevel
      // transpilation plus runtime helpers that every visitor downloads and
      // PageSpeed reports as "legacy JavaScript".
      target: "es2020",
      cssTarget: "chrome100",
    },
    plugins: [
      mcpPlugin(),
      // Offline support. The generated worker also loads the push handlers so a
      // single registration covers both offline caching and notifications.
      VitePWA({
        outDir: ".output/public",
        registerType: "autoUpdate",
        injectRegister: null,
        manifest: false,
        devOptions: { enabled: false },
        workbox: {
          importScripts: ["/push-sw.js"],
          globPatterns: ["**/*.{js,css,woff2,png,svg,ico}"],
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          runtimeCaching: [
            {
              // HTML navigations are NEVER cached. The previous NetworkFirst
              // rule (4s timeout) served days-old HTML whenever the network
              // was slower than the timeout — resurrecting already-fixed
              // auth bugs for returning visitors. Navigations now always go
              // to the network (which also sends Cache-Control: no-store for
              // HTML — see src/server.ts).
              //
              // Hashed build assets are immutable — safe to serve cache-first.
              urlPattern: ({ url, request }: { url: URL; request: Request }) =>
                url.origin === self.location.origin &&
                url.pathname.startsWith("/assets/") &&
                (request.destination === "script" || request.destination === "style"),
              handler: "CacheFirst",
              options: {
                cacheName: "pixelabs-assets",
                expiration: { maxEntries: 120, maxAgeSeconds: 60 * 60 * 24 * 30 },
              },
            },
            {
              urlPattern: ({ request }: { request: Request }) => request.destination === "image",
              handler: "StaleWhileRevalidate",
              options: {
                cacheName: "pixelabs-images",
                expiration: { maxEntries: 80, maxAgeSeconds: 60 * 60 * 24 * 7 },
              },
            },
          ],
        },
      }),
      generatePwaWorkerForClientOnly(),
    ],
    resolve: {
      alias: [
        {
          find: /^entities\/lib\/decode\.js$/,
          replacement: path.resolve(__dirname, "node_modules/entities-v4/lib/decode.js"),
        },
        {
          find: /^entities\/lib\/encode\.js$/,
          replacement: path.resolve(__dirname, "node_modules/entities-v4/lib/encode.js"),
        },
      ],
    },
  },
});
