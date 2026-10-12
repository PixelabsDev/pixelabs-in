import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { PenLine, LogOut, LogIn, UserRound, Menu } from "lucide-react";
import { useState } from "react";
import { useAuth } from "@/lib/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ThemeToggle";
import { NAV_ITEMS } from "@/components/shell/LeftNav";
import { cn } from "@/lib/utils";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

export function Header() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const pathname = useLocation().pathname;

  async function signOut() {
    await supabase.auth.signOut();
    navigate({ to: "/", replace: true });
  }

  return (
    <header className="sticky top-0 z-50 w-full border-b border-border bg-background/95 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-2 px-4">
        {/* Mobile hamburger */}
        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9 lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-[min(86vw,20rem)] p-0">
            <SheetHeader className="border-b border-border px-5 py-5 text-left">
              <SheetTitle className="font-display text-lg">Pixelabs.in</SheetTitle>
              <SheetDescription>Navigate your community</SheetDescription>
            </SheetHeader>
            <nav className="flex flex-col gap-1 overflow-y-auto p-3" aria-label="Mobile menu">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = item.exact ? pathname === item.to : pathname.startsWith(item.to);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setMenuOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors",
                      active
                        ? "bg-accent font-medium text-accent-foreground"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                    {item.label}
                  </Link>
                );
              })}
              <Link
                to="/new"
                onClick={() => setMenuOpen(false)}
                className="mt-2 flex min-h-11 items-center gap-3 rounded-lg bg-primary px-3 py-2.5 text-sm font-medium text-primary-foreground"
              >
                <PenLine className="h-[18px] w-[18px]" aria-hidden="true" />
                Write article
              </Link>
            </nav>
          </SheetContent>
        </Sheet>

        <Link
          to="/"
          className="flex items-center gap-1.5 font-display text-lg font-bold tracking-tight"
        >
          Pixelabs<span className="text-primary">.in</span>
        </Link>

        <div className="flex-1" />

        {/* Desktop auth buttons */}
        <div className="hidden items-center gap-1 lg:flex">
          {user ? (
            <>
              <Button variant="ghost" size="sm" asChild>
                <Link to="/profile">
                  <UserRound className="mr-1.5 h-4 w-4" aria-hidden="true" />
                  Profile
                </Link>
              </Button>
              <Button variant="ghost" size="sm" asChild>
                <Link to="/new">
                  <PenLine className="mr-1.5 h-4 w-4" aria-hidden="true" />
                  Write
                </Link>
              </Button>
              <Button variant="ghost" size="sm" onClick={signOut}>
                <LogOut className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Sign out
              </Button>
            </>
          ) : (
            <Button variant="ghost" size="sm" asChild>
              <Link to="/auth">
                <LogIn className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Sign in
              </Link>
            </Button>
          )}
        </div>

        {/* Mobile auth (compact) */}
        <div className="flex items-center gap-1 lg:hidden">
          {user ? (
            <>
              <Button variant="ghost" size="icon" className="h-9 w-9" asChild>
                <Link to="/new" aria-label="Write a new post">
                  <PenLine className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9"
                onClick={signOut}
                aria-label="Sign out"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
              </Button>
            </>
          ) : (
            <Button variant="ghost" size="sm" asChild>
              <Link to="/auth" aria-label="Sign in">
                <LogIn className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          )}
          <ThemeToggle />
        </div>

        {/* Desktop theme toggle */}
        <div className="hidden lg:block">
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
