import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { Heart, MessageCircle, UserPlus, Repeat2 } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/useAuth";
import { Button } from "@/components/ui/button";
import type { FeedAuthor } from "@/lib/feed";
import { PushToggle } from "@/components/PushPrompt";

export const Route = createFileRoute("/notifications")({
  head: () => ({
    meta: [
      { title: "Notifications — Pixelabs.in" },
      { name: "description", content: "Recent likes, replies, reposts, and new followers on your Pixelabs.in activity." },
      { property: "og:title", content: "Notifications — Pixelabs.in" },
      { property: "og:description", content: "Your latest activity on Pixelabs.in." },
      { property: "og:type", content: "website" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: NotificationsPage,
});

type Kind = "like" | "reply" | "repost" | "follow";

interface Activity {
  id: string;
  kind: Kind;
  created_at: string;
  actor_id: string;
  actor: FeedAuthor | null;
  noteId?: string;
  preview?: string;
}

async function fetchActivity(uid: string): Promise<Activity[]> {
  const { data: myNotes } = await supabase.from("notes").select("id, body").eq("author_id", uid);
  const noteIds = (myNotes ?? []).map((n) => n.id);
  const bodyById = new Map((myNotes ?? []).map((n) => [n.id, n.body]));

  const { data: myPosts } = await supabase.from("posts").select("id, title").eq("author_id", uid);
  const postIds = (myPosts ?? []).map((p) => p.id);
  const postTitleById = new Map((myPosts ?? []).map((p) => [p.id, p.title]));

  const [likes, replies, reposts, follows, comments] = await Promise.all([
    noteIds.length
      ? supabase.from("note_likes").select("note_id, user_id, created_at").in("note_id", noteIds).order("created_at", { ascending: false }).limit(30)
      : Promise.resolve({ data: [] as { note_id: string; user_id: string; created_at: string }[] }),
    noteIds.length
      ? supabase.from("notes").select("id, parent_id, author_id, body, created_at").in("parent_id", noteIds).order("created_at", { ascending: false }).limit(30)
      : Promise.resolve({ data: [] as { id: string; parent_id: string | null; author_id: string; body: string; created_at: string }[] }),
    noteIds.length
      ? supabase.from("reposts").select("id, note_id, user_id, created_at").in("note_id", noteIds).order("created_at", { ascending: false }).limit(30)
      : Promise.resolve({ data: [] as { id: string; note_id: string | null; user_id: string; created_at: string }[] }),
    supabase.from("follows").select("follower_id, created_at").eq("following_id", uid).order("created_at", { ascending: false }).limit(30),
    postIds.length
      ? supabase.from("comments").select("id, post_id, author_id, content, created_at").in("post_id", postIds).order("created_at", { ascending: false }).limit(30)
      : Promise.resolve({ data: [] as { id: string; post_id: string; author_id: string; content: string; created_at: string }[] }),
  ]);

  const items: Activity[] = [];
  (likes.data ?? []).forEach((l) => {
    if (l.user_id === uid) return;
    items.push({ id: `like-${l.note_id}-${l.user_id}`, kind: "like", created_at: l.created_at, actor_id: l.user_id, actor: null, noteId: l.note_id, preview: bodyById.get(l.note_id) });
  });
  (replies.data ?? []).forEach((r) => {
    if (r.author_id === uid) return;
    items.push({ id: `reply-${r.id}`, kind: "reply", created_at: r.created_at, actor_id: r.author_id, actor: null, noteId: r.parent_id ?? undefined, preview: r.body });
  });
  (reposts.data ?? []).forEach((r) => {
    if (r.user_id === uid || !r.note_id) return;
    items.push({ id: `repost-${r.id}`, kind: "repost", created_at: r.created_at, actor_id: r.user_id, actor: null, noteId: r.note_id, preview: bodyById.get(r.note_id) });
  });
  (follows.data ?? []).forEach((f) => {
    items.push({ id: `follow-${f.follower_id}`, kind: "follow", created_at: f.created_at, actor_id: f.follower_id, actor: null });
  });
  (comments.data ?? []).forEach((c) => {
    if (c.author_id === uid) return;
    const postTitle = postTitleById.get(c.post_id);
    items.push({ id: `comment-${c.id}`, kind: "reply", created_at: c.created_at, actor_id: c.author_id, actor: null, preview: postTitle ? `on "${postTitle}"` : undefined, noteId: c.post_id });
  });

  const actorIds = Array.from(new Set(items.map((i) => i.actor_id)));
  if (actorIds.length) {
    const { data: profs } = await supabase.from("profiles").select("id, display_name, username, avatar_url").in("id", actorIds);
    const map = new Map((profs ?? []).map((p) => [p.id, p as FeedAuthor]));
    items.forEach((i) => (i.actor = map.get(i.actor_id) ?? null));
  }

  return items.sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).slice(0, 40);
}

const ICONS: Record<Kind, React.ElementType> = { like: Heart, reply: MessageCircle, repost: Repeat2, follow: UserPlus };
const LABELS: Record<Kind, string> = { like: "liked your post", reply: "replied to your post", repost: "reposted your post", follow: "started following you" };

function NotificationsPage() {
  const { user, loading } = useAuth();
  const activity = useQuery({
    queryKey: ["activity", user?.id],
    queryFn: () => fetchActivity(user!.id),
    enabled: !!user,
  });

  if (!loading && !user) {
    return (
      <div className="rounded-2xl border border-border bg-card p-8 text-center">
        <p className="text-sm text-muted-foreground">Sign in to see your notifications.</p>
        <Button asChild className="mt-3 rounded-xl"><Link to="/auth">Sign in</Link></Button>
      </div>
    );
  }

  return (
    <div>
      <h1 className="mb-4 font-display text-2xl font-semibold tracking-tight">Notifications</h1>
      <PushToggle />
      <div className="space-y-2">
        {activity.isPending && [0, 1, 2].map((i) => (
          <div key={i} className="h-16 animate-pulse rounded-2xl border border-border bg-card" />
        ))}
        {activity.data?.length === 0 && (
          <p className="rounded-2xl border border-dashed border-border py-14 text-center text-sm text-muted-foreground">
            No activity yet.
          </p>
        )}
        {activity.data?.map((a) => {
          const Icon = ICONS[a.kind];
          const row = (
            <div className="flex items-start gap-3 rounded-2xl border border-border bg-card p-3.5 transition-colors hover:bg-muted/50">
              <Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <Avatar profile={a.actor} className="h-8 w-8 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-sm">
                  <span className="font-semibold">{a.actor?.display_name ?? "Someone"}</span>{" "}
                  <span className="text-muted-foreground">{LABELS[a.kind]}</span>
                </p>
                {a.preview && <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{a.preview}</p>}
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {formatDistanceToNow(new Date(a.created_at), { addSuffix: true })}
                </p>
              </div>
            </div>
          );
          if (a.noteId) {
            return <Link key={a.id} to="/note/$id" params={{ id: a.noteId }} className="block">{row}</Link>;
          }
          if (a.actor?.username) {
            return (
              <Link key={a.id} to="/u/$username" params={{ username: a.actor.username }} search={{ tab: undefined }} className="block">
                {row}
              </Link>
            );
          }
          return <div key={a.id}>{row}</div>;
        })}
      </div>
    </div>
  );
}
