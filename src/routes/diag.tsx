import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/diag")({
  component: Diag,
});

type Row = { label: string; value: string; bad?: boolean };

function Diag() {
  const [rows, setRows] = useState<Row[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const rows: Row[] = [];

      // Which bundle is actually running? (old cached code has no build id)
      const buildId = (import.meta.env.VITE_BUILD_ID as string | undefined) ?? "";
      rows.push({ label: "App build", value: buildId ? buildId.slice(0, 10) : "OLD BUNDLE (no build id!)", bad: !buildId });
      rows.push({ label: "Host", value: location.host });
      rows.push({ label: "Protocol", value: location.protocol.replace(":", "") });

      // Can this browser store cookies for this site at all?
      rows.push({ label: "Cookies enabled", value: String(navigator.cookieEnabled), bad: !navigator.cookieEnabled });
      let cookieWriteOk = false;
      try {
        const t = `__diag_${Date.now()}`;
        const attrs = `Path=/; SameSite=Lax; Max-Age=120${location.protocol === "https:" ? "; Secure" : ""}`;
        document.cookie = `${t}=1; ${attrs}`;
        cookieWriteOk = document.cookie.includes(t);
        document.cookie = `${t}=; Path=/; Max-Age=0`;
      } catch {
        /* ignore */
      }
      rows.push({ label: "Cookie write test", value: cookieWriteOk ? "PASS" : "FAIL — cookies are blocked for this site!", bad: !cookieWriteOk });

      const names = document.cookie.split(";").map((s) => s.trim().split("=")[0]).filter(Boolean);
      const authChunks = names.filter((n) => n.includes("sb-"));
      rows.push({ label: "Auth cookies", value: authChunks.length ? `${authChunks.length} chunks` : "none" });
      rows.push({ label: "Total cookies", value: String(names.length) });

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
          const scripts = regs.map((r) => new URL(r.active?.scriptURL ?? r.waiting?.scriptURL ?? r.installing?.scriptURL ?? "/", location.origin).pathname);
          rows.push({ label: "Service worker", value: regs.length ? scripts.join(", ") : "none" });
          rows.push({ label: "SW controlling page", value: navigator.serviceWorker.controller ? "yes" : "no" });
        } catch {
          rows.push({ label: "Service worker", value: "error reading" });
        }
      } else {
        rows.push({ label: "Service worker", value: "unsupported" });
      }

      const { data } = await supabase.auth.getSession();
      rows.push({ label: "Signed in as", value: data.session?.user?.email ?? "not signed in" });
      rows.push({ label: "Session expiry", value: data.session ? new Date((data.session.expires_at ?? 0) * 1000).toISOString() : "-" });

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
            <span className={`break-all text-sm font-medium ${r.bad ? "text-red-600" : "text-foreground"}`}>{r.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
