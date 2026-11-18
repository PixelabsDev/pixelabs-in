import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Heart, MessageCircle, Repeat2, Bookmark, Share2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { notifyNoteLike } from "@/lib/notify.functions";
import { useAuth } from "@/lib/useAuth";
import { cn } from "@/lib/utils";

interface Props {
  target: "note" | "post";
  id: string;
  /** Link used for the reply / comment action. */
  replyTo: { to: string; params: Record<string, string> };
  likeCount?: number;
  replyCount: number;
  repostCount?: number;
  shareUrl: string;
}

export function FeedActions({
  target,
  id,
  replyTo,
  likeCount = 0,
  replyCount,
  repostCount = 0,
  shareUrl,
}: Props) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const col = target === "note" ? "note_id" : "post_id";

  const [liked, setLiked] = useState(false);
  const [likes, setLikes] = useState(likeCount);
  const [reposted, setReposted] = useState(false);
  const [reposts, setReposts] = useState(repostCount);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setLikes(likeCount);
    setReposts(repostCount);
  }, [likeCount, repostCount]);

  useEffect(() => {
    if (!user) {
      setLiked(false);
      setReposted(false);
      setSaved(false);
      return;
    }
    let cancelled = false;
    (async () => {
      const [likeRes, repostRes, bookmarkRes] = await Promise.all([
        target === "note"
          ? supabase
              .from("note_likes")
              .select("note_id")
              .eq("note_id", id)
              .eq("user_id", user.id)
              .maybeSingle()
          : Promise.resolve({ data: null }),
        supabase.from("reposts").select("id").eq(col, id).eq("user_id", user.id).maybeSingle(),
        supabase.from("bookmarks").select("id").eq(col, id).eq("user_id", user.id).maybeSingle(),
      ]);
      if (cancelled) return;
      setLiked(!!likeRes.data);
      setReposted(!!repostRes.data);
      setSaved(!!bookmarkRes.data);
    })();
    return () => {
      cancelled = true;
    };
  }, [id, user, target, col]);

  function requireAuth() {
    if (user) return true;
    navigate({ to: "/auth", search: { redirect: window.location.pathname } });
    return false;
  }

  async function toggleLike() {
    if (!requireAuth() || target !== "note" || !user) return;
    if (liked) {
      setLiked(false);
      setLikes((n) => Math.max(0, n - 1));
      await supabase.from("note_likes").delete().eq("note_id", id).eq("user_id", user.id);
    } else {
      setLiked(true);
      setLikes((n) => n + 1);
      const { error } = await supabase.from("note_likes").insert({ note_id: id, user_id: user.id });
      if (error) {
        setLiked(false);
        setLikes((n) => Math.max(0, n - 1));
        toast.error(error.message);
      } else void notifyNoteLike({ data: { noteId: id } }).catch(() => undefined);
    }
  }

  async function toggleRepost() {
    if (!requireAuth() || !user) return;
    if (reposted) {
      setReposted(false);
      setReposts((n) => Math.max(0, n - 1));
      await supabase.from("reposts").delete().eq(col, id).eq("user_id", user.id);
    } else {
      setReposted(true);
      setReposts((n) => n + 1);
      const { error } = await supabase
        .from("reposts")
        .insert(
          target === "note" ? { note_id: id, user_id: user.id } : { post_id: id, user_id: user.id },
        );
      if (error) {
        setReposted(false);
        setReposts((n) => Math.max(0, n - 1));
        toast.error(error.message);
      } else toast.success("Reposted.");
    }
  }

  async function toggleBookmark() {
    if (!requireAuth() || !user) return;
    if (saved) {
      setSaved(false);
      await supabase.from("bookmarks").delete().eq(col, id).eq("user_id", user.id);
    } else {
      setSaved(true);
      const { error } = await supabase
        .from("bookmarks")
        .insert(
          target === "note" ? { note_id: id, user_id: user.id } : { post_id: id, user_id: user.id },
        );
      if (error) {
        setSaved(false);
        toast.error(error.message);
      } else toast.success("Saved to bookmarks.");
    }
  }

  async function share() {
    const url = `${window.location.origin}${shareUrl}`;
    try {
      if (navigator.share) await navigator.share({ url });
      else {
        await navigator.clipboard.writeText(url);
        toast.success("Link copied.");
      }
    } catch {
      /* dismissed */
    }
  }

  const base =
    "flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted";

  return (
    <div className="mt-3 flex items-center gap-1">
      {target === "note" && (
        <button
          type="button"
          onClick={toggleLike}
          className={cn(base, liked && "text-primary")}
          aria-pressed={liked}
          aria-label={
            likes > 0
              ? liked
                ? `Unlike (${likes})`
                : `Like (${likes})`
              : liked
                ? "Unlike"
                : "Like"
          }
        >
          <Heart className={cn("h-4 w-4", liked && "fill-current")} />
          {likes > 0 && likes}
        </button>
      )}
      <Link
        to={replyTo.to}
        params={replyTo.params}
        className={base}
        aria-label={`Reply (${replyCount})`}
      >
        <MessageCircle className="h-4 w-4" />
        {replyCount > 0 && replyCount}
      </Link>
      <button
        type="button"
        onClick={toggleRepost}
        className={cn(base, reposted && "text-primary")}
        aria-pressed={reposted}
        aria-label={
          reposts > 0
            ? reposted
              ? `Undo repost (${reposts})`
              : `Repost (${reposts})`
            : reposted
              ? "Undo repost"
              : "Repost"
        }
      >
        <Repeat2 className="h-4 w-4" />
        {reposts > 0 && reposts}
      </button>
      <button
        type="button"
        onClick={toggleBookmark}
        className={cn(base, saved && "text-primary")}
        aria-pressed={saved}
        aria-label={saved ? "Remove bookmark" : "Bookmark"}
      >
        <Bookmark className={cn("h-4 w-4", saved && "fill-current")} />
      </button>
      <button type="button" onClick={share} className={cn(base, "ml-auto")} aria-label="Share">
        <Share2 className="h-4 w-4" />
      </button>
    </div>
  );
}
