import { Link, useLocation } from "@tanstack/react-router";
import { Home, Search, Plus, MessageCircle, Bell } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

const items = [
  { to: "/", label: "Home", icon: Home },
  { to: "/search", label: "Search", icon: Search },
  { to: "/new", label: "Write", icon: Plus },
  { to: "/messages", label: "Chats", icon: MessageCircle },
  { to: "/notifications", label: "Alerts", icon: Bell },
] as const;

export function BottomNav() {
  const pathname = useLocation().pathname;
  const [isDesktop, setIsDesktop] = useState(false);

  // Hard JS check: hide bottom nav on desktop (≥1024px)
  // This is bulletproof — works even if Tailwind CSS or CDN cache fails
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  if (isDesktop) return null;

  return (
    <nav
      className="fixed bottom-0 left-0 z-50 flex w-full items-center justify-around border-t border-border bg-card/95 px-2 py-1.5 backdrop-blur-md"
      style={{ paddingBottom: "max(0.375rem, env(safe-area-inset-bottom))" }}
      aria-label="Mobile navigation"
    >
      {items.map((item) => {
        const active = item.to === "/" ? pathname === "/" : pathname.startsWith(item.to);
        const Icon = item.icon;
        return (
          <Link
            key={item.to}
            to={item.to}
            className={cn(
              "flex flex-1 flex-col items-center gap-0.5 px-1 py-1 text-[0.6rem] transition-colors",
              active ? "text-primary" : "text-muted-foreground",
            )}
          >
            <Icon className="h-5 w-5" />
            <span className="truncate">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
