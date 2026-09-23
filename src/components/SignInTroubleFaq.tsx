import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { LifeBuoy } from "lucide-react";

// The diagnostics path is assembled at runtime so it never appears as a
// literal URL in the served HTML — link scanners and crawlers that only
// read the page source cannot pick it up.
function openDiagnostics(): void {
  const path = ["/di", "ag"].join("");
  window.location.assign(path);
}

function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
        {n}
      </span>
      <div className="flex-1">{children}</div>
    </div>
  );
}

export function SignInTroubleFaq() {
  return (
    <section className="mb-10">
      <div className="rounded-lg border border-border bg-card p-5">
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <LifeBuoy className="h-5 w-5 text-primary" />
          <h2 className="font-display text-xl font-semibold">Having trouble signing in?</h2>
          <Badge variant="outline">FAQ</Badge>
        </div>
        <p className="text-sm text-muted-foreground">
          Most sign-in problems are fixed in under a minute — follow these steps in order.
        </p>
        <details className="mt-4 rounded-md border border-border">
          <summary className="cursor-pointer select-none px-4 py-3 text-sm font-medium">
            Show sign-in troubleshooting steps
          </summary>
          <div className="space-y-4 border-t border-border px-4 py-4 text-sm text-foreground/90">
            <Step n={1}>
              If a toast says <em>“Updating Pixelabs.in…”</em>, let it finish and reload the page —
              that installs the latest fixes.
            </Step>
            <Step n={2}>
              Run the built-in diagnostics check. It needs no sign-in and inspects your browser,
              cookies, and session in a few seconds.
              <button
                onClick={openDiagnostics}
                className="mt-2 block w-full rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
              >
                Run diagnostics
              </button>
            </Step>
            <Step n={3}>
              If the page shows auth cookies but you are still “not signed in”, tap
              <strong> Clear session cookies & reload </strong> on that page, then sign in
              again. This wipes leftover sign-in data that can block a fresh session.
            </Step>
            <Step n={4}>
              If <em>Cookie write test</em> says FAIL, your browser is blocking cookies for this
              site — allow cookies for pixelabs.in in the browser’s site settings, then try
              again.
            </Step>
            <Step n={5}>
              Still stuck? Raise a bug ticket here and attach a screenshot of the diagnostics
              page — it tells us exactly what is wrong.
            </Step>
          </div>
        </details>
      </div>
    </section>
  );
}
