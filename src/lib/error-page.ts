import { makeReference } from "./error-cause";

/**
 * Last-resort page, served when SSR itself throws so the app shell can never
 * render. It has to stand alone: no React, no imports at runtime, no network.
 *
 * What changed from the previous version, and why:
 *  - it no longer claims "something went wrong on our end" when the device is
 *    simply offline; the script checks that first and rewrites the heading
 *  - it retries on its own (5s, 15s, 40s) with a visible countdown, because a
 *    backend restart is exactly the case where waiting fixes it and asking the
 *    user to keep tapping is pointless
 *  - it follows the OS theme, so a dark-mode phone does not get a white flash
 *  - it carries a short reference that is also written to the server log
 */
export function renderErrorPage(options: { reference?: string } = {}): string {
  const reference = options.reference ?? makeReference();

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>This page didn't load</title>
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="robots" content="noindex" />
    <style>
      :root {
        color-scheme: light dark;
        --bg: #fafafa;
        --fg: #111111;
        --muted: #4b5563;
        --line: #d1d5db;
        --card: #ffffff;
        --primary: #111111;
        --primary-fg: #ffffff;
      }
      @media (prefers-color-scheme: dark) {
        :root {
          --bg: #0b0b0c;
          --fg: #f4f4f5;
          --muted: #a1a1aa;
          --line: #27272a;
          --card: #131316;
          --primary: #f4f4f5;
          --primary-fg: #111111;
        }
      }
      * { box-sizing: border-box; }
      body {
        font: 15px/1.55 system-ui, -apple-system, "Segoe UI", sans-serif;
        background: var(--bg);
        color: var(--fg);
        display: grid;
        place-items: center;
        min-height: 100vh;
        margin: 0;
        padding: 1.5rem;
        -webkit-text-size-adjust: 100%;
      }
      .card {
        max-width: 27rem;
        width: 100%;
        text-align: center;
        padding: 2rem 1.5rem;
        border: 1px solid var(--line);
        border-radius: 1rem;
        background: var(--card);
      }
      .mark {
        width: 2.25rem; height: 2.25rem; margin: 0 auto 1rem;
        border-radius: 999px; border: 1px solid var(--line);
        display: grid; place-items: center; color: var(--muted); font-size: 1rem;
      }
      h1 { font-size: 1.125rem; margin: 0 0 0.5rem; letter-spacing: -0.01em; }
      p { color: var(--muted); margin: 0 0 1.25rem; font-size: 0.9375rem; }
      .actions { display: flex; gap: 0.5rem; justify-content: center; flex-wrap: wrap; }
      a, button {
        padding: 0.55rem 1rem; border-radius: 0.5rem; font: inherit;
        cursor: pointer; text-decoration: none; border: 1px solid transparent;
        min-height: 2.5rem;
      }
      .primary { background: var(--primary); color: var(--primary-fg); }
      .secondary { background: transparent; color: var(--fg); border-color: var(--line); }
      .status {
        margin: 1.25rem 0 0; font-size: 0.8125rem; color: var(--muted);
        min-height: 1.25rem;
      }
      .ref {
        margin: 0.75rem 0 0; font-size: 0.75rem; color: var(--muted);
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      }
      button:focus-visible, a:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
    </style>
  </head>
  <body>
    <main class="card" role="alert" aria-live="polite">
      <div class="mark" aria-hidden="true">!</div>
      <h1 id="title">This page didn't load</h1>
      <p id="body">Something went wrong while rendering this page. Retrying usually clears it.</p>
      <div class="actions">
        <button class="primary" id="retry" type="button">Try again</button>
        <a class="secondary" href="/">Go home</a>
      </div>
      <p class="status" id="status"></p>
      <p class="ref">Reference ${reference}</p>
    </main>
    <script>
      (function () {
        var title = document.getElementById("title");
        var body = document.getElementById("body");
        var status = document.getElementById("status");
        var retry = document.getElementById("retry");
        var waits = [5000, 15000, 40000];
        var attempt = 0;
        var timer = null;

        function reload() {
          window.location.reload();
        }

        retry.addEventListener("click", reload);

        function countdown(ms, next) {
          var left = Math.round(ms / 1000);
          status.textContent = "Retrying in " + left + "s (" + (attempt + 1) + " of " + waits.length + ")";
          timer = window.setInterval(function () {
            left -= 1;
            if (left > 0) {
              status.textContent = "Retrying in " + left + "s (" + (attempt + 1) + " of " + waits.length + ")";
              return;
            }
            window.clearInterval(timer);
            timer = null;
            next();
          }, 1000);
        }

        function scheduleRetry() {
          if (attempt >= waits.length) {
            status.textContent = "Still not loading. Try again in a minute, or quote the reference below.";
            return;
          }
          countdown(waits[attempt], function () {
            attempt += 1;
            reload();
          });
        }

        function applyOffline() {
          title.textContent = "You're offline";
          body.textContent = "Your device has lost its connection, so nothing could load. Your account is fine. We'll reconnect the moment the network is back.";
          retry.textContent = "Retry now";
        }

        if (navigator.onLine === false) {
          applyOffline();
          window.addEventListener("online", reload);
        } else {
          scheduleRetry();
        }

        window.addEventListener("offline", function () {
          if (timer) { window.clearInterval(timer); timer = null; }
          applyOffline();
        });
      })();
    </script>
  </body>
</html>`;
}
