import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { useEffect } from "react";
import { Heart, MessageCircle, UserPlus, Repeat2, MessageSquare, Trash2 } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/useAuth";
import { Button } from "@/components/ui/button";
import type { FeedAuthor } from "@/lib/feed";
import { PushToggle } from "@/components/PushPrompt";
import { toast } from "sonner";

export const Route = createFileRoute("/notifications")({
  head: () => ({
    meta: [
      { title: "Notifications — Pixelabs.in" },
      {
        name: "description",
        content: "Recent likes, replies, reposts, and new followers on your Pixelabs.in activity.",
      },
      { property: "og:title", content: "Notifications — Pixelabs.in" },
      { property: "og:description", content: "Your latest activity on Pixelabs.in." },
      { property: "og:type", content: "website" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: NotificationsPage,
});

type Kind = "like" | "reply" | "repost" | "follow" | "comment";

interface Activity {
  id: string;
  kind: Kind;
  created_at: string;
  actor_id: string;
  actor: FeedAuthor | null;
  noteId?: string;
  postId?: string;
  preview?: string;
}

async function fetchActivity(uid: string): Promise<Activity[]> {
  const { data, error } = await supabase
    .from("notifications")
    .select("id, kind, created_at, actor_id, note_id, post_id, preview")
    .eq("user_id", uid)
    .order("created_at", { ascending: false })
    .limit(40);

  if (error) throw error;

  const items: Activity[] = (data ?? []).map((n) => ({
    id: n.id,
    kind: n.kind as Kind,
    created_at: n.created_at,
    actor_id: n.actor_id,
    actor: null,
    noteId: n.note_id ?? undefined,
    postId: n.post_id ?? undefined,
    preview: n.preview ?? undefined,
  }));

  const actorIds = Array.from(new Set(items.map((i) => i.actor_id)));
  if (actorIds.length) {
    const { data: profs } = await supabase
      .from("profiles")
      .select("id, display_name, username, avatar_url")
      .in("id", actorIds);
    const map = new Map((profs ?? []).map((p) => [p.id, p as FeedAuthor]));
    items.forEach((i) => (i.actor = map.get(i.actor_id) ?? null));
  }

  return items;
}

const ICONS: Record<Kind, React.ElementType> = {
  like: Heart,
  reply: MessageCircle,
  repost: Repeat2,
  follow: UserPlus,
  comment: MessageSquare,
};

function labelFor(a: Activity): string {
  if (a.kind === "like" && a.postId) return "liked your article";
  switch (a.kind) {
    case "like":
      return "liked your post";
    case "reply":
      return "replied to your post";
    case "repost":
      return "reposted your post";
    case "follow":
      return "started following you";
    case "comment":
      return "commented on your article";
  }
}

function NotificationsPage() {
  const { user, loading } = useAuth();
  const queryClient = useQueryClient();

  const activity = useQuery({
    queryKey: ["activity", user?.id],
    queryFn: () => fetchActivity(user!.id),
    enabled: !!user,
  });

  const dismiss = useMutation({
    mutationFn: async (notificationId: string) => {
      const { error } = await supabase
        .from("notifications")
        .delete()
        .eq("id", notificationId)
        .eq("user_id", user!.id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["activity", user?.id] }),
    onError: () => toast.error("Could not remove this notification. Please try again."),
  });

  useEffect(() => {
    if (!user) return;

    const channel = supabase
      .channel("notifications-realtime")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ["activity", user.id] });
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, queryClient]);

  if (!loading && !user) {
    return (
      <div className="rounded-2xl border border-border bg-card p-8 text-center">
        <p className="text-sm text-muted-foreground">Sign in to see your notifications.</p>
        <Button asChild className="mt-3 rounded-xl">
          <Link to="/auth">Sign in</Link>
        </Button>
      </div>
    );
  }

  return (
    <div>
      <h1 className="mb-4 font-display text-2xl font-semibold tracking-tight">Notifications</h1>
      <PushToggle />
      <div className="space-y-2">
        {activity.isPending &&
          [0, 1, 2].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-2xl border border-border bg-card" />
          ))}
        {activity.data?.length === 0 && (
          <p className="rounded-2xl border border-dashed border-border py-14 text-center text-sm text-muted-foreground">
            No activity yet.
          </p>
        )}
        {activity.data?.map((a) => {
          const Icon = ICONS[a.kind];
          const content = (
            <>
              <Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <Avatar profile={a.actor} className="h-8 w-8 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-sm">
                  <span className="font-semibold">{a.actor?.display_name ?? "Someone"}</span>{" "}
                  <span className="text-muted-foreground">{labelFor(a)}</span>
                </p>
                {a.preview && (
                  <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{a.preview}</p>
                )}
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {formatDistanceToNow(new Date(a.created_at), { addSuffix: true })}
                </p>
              </div>
            </>
          );
          const linkClass = "flex min-w-0 flex-1 items-start gap-3 rounded-xl p-1";
          return (
            <div
              key={a.id}
              className="flex items-center gap-2 rounded-2xl border border-border bg-card p-2.5 transition-colors hover:bg-muted/50"
            >
              {a.noteId ? (
                <Link to="/note/$id" params={{ id: a.noteId }} className={linkClass}>
                  {content}
                </Link>
              ) : a.actor?.username ? (
                <Link
                  to="/u/$username"
                  params={{ username: a.actor.username }}
                  search={{ tab: undefined }}
                  className={linkClass}
                >
                  {content}
                </Link>
              ) : (
                <div className={linkClass}>{content}</div>
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-9 w-9 shrink-0 text-muted-foreground hover:text-destructive"
                aria-label={`Remove notification from ${a.actor?.display_name ?? "Someone"}`}
                title="Remove notification"
                disabled={dismiss.isPending}
                onClick={() => dismiss.mutate(a.id)}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
