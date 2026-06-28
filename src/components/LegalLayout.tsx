import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

interface Props {
  title: string;
  updated: string;
  children: ReactNode;
}

export function LegalLayout({ title, updated, children }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-5 py-12">
      <Link to="/" className="text-xs text-muted-foreground hover:text-foreground">← Back to home</Link>
      <header className="mt-6 border-b border-border pb-6">
        <h1 className="font-display text-4xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">Last updated: {updated}</p>
      </header>
      <div className="mt-6 rounded-lg border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
        <strong className="text-foreground">Note:</strong> This is a starter template
        provided for transparency. It is not legal advice. Please review it with
        a qualified lawyer before relying on it for your own use of Pixelabs.in.
      </div>
      <article className="prose-post mt-8 max-w-none">{children}</article>
    </main>
  );
}
