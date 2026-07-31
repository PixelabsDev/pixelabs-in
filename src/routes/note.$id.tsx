import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { AppShell } from "@/components/shell/AppShell";
import { Composer } from "@/components/Composer";
import { OwnerMenu } from "@/components/OwnerMenu";
import { FeedActions } from "@/components/FeedActions";
import { Avatar } from "@/components/Avatar";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/useAuth";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import type { FeedAuthor } from "@/lib/feed";
import { Poll } from "@/components/Poll";
import { LinkPreview, firstUrl } from "@/components/LinkPreview";
import { FollowButton } from "@/components/FollowButton";

export const Route = createFileRoute("/note/$id")({
  head: () => ({
    meta: [
      { title: "Post — Pixelabs.in" },
      { name: "description", content: "Read this post and its replies on Pixelabs.in." },
      { property: "og:title", content: "Post — Pixelabs.in" },
      { property: "og:description", content: "Read this post and its replies on Pixelabs.in." },
      { property: "og:type", content: "article" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: NotePage,
});

interface NoteRow {
  id: string;
  body: string;
  image_urls: string[] | null;
  created_at: string;
  author_id: string;
  is_private: boolean;
  parent_id: string | null;
}

async function fetchThread(id: string) {
  const { data: note, error } = await supabase
    .from("notes")
    .select("id, body, image_urls, created_at, author_id, is_private, parent_id")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!note) return null;

  const { data: replies } = await supabase
    .from("notes")
    .select("id, body, image_urls, created_at, author_id, is_private, parent_id")
    .eq("parent_id", id)
    .order("created_at", { ascending: true });

  const rows = [note as NoteRow, ...((replies ?? []) as NoteRow[])];
  const ids = Array.from(new Set(rows.map((r) => r.author_id)));
  const { data: profs } = await supabase
    .from("profiles")
    .select("id, display_name, username, avatar_url")
    .in("id", ids);
  const map = new Map((profs ?? []).map((p) => [p.id, p as FeedAuthor]));

  const { data: likes } = await supabase.from("note_likes").select("note_id").eq("note_id", id);

  return {
    note: { ...(note as NoteRow), author: map.get(note.author_id) ?? null },
    likeCount: (likes ?? []).length,
    replies: ((replies ?? []) as NoteRow[]).map((r) => ({ ...r, author: map.get(r.author_id) ?? null })),
  };
}

function NoteBody({ row, showPoll }: { row: NoteRow & { author: FeedAuthor | null }; showPoll?: boolean }) {
  const url = firstUrl(row.body);
  return (
    <div className="flex gap-3">
      <Avatar profile={row.author} className="h-10 w-10 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-sm">
          <span className="truncate font-semibold">{row.author?.display_name ?? "Writer"}</span>
          <span className="text-muted-foreground">·</span>
          <span className="shrink-0 text-xs text-muted-foreground">
            {formatDistanceToNow(new Date(row.created_at), { addSuffix: true })}
          </span>
          <span className="ml-auto shrink-0">
            <FollowButton userId={row.author_id} />
          </span>
        </div>
        <p className="mt-1.5 whitespace-pre-wrap text-[0.95rem] leading-relaxed">{row.body}</p>
        {url && <LinkPreview url={url} />}
        {showPoll && <Poll noteId={row.id} />}
        {(row.image_urls ?? []).length > 0 && (
          <div className={(row.image_urls ?? []).length > 1 ? "mt-3 grid grid-cols-2 gap-2" : "mt-3"}>
            {(row.image_urls ?? []).map((url) => (
              <img key={url} src={url} alt="" loading="lazy" className="max-h-80 w-full rounded-xl border border-border object-cover" />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function NotePage() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const thread = useQuery({ queryKey: ["note", id], queryFn: () => fetchThread(id) });

  async function expandToArticle() {
    if (!thread.data) return;
    const parts = [thread.data.note.body, ...thread.data.replies.filter((r) => r.author_id === user?.id).map((r) => r.body)];
    const draft = parts.join("\n\n");
    try {
      sessionStorage.setItem("pixelabs:article-draft", draft);
    } catch { /* storage blocked */ }
    toast.success("Draft copied into the article editor.");
    navigate({ to: "/new" });
  }

  return (
    <AppShell>
      <Link to="/" className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back to feed
      </Link>

      {thread.isPending && <div className="h-40 animate-pulse rounded-2xl border border-border bg-card" />}
      {thread.data === null && <p className="py-12 text-center text-sm text-muted-foreground">This post is unavailable.</p>}

      {thread.data && (
        <>
          <article className="rounded-2xl border border-border bg-card p-4">
            <div className="flex justify-end">
              <OwnerMenu
                kind="note"
                id={thread.data.note.id}
                authorId={thread.data.note.author_id}
                redirectAfterDelete
              />
            </div>
            <NoteBody row={thread.data.note} showPoll />
            <FeedActions
              target="note"
              id={thread.data.note.id}
              replyTo={{ to: "/note/$id", params: { id: thread.data.note.id } }}
              likeCount={thread.data.likeCount}
              replyCount={thread.data.replies.length}
              shareUrl={`/note/${thread.data.note.id}`}
            />
            {user?.id === thread.data.note.author_id && (
              <Button variant="outline" size="sm" className="mt-3 rounded-xl" onClick={expandToArticle}>
                Expand to article
              </Button>
            )}
          </article>

          <div className="mt-4">
            <Composer parentId={id} placeholder="Write a reply…" />
          </div>

          <div className="mt-4 space-y-3">
            {thread.data.replies.map((r) => (
              <article key={r.id} className="rounded-2xl border border-border bg-card p-4">
                <div className="flex justify-end">
                  <OwnerMenu kind="note" id={r.id} authorId={r.author_id} />
                </div>
                <NoteBody row={r} />
              </article>
            ))}
          </div>
        </>
      )}
    </AppShell>
  );
}
