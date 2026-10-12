import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/diag")({
  // Keep the diagnostics page out of search indexes; it is only reached
  // from the sign-in FAQ on /support (runtime-built link, no crawlable href).
  head: () => ({ meta: [{ name: "robots", content: "noindex, nofollow" }] }),
  component: Diag,
});

type Row = { label: string; value: string; bad?: boolean };

// Reassemble the chunked auth cookie exactly the way cookieAuthStorage does,
// so we can tell "chunks present but unreadable" apart from "no session".
function readStoredSessionValue(): string | null {
  const map = new Map<string, string>();
  for (const part of document.cookie.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const name = part.slice(0, idx).trim();
    if (name) map.set(name, part.slice(idx + 1).trim());
  }
  // The session lives either in one cookie named sb-…-auth-token or in
  // .0/.1/… chunks of that name — derive the base from either shape.
  let base: string | null = null;
  for (const name of map.keys()) {
    const stripped = name.replace(/\.\d+$/, "");
    if (/^(__Host-)?sb-.*-auth-token$/.test(stripped)) {
      if (base === null || stripped.length < base.length) base = stripped;
    }
  }
  if (base === null) return null;
  const chunks: Array<[number, string]> = [];
  let single: string | null = null;
  for (const [name, value] of map) {
    if (name === base) {
      single = value;
    } else if (name.startsWith(`${base}.`)) {
      const suffix = name.slice(base.length + 1);
      if (/^\d+$/.test(suffix)) chunks.push([Number(suffix), value]);
    }
  }
  const encoded = chunks.length
    ? chunks
        .sort((a, b) => a[0] - b[0])
        .map((c) => c[1])
        .join("")
    : single;
  if (encoded === null) return null;
  try {
    return decodeURIComponent(encoded);
  } catch {
    return null;
  }
}

// Escape hatch for a poisoned cookie jar: wipe every auth cookie chunk
// (and the legacy localStorage key), then reload. Deletion must include
// Secure for __Host- cookies or the browser rejects it.
function clearAuthCookies(): void {
  const names = document.cookie
    .split(";")
    .map((s) => s.trim().split("=")[0])
    .filter(Boolean);
  const attrs = `Path=/; SameSite=Lax; Max-Age=0${location.protocol === "https:" ? "; Secure" : ""}`;
  for (const n of names) {
    if (n.includes("sb-")) document.cookie = `${n}=; ${attrs}`;
  }
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.includes("sb-") && k.includes("auth-token")) localStorage.removeItem(k);
    }
  } catch {
    /* ignore */
  }
  location.reload();
}

function Diag() {
  const [rows, setRows] = useState<Row[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const rows: Row[] = [];

      // Which bundle is actually running? (old cached code has no build id)
      const buildId = (import.meta.env.VITE_BUILD_ID as string | undefined) ?? "";
      rows.push({
        label: "App build",
        value: buildId ? buildId.slice(0, 10) : "OLD BUNDLE (no build id!)",
        bad: !buildId,
      });
      rows.push({ label: "Host", value: location.host });
      rows.push({ label: "Protocol", value: location.protocol.replace(":", "") });

      // Can this browser store cookies for this site at all?
      rows.push({
        label: "Cookies enabled",
        value: String(navigator.cookieEnabled),
        bad: !navigator.cookieEnabled,
      });
      let cookieWriteOk = false;
      try {
        const t = `__diag_${Date.now()}`;
        const attrs = `Path=/; SameSite=Lax; Max-Age=120${location.protocol === "https:" ? "; Secure" : ""}`;
        document.cookie = `${t}=1; ${attrs}`;
        cookieWriteOk = document.cookie.includes(t);
        document.cookie = `${t}=; Path=/; Max-Age=0${location.protocol === "https:" ? "; Secure" : ""}`;
      } catch {
        /* ignore */
      }
      rows.push({
        label: "Cookie write test",
        value: cookieWriteOk ? "PASS" : "FAIL — cookies are blocked for this site!",
        bad: !cookieWriteOk,
      });

      const names = document.cookie
        .split(";")
        .map((s) => s.trim().split("=")[0])
        .filter(Boolean);
      const authChunks = names.filter((n) => n.includes("sb-"));
      rows.push({
        label: "Auth cookies",
        value: authChunks.length ? `${authChunks.length} chunks` : "none",
      });
      rows.push({ label: "Auth cookie names", value: authChunks.join(", ") || "none" });
      rows.push({ label: "Total cookies", value: String(names.length) });

      // Do the chunks reassemble into a parseable session?
      const stored = readStoredSessionValue();
      if (stored === null) {
        rows.push({
          label: "Stored session",
          value: authChunks.length ? "CORRUPT — chunks present but unreadable" : "none",
          bad: authChunks.length > 0,
        });
      } else {
        try {
          const parsed = JSON.parse(stored) as { user?: { email?: string } };
          rows.push({
            label: "Stored session",
            value: parsed.user?.email ?? "parses, no user field",
          });
        } catch {
          rows.push({
            label: "Stored session",
            value: "CORRUPT — does not parse as JSON",
            bad: true,
          });
        }
      }

      try {
        localStorage.setItem("__diag", "1");
        localStorage.removeItem("__diag");
        rows.push({ label: "localStorage", value: "OK" });
      } catch {
        rows.push({ label: "localStorage", value: "BLOCKED", bad: true });
      }

      if ("serviceWorker" in navigator) {
        try {
          const regs = await navigator.serviceWorker.getRegistrations();
          const scripts = regs.map(
            (r) =>
              new URL(
                r.active?.scriptURL ?? r.waiting?.scriptURL ?? r.installing?.scriptURL ?? "/",
                location.origin,
              ).pathname,
          );
          rows.push({ label: "Service worker", value: regs.length ? scripts.join(", ") : "none" });
          rows.push({
            label: "SW controlling page",
            value: navigator.serviceWorker.controller ? "yes" : "no",
          });
        } catch {
          rows.push({ label: "Service worker", value: "error reading" });
        }
      } else {
        rows.push({ label: "Service worker", value: "unsupported" });
      }

      const { data } = await supabase.auth.getSession();
      rows.push({ label: "Signed in as", value: data.session?.user?.email ?? "not signed in" });
      rows.push({
        label: "Session expiry",
        value: data.session ? new Date((data.session.expires_at ?? 0) * 1000).toISOString() : "-",
      });

      if (!cancelled) {
        setRows(rows);
        setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="mx-auto max-w-md px-4 py-8">
      <h1 className="font-display text-xl font-semibold">Diagnostics</h1>
      <p className="mt-1 text-sm text-muted-foreground">Send a screenshot of this page.</p>
      {!ready && <p className="mt-6 text-sm text-muted-foreground">Running checks…</p>}
      <div className="mt-6 divide-y divide-border rounded-lg border border-border">
        {rows.map((r) => (
          <div key={r.label} className="flex flex-col gap-1 px-4 py-3">
            <span className="text-xs uppercase tracking-wide text-muted-foreground">{r.label}</span>
            <span
              className={`break-all text-sm font-medium ${r.bad ? "text-red-600" : "text-foreground"}`}
            >
              {r.value}
            </span>
          </div>
        ))}
      </div>
      <button
        onClick={clearAuthCookies}
        className="mt-6 w-full rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700 active:bg-red-100"
      >
        Clear session cookies & reload
      </button>
      <p className="mt-2 text-xs text-muted-foreground">
        Wipes leftover sign-in cookies and reloads. If you are stuck signed out, tap this, then sign
        in again.
      </p>
    </div>
  );
}
