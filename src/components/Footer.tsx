import { Link } from "@tanstack/react-router";

export function Footer() {
  const year = new Date().getFullYear();
  return (
    <footer className="border-t border-border px-4 py-6 text-center text-xs text-muted-foreground">
      <p>© {year} Pixelabs.in — a place to read and write.</p>
      <p className="mx-auto mt-2 max-w-2xl">
        Cookie notice: Pixelabs uses essential sign-in and preference cookies. Cloudflare Turnstile
        may use a security cookie on sign-in forms.{" "}
        <Link
          to="/privacy"
          hash="cookies"
          className="underline underline-offset-2 hover:text-foreground"
        >
          Cookie details
        </Link>
        .
      </p>
      <div className="mt-2 flex flex-wrap justify-center gap-3">
        <Link to="/ask-ai" className="hover:text-foreground">
          Ask AI
        </Link>
        <Link to="/support" className="hover:text-foreground">
          Support
        </Link>
        <Link to="/terms" className="hover:text-foreground">
          Terms
        </Link>
        <Link to="/privacy" className="hover:text-foreground">
          Privacy
        </Link>
        <Link to="/guidelines" className="hover:text-foreground">
          Community Guidelines
        </Link>
      </div>
    </footer>
  );
}
