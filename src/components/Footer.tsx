import { Link } from "@tanstack/react-router";

export function Footer() {
  const year = new Date().getFullYear();
  return (
    <footer className="mt-20 border-t border-border bg-background/60">
      <div className="mx-auto flex max-w-5xl flex-col items-center gap-3 px-5 py-8 text-sm text-muted-foreground sm:flex-row sm:justify-between">
        <p>© {year} Pixelabs.in — a place to read and write.</p>
        <nav className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
          <Link to="/support" className="hover:text-foreground">Support</Link>
          <Link to="/terms" className="hover:text-foreground">Terms</Link>
          <Link to="/privacy" className="hover:text-foreground">Privacy</Link>
          <Link to="/guidelines" className="hover:text-foreground">Community Guidelines</Link>
        </nav>
      </div>
    </footer>
  );
}
