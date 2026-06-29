import { Link, useNavigate } from "@tanstack/react-router";
import { PenLine, LogOut, LogIn, UserRound, Shield } from "lucide-react";
import { useAuth } from "@/lib/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ThemeToggle";

export function Header() {
  const { user, isAdmin } = useAuth();
  const navigate = useNavigate();

  async function signOut() {
    await supabase.auth.signOut();
    navigate({ to: "/", replace: true });
  }

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4">
        <Link to="/" className="flex items-center gap-2">
          <svg width="28" height="28" viewBox="0 0 16 16" className="text-foreground" aria-hidden="true">
            <rect x="2" y="2" width="5" height="5" fill="currentColor" />
            <rect x="9" y="2" width="5" height="5" fill="currentColor" opacity="0.35" />
            <rect x="2" y="9" width="5" height="5" fill="currentColor" opacity="0.35" />
            <rect x="9" y="9" width="5" height="5" fill="currentColor" />
          </svg>
          <span className="font-display text-lg font-semibold tracking-tight">Pixelabs<span className="text-muted-foreground">.in</span></span>
        </Link>
        <nav className="flex items-center gap-1">
          {user ? (
            <>
              <Button asChild variant="ghost" size="sm" className="gap-2">
                <Link to="/profile"><UserRound className="h-4 w-4" /> Profile</Link>
              </Button>
              <Button asChild variant="ghost" size="sm" className="gap-2">
                <Link to="/new"><PenLine className="h-4 w-4" /> Write</Link>
              </Button>
              {isAdmin && (
                <Button asChild variant="ghost" size="sm" className="gap-2">
                  <Link to="/admin"><Shield className="h-4 w-4" /> Admin</Link>
                </Button>
              )}
              <ThemeToggle />
              <Button variant="ghost" size="sm" className="gap-2" onClick={signOut}>
                <LogOut className="h-4 w-4" /> Sign out
              </Button>
            </>
          ) : (
            <>
              <ThemeToggle />
              <Button asChild size="sm" className="gap-2">
                <Link to="/auth"><LogIn className="h-4 w-4" /> Sign in</Link>
              </Button>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
