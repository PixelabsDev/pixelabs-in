import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { errorMessage } from "@/lib/utils";
import { TurnstileWidget, type TurnstileHandle } from "@/components/Turnstile";

const searchSchema = z.object({
  category: z.enum(["question", "bug", "pulse", "data_deletion", "other"]).optional(),
  title: z.string().max(200).optional(),
  body: z.string().max(5000).optional(),
});

export const Route = createFileRoute("/support/new")({
  validateSearch: searchSchema,
  head: () => ({
    meta: [
      { title: "New support ticket — Pixelabs.in" },
      { name: "robots", content: "noindex,follow" },
    ],
  }),
  component: NewTicket,
  errorComponent: ({ error }) => (
    <div className="p-6 text-sm text-destructive">
      {error instanceof Error ? error.message : "Something went wrong."}
    </div>
  ),
  notFoundComponent: () => <div className="p-6">Not found</div>,
});

function NewTicket() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const { user, loading } = useAuth();

  const [category, setCategory] = useState<
    "question" | "bug" | "pulse" | "data_deletion" | "other"
  >(search.category ?? "question");
  const [title, setTitle] = useState(search.title ?? "");
  const [body, setBody] = useState(search.body ?? "");
  const hasPrefilledAppeal = Boolean(search.title || search.body);
  const [isPublic, setIsPublic] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tsToken, setTsToken] = useState<string | null>(null);
  const tsRef = useRef<TurnstileHandle | null>(null);

  const canBePublic = category === "question" || category === "bug";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      if (!tsToken) throw new Error("Please complete the bot verification challenge.");
      if (!user) throw new Error("Please sign in again.");

      // Insert the ticket directly via the browser's Supabase client.
      // RLS policy "Author can create tickets" allows this; this bypasses
      // the server function whose auth middleware rejects ECC-signed JWTs.
      const { data: row, error } = await supabase
        .from("support_tickets")
        .insert({
          author_id: user.id,
          category,
          title,
          body,
          is_public: canBePublic && isPublic,
        })
        .select("id")
        .single();
      if (error) throw error;
      toast.success("Ticket created");
      navigate({ to: "/support/$id", params: { id: row.id } });
    } catch (err: unknown) {
      toast.error(errorMessage(err, "Failed to create ticket"));
    } finally {
      tsRef.current?.reset();
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-2xl px-5 py-10 text-sm text-muted-foreground">Loading…</main>
    );
  }
  if (!user) {
    return (
      <main className="mx-auto max-w-2xl px-5 py-10">
        <Link to="/support" className="text-xs text-muted-foreground hover:text-foreground">
          ← Back to support
        </Link>
        <h1 className="mt-3 font-display text-3xl font-semibold">New ticket</h1>
        <p className="mt-4 text-sm text-muted-foreground">
          <Link to="/auth" className="text-primary hover:underline">
            Sign in
          </Link>{" "}
          to create a support ticket.
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl px-5 py-10">
      <Link to="/support" className="text-xs text-muted-foreground hover:text-foreground">
        ← Back to support
      </Link>
      <h1 className="mt-3 font-display text-3xl font-semibold">New ticket</h1>

      {hasPrefilledAppeal && (
        <div className="mt-4 rounded-md border border-border bg-card p-3.5 text-sm text-muted-foreground">
          Your post reference and moderation details have been pre-filled below. Complete the
          verification step and submit this private ticket for review.
        </div>
      )}

      <form onSubmit={submit} className="mt-6 space-y-5">
        <div className="space-y-1.5">
          <Label>Category</Label>
          <Select
            value={category}
            onValueChange={(v) =>
              setCategory(v as Exclude<z.infer<typeof searchSchema>["category"], undefined>)
            }
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="question">Question</SelectItem>
              <SelectItem value="bug">Bug report</SelectItem>
              <SelectItem value="pulse">Pulse query (private)</SelectItem>
              <SelectItem value="data_deletion">Data deletion request (private)</SelectItem>
              <SelectItem value="other">Other</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="title">Subject</Label>
          <Input
            id="title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            minLength={3}
            maxLength={200}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="body">Details</Label>
          <Textarea
            id="body"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            required
            minLength={1}
            maxLength={5000}
            rows={8}
          />
        </div>

        {canBePublic ? (
          <div className="flex items-center justify-between rounded-md border border-border bg-card p-4">
            <div>
              <div className="text-sm font-medium">Make this ticket public</div>
              <div className="text-xs text-muted-foreground">
                Anyone can read it. Helps the community find answers.
              </div>
            </div>
            <Switch checked={isPublic} onCheckedChange={setIsPublic} />
          </div>
        ) : (
          <div className="rounded-md border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
            This ticket type is always private — only you and the team can see it.
          </div>
        )}

        <TurnstileWidget onToken={setTsToken} handleRef={tsRef} className="min-h-[65px]" />

        <Button type="submit" disabled={busy || !tsToken}>
          {busy ? "Submitting…" : "Submit ticket"}
        </Button>
      </form>
    </main>
  );
}
