import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/useAuth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { MessageSquare, ShieldQuestion, Trash2, Plus, ShieldCheck } from "lucide-react";
import { SignInTroubleFaq } from "@/components/SignInTroubleFaq";

export const Route = createFileRoute("/support/")({
  head: () => ({
    meta: [
      { title: "Support — Pixelabs.in" },
      {
        name: "description",
        content:
          "Get help, report bugs, or raise a data request. Public questions are visible to the community for transparency.",
      },
      { property: "og:title", content: "Support — Pixelabs.in" },
      {
        property: "og:description",
        content: "Get help, report bugs, or raise a data request on Pixelabs.in.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://web.pixelabs.in/support" },
      { name: "robots", content: "index,follow" },
    ],
    links: [{ rel: "canonical", href: "https://web.pixelabs.in/support" }],
  }),
  component: SupportPage,
  errorComponent: ({ error }) => (
    <ErrorView message={error instanceof Error ? error.message : "Something went wrong."} />
  ),
  notFoundComponent: () => <div className="p-6">Not found</div>,
});

function ErrorView({ message }: { message: string }) {
  return <div className="mx-auto max-w-3xl px-5 py-10 text-sm text-destructive">{message}</div>;
}

function SupportPage() {
  const { user } = useAuth();

  // Public tickets: readable by anyone (RLS "Public tickets readable by anyone").
  // Fetched directly via the Supabase client instead of a server function,
  // which avoids the JWT verification issue with ECC-signed tokens.
  const pub = useQuery({
    queryKey: ["support", "public"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("support_tickets")
        .select("id, title, category, status, created_at, updated_at, author_id")
        .eq("is_public", true)
        .in("category", ["question", "bug"])
        .order("updated_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });

  // My tickets: the author's own tickets (RLS "Author can read own tickets").
  // Direct client query — no server function, no JWT verification issue.
  const mine = useQuery({
    queryKey: ["support", "mine", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("support_tickets")
        .select("id, title, category, status, is_public, created_at, updated_at")
        .eq("author_id", user!.id)
        .order("updated_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!user,
  });

  // Current user's role — RLS "Users see own roles" lets each user read
  // only their own row in user_roles.
  const roleQ = useQuery({
    queryKey: ["myRole", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user!.id);
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!user,
  });
  const isAdmin = !!roleQ.data?.some((r: { role: string }) => r.role === "admin");

  // Admin: all tickets (RLS "Admin can read all tickets").
  const allQ = useQuery({
    queryKey: ["support", "all"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("support_tickets")
        .select("id, title, category, status, is_public, created_at, updated_at")
        .order("updated_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data ?? [];
    },
    enabled: isAdmin,
  });

  return (
    <main className="mx-auto max-w-3xl px-5 py-10">
      <header className="mb-8">
        <h1 className="font-display text-4xl font-semibold tracking-tight">Support</h1>
        <p className="mt-2 text-muted-foreground">
          Ask a question, report a bug, or raise a data request. Public questions stay visible so
          others can benefit from the answer.
        </p>
      </header>

      <section className="mb-10 grid gap-3 sm:grid-cols-3">
        <CategoryCard
          to="/support/new"
          search={{ category: "question" }}
          icon={<MessageSquare className="h-5 w-5" />}
          title="Ask a question"
          body="General help or feedback."
        />
        <CategoryCard
          to="/support/new"
          search={{ category: "pulse" }}
          icon={<ShieldQuestion className="h-5 w-5" />}
          title="Pulse query"
          body="A direct, private question to the team."
        />
        <CategoryCard
          to="/support/new"
          search={{ category: "data_deletion" }}
          icon={<Trash2 className="h-5 w-5" />}
          title="Delete my data"
          body="Formal data deletion request."
        />
      </section>

      <SignInTroubleFaq />

      {user && (
        <section className="mb-10">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-xl font-semibold">My tickets</h2>
            <Button asChild size="sm" variant="outline">
              <Link to="/support/new">
                <Plus className="mr-1 h-4 w-4" /> New ticket
              </Link>
            </Button>
          </div>
          <TicketList
            items={mine.data ?? []}
            loading={mine.isLoading}
            emptyText="No tickets yet."
          />
        </section>
      )}

      {isAdmin && (
        <section className="mb-10">
          <div className="mb-3 flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" />
            <h2 className="font-display text-xl font-semibold">All tickets (Admin)</h2>
            <Badge variant="secondary">{allQ.data?.length ?? 0}</Badge>
          </div>
          <TicketList
            items={allQ.data ?? []}
            loading={allQ.isLoading}
            emptyText="No tickets yet."
            showPrivate
          />
        </section>
      )}

      <section>
        <h2 className="mb-3 font-display text-xl font-semibold">Public tickets</h2>
        <TicketList
          items={pub.data ?? []}
          loading={pub.isLoading}
          emptyText="No public tickets yet."
        />
        {!user && (
          <p className="mt-4 text-sm text-muted-foreground">
            <Link to="/auth" className="text-primary hover:underline">
              Sign in
            </Link>{" "}
            to post a ticket.
          </p>
        )}
      </section>
    </main>
  );
}

function CategoryCard({
  to,
  search,
  icon,
  title,
  body,
}: {
  to: string;
  search: Record<string, string>;
  icon: React.ReactNode;
  title: string;
  body: string;
}) {
  return (
    <Link
      to={to as never}
      search={search as never}
      className="group rounded-lg border border-border bg-card p-4 transition-colors hover:bg-muted"
    >
      <div className="mb-2 inline-flex h-8 w-8 items-center justify-center rounded-md bg-primary/10 text-primary">
        {icon}
      </div>
      <div className="font-medium">{title}</div>
      <div className="text-sm text-muted-foreground">{body}</div>
    </Link>
  );
}

type Ticket = {
  id: string;
  title: string;
  category: string;
  status: string;
  is_public?: boolean;
  created_at?: string;
  updated_at?: string;
};

function TicketList({
  items,
  loading,
  emptyText,
  showPrivate,
}: {
  items: Ticket[];
  loading: boolean;
  emptyText: string;
  showPrivate?: boolean;
}) {
  if (loading) return <div className="text-sm text-muted-foreground">Loading…</div>;
  if (!items.length)
    return (
      <div className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
        {emptyText}
      </div>
    );
  return (
    <ul className="space-y-2">
      {items.map((t) => (
        <li key={t.id}>
          <Link
            to="/support/$id"
            params={{ id: t.id }}
            className="flex items-start justify-between gap-3 rounded-md border border-border bg-card p-4 transition-colors hover:bg-muted"
          >
            <div>
              <div className="font-medium">{t.title}</div>
              <div className="mt-1 flex flex-wrap gap-1.5 text-xs text-muted-foreground">
                <Badge variant="outline" className="capitalize">
                  {t.category.replace("_", " ")}
                </Badge>
                <Badge
                  variant={t.status === "resolved" ? "secondary" : "default"}
                  className="capitalize"
                >
                  {t.status.replace("_", " ")}
                </Badge>
                {showPrivate && t.is_public === false && <Badge variant="outline">Private</Badge>}
                {t.is_public === true && <Badge variant="outline">Public</Badge>}
              </div>
            </div>
            <div className="shrink-0 text-xs text-muted-foreground">
              {t.updated_at ? new Date(t.updated_at).toLocaleDateString() : ""}
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
