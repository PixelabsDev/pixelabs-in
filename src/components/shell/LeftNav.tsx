import { Link } from "@tanstack/react-router";
import { Home, Compass, Search, Newspaper, Bell, Bookmark, MessageCircle, UserRound, UserRoundSearch, Shield, PenLine, Sparkles } from "lucide-react";
import { useAuth } from "@/lib/useAuth";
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
  const { isAdmin } = useAuth();

  return (
    <nav className="sticky top-[73px] flex max-h-[calc(100vh-89px)] flex-col gap-1 overflow-y-auto pb-6">
      {NAV_ITEMS.map((item) => (
        <Link
          key={item.to}
          to={item.to}
          activeOptions={{ exact: item.exact }}
          className="group flex items-center gap-3 rounded-xl px-3 py-2.5 text-[0.95rem] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground data-[status=active]:bg-muted data-[status=active]:text-foreground"
        >
          <item.icon className="h-[18px] w-[18px] shrink-0" />
          <span className="truncate">{item.label}</span>
        </Link>
      ))}

      {isAdmin && (
        <Link
          to="/admin"
          className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-[0.95rem] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground data-[status=active]:bg-muted data-[status=active]:text-foreground"
        >
          <Shield className="h-[18px] w-[18px] shrink-0" />
          <span className="truncate">Admin</span>
        </Link>
      )}

      <Button asChild className="mt-4 h-11 w-full gap-2 rounded-xl">
        <Link to="/new">
          <PenLine className="h-4 w-4" /> Write article
        </Link>
      </Button>
    </nav>
  );
}
