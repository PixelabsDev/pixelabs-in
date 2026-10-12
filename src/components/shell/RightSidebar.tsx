import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

export function RightSidebar() {
  return (
    <div className="sticky top-14 hidden h-[calc(100vh-3.5rem)] w-full flex-col gap-4 overflow-y-auto p-4 lg:flex">
      {/* Trending tags placeholder */}
      <div className="rounded-lg border border-border bg-card p-4">
        <h3 className="mb-3 text-sm font-semibold">Trending</h3>
        <div className="flex flex-wrap gap-2">
          <span className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">
            #technology
          </span>
          <span className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">
            #startups
          </span>
          <span className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">
            #design
          </span>
          <span className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">
            #writing
          </span>
        </div>
      </div>

      {/* About */}
      <div className="rounded-lg border border-border bg-card p-4 text-sm">
        <h3 className="mb-2 font-semibold">About Pixelabs</h3>
        <p className="text-muted-foreground">
          A minimal, end-to-end encrypted publishing and messaging platform.
        </p>
        <div className="mt-3 flex flex-col gap-1 text-xs text-muted-foreground">
          <Link to="/support" className="hover:text-foreground">
            Support
          </Link>
          <Link to="/terms" className="hover:text-foreground">
            Terms
          </Link>
          <Link to="/privacy" className="hover:text-foreground">
            Privacy
          </Link>
          <Link to="/guidelines" className="hover:text-foreground">
            Community Guidelines
          </Link>
        </div>
      </div>
    </div>
  );
}
