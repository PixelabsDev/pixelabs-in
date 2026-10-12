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
 * - Mobile (< md): single column, bottom nav lives in __root.tsx
 * - Tablet and compact desktop (md–lg): LeftNav | content
 * - Wide desktop (≥ lg): LeftNav | content | RightSidebar
 */
export function AppShell({ children }: { children: ReactNode }) {
  const [sidebarVisible, setSidebarVisible] = useState(true);

  return (
    <div
      className={`mx-auto w-full max-w-7xl md:grid ${sidebarVisible ? "md:grid-cols-[220px_minmax(0,1fr)] lg:grid-cols-[220px_minmax(0,1fr)_300px]" : "md:grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_300px]"}`}
    >
      {/* Left sidebar — desktop only */}
      {sidebarVisible && (
        <aside className="hidden md:block md:border-r md:border-border">
          <LeftNav onHide={() => setSidebarVisible(false)} />
        </aside>
      )}

      {!sidebarVisible && (
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="fixed left-3 top-16 z-40 hidden md:inline-flex"
          aria-label="Show navigation sidebar"
          title="Show navigation sidebar"
          onClick={() => setSidebarVisible(true)}
        >
          <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
        </Button>
      )}

      {/* Main content — extra bottom padding on mobile for fixed bottom nav */}
      <main className="min-h-[calc(100vh-3.5rem)] pb-20 md:pb-6">{children}</main>

      {/* Right sidebar — desktop only, lazy loaded */}
      <aside className="hidden lg:block lg:border-l lg:border-border">
        <Suspense fallback={null}>
          <RightSidebar />
        </Suspense>
      </aside>
    </div>
  );
}
