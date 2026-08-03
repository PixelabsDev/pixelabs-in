import { Link } from "@tanstack/react-router";
import { Home, Compass, PlusCircle, Bell, UserRound, MessageCircle, UserRoundSearch } from "lucide-react";

const ITEMS = [
  { to: "/", label: "Home", icon: Home, exact: true },
  { to: "/explore", label: "Explore", icon: Compass, exact: false },
  { to: "/people", label: "People", icon: UserRoundSearch, exact: false },
  { to: "/new", label: "Create", icon: PlusCircle, exact: false },
  { to: "/messages", label: "Chats", icon: MessageCircle, exact: false },
  { to: "/notifications", label: "Alerts", icon: Bell, exact: false },
  { to: "/profile", label: "You", icon: UserRound, exact: false },
] as const;


export function BottomNav() {
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 backdrop-blur-md lg:hidden">
      <ul className="mx-auto grid max-w-md grid-cols-7">
        {ITEMS.map((item) => (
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
