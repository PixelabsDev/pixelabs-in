import { makeReference } from "./error-cause";

/**
 * Last-resort page, served when SSR itself throws so the app shell can never
 * render. It has to stand alone: no React, no imports at runtime, no network.
 *
 * Design notes (it should feel like the rest of the product, not a bare fallback):
 *  - the icon, spacing and card mirror the in-app error boundary
 *  - a thin progress bar shows the automatic retry instead of a bare number
 *  - it follows prefers-color-scheme, so dark-mode phones get no white flash
 *  - offline is detected first and rewrites the heading, because a dead
 *    connection is not the server's fault and the old copy implied it was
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
        --muted: #52525b;
        --faint: #a1a1aa;
        --line: #e4e4e7;
        --card: #ffffff;
        --primary: #111111;
        --primary-fg: #ffffff;
        --track: #e4e4e7;
        --fill: #3f3f46;
      }
      @media (prefers-color-scheme: dark) {
        :root {
          --bg: #09090b;
          --fg: #fafafa;
          --muted: #a1a1aa;
          --faint: #71717a;
          --line: #27272a;
          --card: #111113;
          --primary: #fafafa;
          --primary-fg: #111111;
          --track: #27272a;
          --fill: #d4d4d8;
        }
      }
      * { box-sizing: border-box; }
      html, body { height: 100%; }
      body {
        margin: 0;
        padding: 2.5rem 1rem;
        background: var(--bg);
        color: var(--fg);
        font: 15px/1.55 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
        display: grid;
        place-items: center;
        -webkit-text-size-adjust: 100%;
      }
      .card {
        width: 100%;
        max-width: 24rem;
        padding: 1.75rem;
        text-align: center;
        background: var(--card);
        border: 1px solid var(--line);
        border-radius: 1rem;
        box-shadow: 0 1px 2px rgb(0 0 0 / 0.04);
      }
      .icon {
        width: 2.75rem;
        height: 2.75rem;
        margin: 0 auto;
        display: grid;
        place-items: center;
        border: 1px solid var(--line);
        border-radius: 999px;
        color: var(--muted);
      }
      .icon svg { width: 1.375rem; height: 1.375rem; }
      h1 {
        margin: 1rem 0 0;
        font-size: 1.0625rem;
        line-height: 1.4;
        letter-spacing: -0.01em;
      }
      p { margin: 0.5rem 0 0; color: var(--muted); font-size: 0.875rem; }
      .actions { display: flex; gap: 0.5rem; margin-top: 1.5rem; }
      .btn {
        flex: 1 1 0;
        min-height: 2.75rem;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 0.5rem;
        padding: 0.625rem 1rem;
        border-radius: 0.5rem;
        border: 1px solid transparent;
        font: inherit;
        font-weight: 500;
        font-size: 0.875rem;
        cursor: pointer;
        text-decoration: none;
      }
      .primary { background: var(--primary); color: var(--primary-fg); }
      .secondary { background: transparent; color: var(--fg); border-color: var(--line); }
      .btn:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
      .spinner {
        width: 1rem; height: 1rem; border-radius: 999px;
        border: 2px solid currentColor; border-right-color: transparent;
        animation: spin 0.7s linear infinite;
      }
      @keyframes spin { to { transform: rotate(360deg); } }
      @media (prefers-reduced-motion: reduce) {
        .spinner { animation: none; }
        .bar > i { transition: none; }
      }
      .retry { margin-top: 1.25rem; min-height: 3.25rem; }
      .track {
        height: 0.25rem;
        border-radius: 999px;
        background: var(--track);
        overflow: hidden;
      }
      .bar > i {
        display: block;
        height: 100%;
        width: 0%;
        background: var(--fill);
        border-radius: 999px;
        transition: width 1s linear;
      }
      .status { margin-top: 0.5rem; font-size: 0.75rem; color: var(--muted); min-height: 1.125rem; }
      .status span { color: var(--faint); }
      .foot {
        margin-top: 1.25rem;
        padding-top: 1rem;
        border-top: 1px solid var(--line);
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 0.25rem 0.75rem;
        font-size: 0.6875rem;
        color: var(--muted);
      }
      .foot code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
      .foot a, .foot button {
        font: inherit;
        color: inherit;
        background: none;
        border: 0;
        padding: 0;
        cursor: pointer;
        text-decoration: underline;
        text-underline-offset: 2px;
      }
    </style>
  </head>
  <body>
    <main class="card" role="alert" aria-live="polite">
      <div class="icon" id="icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 9v4" /><path d="M12 17h.01" />
          <path d="M10.3 3.9 2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
        </svg>
      </div>
      <h1 id="title">This page didn't load</h1>
      <p id="body">Something went wrong while rendering this page. Retrying usually clears it.</p>

      <div class="actions">
        <button class="btn primary" id="retry" type="button">Try again</button>
        <a class="btn secondary" href="/">Go home</a>
      </div>

      <div class="retry" id="retrybox">
        <div class="track bar"><i id="fill"></i></div>
        <p class="status" id="status" aria-live="polite"></p>
      </div>

      <div class="foot">
        <code>Reference ${reference}</code>
        <a href="/support">Support</a>
      </div>
    </main>

    <script>
      (function () {
        var title = document.getElementById("title");
        var body = document.getElementById("body");
        var status = document.getElementById("status");
        var fill = document.getElementById("fill");
        var retry = document.getElementById("retry");
        var retrybox = document.getElementById("retrybox");
        var icon = document.getElementById("icon");

        var waits = [5000, 15000, 40000];
        var attempt = 0;
        var timer = null;

        function reload() {
          retry.disabled = true;
          retry.innerHTML = '<span class="spinner"></span>Retrying';
          window.location.reload();
        }

        retry.addEventListener("click", reload);

        function setStatus(seconds, total) {
          var pct = total > 0 ? ((total - seconds) / total) * 100 : 0;
          fill.style.width = pct + "%";
          status.innerHTML =
            "Retrying in " + seconds + "s<span> · attempt " + (attempt + 1) + " of " + waits.length + "</span>";
        }

        function schedule() {
          if (attempt >= waits.length) {
            fill.style.width = "100%";
            status.innerHTML = 'Still not loading. Try again in a minute, or <a href="/support" style="color:inherit;text-decoration:underline">contact support</a>.';
            return;
          }
          var total = Math.round(waits[attempt] / 1000);
          var left = total;
          setStatus(left, total);
          timer = window.setInterval(function () {
            left -= 1;
            if (left <= 0) {
              window.clearInterval(timer);
              timer = null;
              attempt += 1;
              reload();
              return;
            }
            setStatus(left, total);
          }, 1000);
        }

        function showOffline() {
          if (timer) { window.clearInterval(timer); timer = null; }
          fill.style.width = "0%";
          status.textContent = "We'll reconnect automatically when the network is back.";
          title.textContent = "You're offline";
          body.textContent =
            "Your device has lost its connection, so nothing could load. Your account is fine. We'll reconnect the moment the network is back.";
          retry.textContent = "Retry now";
          icon.innerHTML =
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">' +
            '<path d="M2 2l20 20" /><path d="M8.5 16.5a5 5 0 0 1 7 0" />' +
            '<path d="M5 12.9a10 10 0 0 1 3.5-2.3" /><path d="M15.5 10.6A10 10 0 0 1 19 12.9" />' +
            '<path d="M2 8.8a15 15 0 0 1 4.3-2.6" /><path d="M17.7 6.2A15 15 0 0 1 22 8.8" />' +
            '<path d="M12 20h.01" /></svg>';
        }

        if (navigator.onLine === false) {
          showOffline();
          window.addEventListener("online", reload);
        } else {
          schedule();
        }

        window.addEventListener("offline", showOffline);
        window.addEventListener("online", function () {
          if (!timer) reload();
        });
      })();
    </script>
  </body>
</html>`;
}
