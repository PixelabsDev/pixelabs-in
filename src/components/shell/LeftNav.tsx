import { Link, useLocation } from "@tanstack/react-router";
import {
  Home,
  Compass,
  Search,
  Newspaper,
  Bell,
  Bookmark,
  MessageCircle,
  UserRound,
  UserRoundSearch,
  Sparkles,
  PenLine,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export const NAV_ITEMS = [
  { to: "/", label: "Home", icon: Home, exact: true },
  { to: "/explore", label: "Explore", icon: Compass, exact: false },
  { to: "/search", label: "Search", icon: Search, exact: false },
  { to: "/people", label: "Find people", icon: UserRoundSearch, exact: false },
  { to: "/articles", label: "Articles", icon: Newspaper, exact: false },
  { to: "/messages", label: "Messages", icon: MessageCircle, exact: false },
  { to: "/notifications", label: "Notifications", icon: Bell, exact: false },
  { to: "/bookmarks", label: "Bookmarks", icon: Bookmark, exact: false },
  { to: "/pro", label: "Pixelabs Pro", icon: Sparkles, exact: false },
  { to: "/profile", label: "Profile", icon: UserRound, exact: false },
] as const;

export function LeftNav() {
  const pathname = useLocation().pathname;

  return (
    <nav
      className="sticky top-14 flex h-[calc(100vh-3.5rem)] w-full flex-col gap-0.5 overflow-y-auto p-3"
      aria-label="Primary navigation"
    >
      {NAV_ITEMS.map((item) => {
        const active = item.exact ? pathname === item.to : pathname.startsWith(item.to);
        const Icon = item.icon;
        return (
          <Link
            key={item.to}
            to={item.to}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
              active
                ? "bg-accent text-accent-foreground font-medium"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            <Icon className="h-[18px] w-[18px] shrink-0" />
            {item.label}
          </Link>
        );
      })}

      <div className="mt-auto pt-4">
        <Button variant="default" size="sm" className="w-full" asChild>
          <Link to="/new">
            <PenLine className="mr-1.5 h-4 w-4" />
            Write article
          </Link>
        </Button>
      </div>
    </nav>
  );
}
