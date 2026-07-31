import type { ReactNode } from "react";
import { LeftNav } from "@/components/shell/LeftNav";
import { RightSidebar } from "@/components/shell/RightSidebar";
import { PushPrompt } from "@/components/PushPrompt";

/**
 * Three-column app shell: left navigation, centre canvas, right context panel.
 * Below `lg` it collapses to a single column (bottom nav lives in the root).
 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-6 px-4 pb-24 lg:grid-cols-[220px_minmax(0,1fr)] lg:px-6 xl:grid-cols-[220px_minmax(0,1fr)_300px]">
      <div className="hidden lg:block">
        <LeftNav />
      </div>
      <main className="min-w-0 pt-4">
        <PushPrompt />
        {children}
      </main>
      <div className="hidden xl:block">
        <RightSidebar />
      </div>
    </div>
  );
}
