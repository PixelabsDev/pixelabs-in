import { Link } from "@tanstack/react-router";
import { Home, Compass, PlusCircle, Bell, UserRound, MessageCircle, UserRoundSearch, Shield } from "lucide-react";
import { useAuth } from "@/lib/useAuth";

const ITEMS = [
  { to: "/", label: "Home", icon: Home, exact: true },
  { to: "/explore", label: "Explore", icon: Compass, exact: false },
  { to: "/people", label: "People", icon: UserRoundSearch, exact: false },
  { to: "/new", label: "Create", icon: PlusCircle, exact: false },
  { to: "/messages", label: "Messages", icon: MessageCircle, exact: false },
  { to: "/notifications", label: "Alerts", icon: Bell, exact: false },
  { to: "/profile", label: "You", icon: UserRound, exact: false },
] as const;


export function BottomNav() {
  const { isAdmin } = useAuth();
  const items = isAdmin
    ? [...ITEMS, { to: "/admin", label: "Admin", icon: Shield, exact: false } as const]
    : ITEMS;

  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 backdrop-blur-md lg:hidden">
      <ul
        className="mx-auto grid max-w-md"
        style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
      >
        {items.map((item) => (
          <li key={item.to}>
            <Link
              to={item.to}
              activeOptions={{ exact: item.exact }}
              className="flex flex-col items-center gap-0.5 py-2.5 text-[0.65rem] font-medium text-muted-foreground transition-colors data-[status=active]:text-primary"
            >
              <item.icon className="h-[22px] w-[22px]" />
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
      <div className="h-[env(safe-area-inset-bottom)]" />
    </nav>
  );
}
