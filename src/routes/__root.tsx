import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useCallback, useEffect, useState, type ReactNode } from "react";

import appCSS from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { BottomNav } from "@/components/shell/BottomNav";
import { AppShell } from "@/components/shell/AppShell";
import { Toaster } from "@/components/ui/sonner";
import { toast } from "sonner";
import { CallProvider } from "@/components/CallProvider";
import { supabase } from "@/integrations/supabase/client";
import { ThemeProvider } from "@/lib/theme";
import { THEME_INIT_SCRIPT } from "@/lib/theme-init-script";
import { registerServiceWorker } from "@/lib/pwa";
import {
  classifyError,
  describeError,
  ERROR_COPY,
  makeReference,
  type ErrorCause,
} from "@/lib/error-cause";

/** Top banner shown when JavaScript is disabled — does NOT cover page content,
 *  so SSR pages like articles, Terms and Privacy remain readable below it. */
// Every deploy replaces the hashed JS chunks. A tab (or a crawler) still
// holding the previous HTML then fails to load a chunk and the page renders
// broken — which is what Google can read as a "soft 404". Vite fires
// "vite:preloadError" for exactly this case; reload once to pick up the new
// build, guarded so it can never loop.
const CHUNK_RECOVERY_SCRIPT = `(function(){try{var K='pixelabs:chunk-reload';window.addEventListener('vite:preloadError',function(){if(sessionStorage.getItem(K)==='1')return;sessionStorage.setItem(K,'1');window.location.reload();});setTimeout(function(){sessionStorage.removeItem(K);},10000);}catch(e){}})();`;

const NOSCRIPT_BANNER = `
<div style="background:#fef3c7;border-bottom:1px solid #f59e0b;color:#78350f;font-family:system-ui,-apple-system,sans-serif;padding:12px 16px;text-align:center;font-size:14px;line-height:1.5;">
  <strong>⚠️ JavaScript is disabled — limited experience.</strong>
  Article pages are still fully readable, but the feed, comments, reactions, sign-in, and other interactive features need JavaScript.
  Please enable JavaScript in your browser settings for the full experience.
  You can also read our
  <a href="/terms" style="color:#78350f;text-decoration:underline;font-weight:600;">Terms</a> and
  <a href="/privacy" style="color:#78350f;text-decoration:underline;font-weight:600;">Privacy Policy</a>
  without it.
</div>`;

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="font-display text-7xl font-bold tracking-tight text-foreground">404</h1>
        <h2 className="mt-4 font-display text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorIcon({ cause }: { cause: ErrorCause }) {
  const common = {
    width: 22,
    height: 22,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.75,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  if (cause === "offline")
    return (
      <svg {...common}>
        <path d="M2 2l20 20" />
        <path d="M8.5 16.5a5 5 0 0 1 7 0" />
        <path d="M5 12.9a10 10 0 0 1 3.5-2.3" />
        <path d="M15.5 10.6A10 10 0 0 1 19 12.9" />
        <path d="M2 8.8a15 15 0 0 1 4.3-2.6" />
        <path d="M17.7 6.2A15 15 0 0 1 22 8.8" />
        <path d="M12 20h.01" />
      </svg>
    );
  if (cause === "server")
    return (
      <svg {...common}>
        <rect x="3" y="4" width="18" height="7" rx="2" />
        <rect x="3" y="13" width="18" height="7" rx="2" />
        <path d="M7 7.5h.01M7 16.5h.01" />
      </svg>
    );
  if (cause === "stale-build")
    return (
      <svg {...common}>
        <path d="M21 12a9 9 0 1 1-2.6-6.4" />
        <path d="M21 3v6h-6" />
      </svg>
    );
  if (cause === "session")
    return (
      <svg {...common}>
        <rect x="4" y="10" width="16" height="10" rx="2" />
        <path d="M8 10V7a4 4 0 0 1 8 0v3" />
      </svg>
    );
  return (
    <svg {...common}>
      <path d="M12 9v4" />
      <path d="M12 17h.01" />
      <path d="M10.3 3.9 2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
    </svg>
  );
}

const WAITS = [5000, 15000, 40000];

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  const router = useRouter();
  const cause = classifyError(error);
  const copy = ERROR_COPY[cause];
  const [reference] = useState(() => makeReference());
  const [attempt, setAttempt] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  const retry = useCallback(() => {
    setBusy(true);
    // If the retry does not resolve the error the boundary stays mounted, and a
    // permanently disabled button with a spinner leaves the user stuck. Release
    // it after a few seconds so they can try again.
    window.setTimeout(() => setBusy(false), 8000);
    router.invalidate();
    reset();
  }, [router, reset]);

  useEffect(() => {
    console.error(`[${reference}] ${cause}`, error);
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error, cause, reference]);

  useEffect(() => {
    if (!copy.autoRetry) return;
    if (attempt >= WAITS.length) return;

    setSecondsLeft(Math.round(WAITS[attempt] / 1000));
    const tick = window.setInterval(() => {
      setSecondsLeft((s) => (s === null ? null : Math.max(0, s - 1)));
    }, 1000);
    const fire = window.setTimeout(() => {
      setAttempt((a) => a + 1);
      retry();
    }, WAITS[attempt]);

    return () => {
      window.clearInterval(tick);
      window.clearTimeout(fire);
    };
  }, [attempt, copy.autoRetry, retry]);

  // Coming back online should not need a tap.
  useEffect(() => {
    if (cause !== "offline") return;
    const onOnline = () => window.location.reload();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [cause]);

  async function copyDetails() {
    const details = [
      `reference: ${reference}`,
      `cause: ${cause}`,
      `url: ${typeof window === "undefined" ? "" : window.location.href}`,
      `error: ${describeError(error)}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(details);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard can be blocked; the reference is on screen anyway
    }
  }

  const total = copy.autoRetry && attempt < WAITS.length ? Math.round(WAITS[attempt] / 1000) : 0;
  const progress = total > 0 && secondsLeft !== null ? ((total - secondsLeft) / total) * 100 : 0;
  const exhausted = copy.autoRetry && attempt >= WAITS.length;

  const primaryClass =
    "inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:opacity-70";
  const secondaryClass =
    "inline-flex min-h-11 flex-1 items-center justify-center rounded-lg border border-input bg-background px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground";

  return (
    <div className="grid min-h-screen place-items-center bg-background px-4 py-10">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-7 text-center shadow-sm">
        <div className="mx-auto flex size-11 items-center justify-center rounded-full border border-border text-muted-foreground">
          <ErrorIcon cause={cause} />
        </div>

        <h1 className="mt-4 font-display text-lg font-semibold tracking-tight text-foreground">
          {copy.title}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{copy.body}</p>

        <div className="mt-6 flex gap-2">
          {cause === "stale-build" ? (
            <button onClick={() => window.location.reload()} className={primaryClass}>
              {copy.retryLabel}
            </button>
          ) : cause === "session" ? (
            <Link to="/auth" className={primaryClass}>
              {copy.retryLabel}
            </Link>
          ) : (
            <button onClick={retry} disabled={busy} className={primaryClass}>
              {busy && (
                <svg
                  className="size-4 animate-spin"
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                >
                  <circle
                    cx="12"
                    cy="12"
                    r="9"
                    stroke="currentColor"
                    strokeOpacity="0.3"
                    strokeWidth="3"
                  />
                  <path
                    d="M21 12a9 9 0 0 0-9-9"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                </svg>
              )}
              {copy.retryLabel}
            </button>
          )}
          <a href="/" className={secondaryClass}>
            Go home
          </a>
        </div>

        {/* Height is reserved on purpose. The card is centred, so any change in
            its height re-centres it and the whole box visibly jumps — which is
            what happened when clicking retry or copy. Every state renders into
            the same box. */}
        <div className="mt-5 min-h-[3.25rem]" aria-live="polite">
          {copy.autoRetry ? (
            exhausted ? (
              <p className="text-xs text-muted-foreground">
                Still not loading. Try again in a minute, or{" "}
                <Link to="/support" className="underline underline-offset-2 hover:text-foreground">
                  contact support
                </Link>
                .
              </p>
            ) : (
              <>
                <div className="h-1 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-foreground/60 transition-[width] duration-1000 ease-linear"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  {secondsLeft !== null && secondsLeft > 0
                    ? `Retrying in ${secondsLeft}s`
                    : "Retrying now"}
                  <span className="text-muted-foreground/60"> · attempt {attempt + 1} of 3</span>
                </p>
              </>
            )
          ) : copy.note ? (
            <p className="text-xs text-muted-foreground">{copy.note}</p>
          ) : null}
        </div>

        {/* Two deliberate rows on a narrow phone (reference above, actions below)
            rather than a flex-wrap that drops "Support" onto its own line by
            accident. One row from sm upwards. Widths stay fixed either way. */}
        <div className="mt-5 border-t border-border pt-4 text-[11px] text-muted-foreground">
          <div className="flex flex-col items-center gap-1.5 sm:flex-row sm:justify-center sm:gap-3">
            <span className="font-mono">Reference {reference}</span>
            <span className="flex items-center gap-3">
              <button
                onClick={copyDetails}
                className="min-w-[5.5rem] text-center underline underline-offset-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
              >
                {copied ? "Copied" : "Copy details"}
              </button>
              <Link to="/support" className="underline underline-offset-2 hover:text-foreground">
                Support
              </Link>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: "Pixelabs.in — a place to read and write" },
      {
        name: "description",
        content:
          "Pixelabs.in — modern minimal blogging. Publish, discuss, and react to ideas worth sharing.",
      },
      { property: "og:title", content: "Pixelabs.in — a place to read and write" },
      {
        property: "og:description",
        content:
          "Pixelabs.in — modern minimal blogging. Publish, discuss, and react to ideas worth sharing.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: "Pixelabs.in — a place to read and write" },
      {
        name: "twitter:description",
        content:
          "Pixelabs.in — modern minimal blogging. Publish, discuss, and react to ideas worth sharing.",
      },
      {
        property: "og:image",
        content:
          "https://storage.googleapis.com/gpt-engineer-file-uploads/attachments/og-images/17ec3082-5588-4102-903f-beafe492c78d",
      },
      {
        name: "twitter:image",
        content:
          "https://storage.googleapis.com/gpt-engineer-file-uploads/attachments/og-images/17ec3082-5588-4102-903f-beafe492c78d",
      },
      { name: "google-site-verification", content: "S9S2vs1LL_OqJeRbvVDycnjWV4usmd-RRpN8EAtfyI" },
      { name: "theme-color", content: "#0a0a0a" },
      { name: "application-name", content: "Pixelabs" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { name: "apple-mobile-web-app-title", content: "Pixelabs" },
    ],
    links: [
      { rel: "stylesheet", href: appCSS },
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png", sizes: "180x180" },
      { rel: "preconnect", href: "https://jydvotfwvhealwwceiel.supabase.co" },
      // Covers and post images are served from here; the LCP element is usually
      // one of them, so open the connection early.
      { rel: "preconnect", href: "https://cdn.pixelabs.in" },
      { rel: "preconnect", href: "https://content.pixelabs.in" },
      // Inter is self-hosted under /fonts, so the browser never needs a
      // connection to Google. Preload the latin subset (the one almost every
      // page needs) so the first text paint is already in Inter.
      {
        rel: "preload",
        as: "font",
        type: "font/woff2",
        href: "/fonts/inter-latin-var.woff2",
        crossorigin: "anonymous",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: CHUNK_RECOVERY_SCRIPT }} />
      </head>
      <body>
        <noscript dangerouslySetInnerHTML={{ __html: NOSCRIPT_BANNER }} />
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();

  useEffect(() => {
    void registerServiceWorker();
  }, []);

  // Self-update after deploys: browsers keep old tabs alive (Android freezes
  // background tabs and restores them as-is, back/forward cache, cached
  // HTML), so visitors can run days-old code and hit already-fixed bugs.
  // /version.txt is rewritten with the new commit SHA on every build; when it
  // no longer matches the SHA this bundle was built with, reload to pick up
  // the new version. Checked once shortly after load and whenever the tab
  // becomes visible again (throttled), never mid-typing more than the 45s
  // post-load window.
  useEffect(() => {
    const BUILD_ID = import.meta.env.VITE_BUILD_ID as string | undefined;
    if (!BUILD_ID) return;
    let stopped = false;
    let reloading = false;
    const check = async () => {
      if (stopped || reloading) return;
      try {
        const res = await fetch(`/version.txt?t=${Date.now()}`, { cache: "no-store" });
        if (!res.ok) return;
        const latest = (await res.text()).trim();
        if (latest && latest !== BUILD_ID) {
          reloading = true;
          toast.info("Updating Pixelabs.in to the latest version…", { duration: 1500 });
          window.setTimeout(() => location.reload(), 1600);
        }
      } catch {
        /* offline or blocked — the next visibility change retries */
      }
    };
    const timer = window.setTimeout(() => void check(), 45_000);
    let lastCheck = Date.now();
    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastCheck < 5 * 60_000) return;
      lastCheck = Date.now();
      void check();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      router.invalidate();
      if (event !== "SIGNED_OUT") queryClient.invalidateQueries();
    });
    return () => data.subscription.unsubscribe();
  }, [router, queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <CallProvider>
          <div className="flex min-h-screen flex-col bg-background text-foreground">
            <Header />
            <AppShell>
              <Outlet />
              <Footer />
            </AppShell>
            <BottomNav />
          </div>
        </CallProvider>
        <Toaster />
      </ThemeProvider>
    </QueryClientProvider>
  );
}
