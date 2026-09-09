import { Suspense, lazy, type ReactNode } from "react";
import { LeftNav } from "@/components/shell/LeftNav";

// Lazy-loaded post-paint components (kept out of the first bundle)
const RightSidebar = lazy(() =>
  import("@/components/shell/RightSidebar").then((m) => ({ default: m.RightSidebar })),
);

/**
 * Responsive app shell:
 * - Mobile (< lg): single column, bottom nav lives in __root.tsx
 * - Desktop (≥ lg): three-column grid — LeftNav | content | RightSidebar
 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-7xl lg:grid lg:grid-cols-[220px_minmax(0,1fr)_300px]">
      {/* Left sidebar — desktop only */}
      <aside className="hidden lg:block lg:border-r lg:border-border">
        <LeftNav />
      </aside>

      {/* Main content — extra bottom padding on mobile for fixed bottom nav */}
      <main className="min-h-[calc(100vh-3.5rem)] pb-20 lg:pb-6">{children}</main>

      {/* Right sidebar — desktop only, lazy loaded */}
      <aside className="hidden lg:block lg:border-l lg:border-border">
        <Suspense fallback={null}>
          <RightSidebar />
        </Suspense>
      </aside>
    </div>
  );
}
