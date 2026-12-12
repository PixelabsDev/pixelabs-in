import { Suspense, lazy, useState, type ReactNode } from "react";
import { PanelLeftOpen } from "lucide-react";
import { LeftNav } from "@/components/shell/LeftNav";
import { Button } from "@/components/ui/button";

// Lazy-loaded post-paint components (kept out of the first bundle)
const RightSidebar = lazy(() =>
  import("@/components/shell/RightSidebar").then((m) => ({ default: m.RightSidebar })),
);

/**
 * Responsive app shell:
 * - Mobile & narrow/tablet viewports (< lg): single-column main with Header slide-out drawer
 *   (and BottomNav on < md) so the left sidebar never consumes horizontal space.
 * - Compact desktop (lg–xl): LeftNav | content
 * - Wide desktop (≥ xl): LeftNav | content | RightSidebar
 */
export function AppShell({ children }: { children: ReactNode }) {
  const [sidebarVisible, setSidebarVisible] = useState(true);

  return (
    <div
      className={`mx-auto w-full max-w-7xl lg:grid ${sidebarVisible ? "lg:grid-cols-[220px_minmax(0,1fr)] xl:grid-cols-[220px_minmax(0,1fr)_300px]" : "lg:grid-cols-[minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_300px]"}`}
    >
      {/* Left sidebar — desktop (≥ lg) only; narrower viewports use the Header drawer */}
      {sidebarVisible && (
        <aside className="hidden lg:block lg:border-r lg:border-border">
          <LeftNav onHide={() => setSidebarVisible(false)} />
        </aside>
      )}

      {!sidebarVisible && (
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="fixed left-3 top-16 z-40 hidden lg:inline-flex"
          aria-label="Show navigation sidebar"
          title="Show navigation sidebar"
          onClick={() => setSidebarVisible(true)}
        >
          <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
        </Button>
      )}

      {/* Main content — extra bottom padding on mobile for fixed bottom nav */}
      <main className="min-h-[calc(100vh-3.5rem)] min-w-0 w-full pb-20 md:pb-6">{children}</main>

      {/* Right sidebar — wide desktop (≥ xl) only, lazy loaded */}
      <aside className="hidden xl:block xl:border-l xl:border-border">
        <Suspense fallback={null}>
          <RightSidebar />
        </Suspense>
      </aside>
    </div>
  );
}
