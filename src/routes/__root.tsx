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
import { classifyError, ERROR_COPY, makeReference } from "@/lib/error-cause";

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

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  const router = useRouter();
  const cause = classifyError(error);
  const copy = ERROR_COPY[cause];
  const [reference] = useState(() => makeReference());
  const [attempt, setAttempt] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

  const statusLine = !copy.autoRetry
    ? ""
    : attempt >= 3
      ? "Still not loading. Try again in a minute, or quote the reference below."
      : secondsLeft !== null
        ? `Retrying in ${secondsLeft}s (attempt ${attempt + 1} of 3)`
        : "";

  const retry = useCallback(() => {
    router.invalidate();
    reset();
  }, [router, reset]);

  useEffect(() => {
    // The reference is logged with the error so "quote the reference" is
    // actionable rather than decorative.
    console.error(`[${reference}] ${cause}`, error);
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error, cause, reference]);

  // A backend restart is fixed by waiting, so retry on our own instead of
  // asking the user to keep tapping. Backs off, then stops and says so.
  useEffect(() => {
    if (!copy.autoRetry) return;
    const waits = [5000, 15000, 40000];
    if (attempt >= waits.length) return;

    setSecondsLeft(Math.round(waits[attempt] / 1000));
    const tick = window.setInterval(() => {
      setSecondsLeft((s) => (s === null ? null : Math.max(0, s - 1)));
    }, 1000);
    const fire = window.setTimeout(() => {
      setAttempt((a) => a + 1);
      retry();
    }, waits[attempt]);

    return () => {
      window.clearInterval(tick);
      window.clearTimeout(fire);
    };
  }, [attempt, copy.autoRetry, retry]);

  async function copyDetails() {
    const details = [
      `reference: ${reference}`,
      `cause: ${cause}`,
      `url: ${typeof window === "undefined" ? "" : window.location.href}`,
      `error: ${error?.name ?? "Error"}: ${error?.message ?? String(error)}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(details);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard can be blocked; the reference is on screen anyway
    }
  }

  const primaryClass =
    "inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90";
  const secondaryClass =
    "inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent";

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-center">
        <h1 className="font-display text-xl font-semibold tracking-tight text-foreground">
          {copy.title}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">{copy.body}</p>

        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {cause === "stale-build" ? (
            <button onClick={() => window.location.reload()} className={primaryClass}>
              {copy.retryLabel}
            </button>
          ) : cause === "session" ? (
            <Link to="/auth" className={primaryClass}>
              {copy.retryLabel}
            </Link>
          ) : (
            <button onClick={retry} className={primaryClass}>
              {copy.retryLabel}
            </button>
          )}
          <a href="/" className={secondaryClass}>
            Go home
          </a>
        </div>

        <p aria-live="polite" className="mt-4 min-h-[1.25rem] text-xs text-muted-foreground">
          {statusLine}
        </p>

        <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-[11px] text-muted-foreground">
          <span className="font-mono">Reference {reference}</span>
          <button
            onClick={copyDetails}
            className="underline underline-offset-2 hover:text-foreground"
          >
            {copied ? "Copied" : "Copy details"}
          </button>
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
