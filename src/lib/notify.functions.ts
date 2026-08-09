import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function actorName(
  supabase: { from: (t: string) => any },
  userId: string,
): Promise<{ name: string; avatar?: string; username?: string }> {
  const { data } = await supabase
    .from("profiles")
    .select("username, display_name, avatar_url")
    .eq("id", userId)
    .maybeSingle();
  return {
    name: data?.display_name ?? data?.username ?? "Someone",
    avatar: data?.avatar_url ?? undefined,
    username: data?.username ?? undefined,
  };
}

/** Ring the callee's devices so they can answer or reject from the notification. */
export const notifyIncomingCall = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        recipientId: z.string().uuid(),
        callId: z.string().uuid(),
        video: z.boolean().default(false),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const me = await actorName(context.supabase, context.userId);
    const { pushToUser } = await import("@/lib/push-broadcast.server");
    return pushToUser(data.recipientId, {
      title: `Incoming ${data.video ? "video" : "voice"} call`,
      body: `${me.name} is calling you.`,
      url: me.username ? `/messages/${me.username}` : "/messages",
      tag: `call-${data.callId}`,
      icon: me.avatar,
      kind: "call",
      callId: data.callId,
      requireInteraction: true,
      actions: [
        { action: "answer", title: "Answer" },
        { action: "decline", title: "Reject" },
      ],
    });
  });

/** Clear the ringing notification once the call is answered, cancelled or missed. */
export const clearCallNotification = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ recipientId: z.string().uuid(), callId: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data }) => {
    const { pushToUser } = await import("@/lib/push-broadcast.server");
    return pushToUser(data.recipientId, {
      title: "",
      tag: `call-${data.callId}`,
      close: true,
    });
  });

/** Tell someone they gained a new follower. */
export const notifyFollow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ targetUserId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    if (data.targetUserId === context.userId) return { sent: 0, failed: 0 };
    const me = await actorName(context.supabase, context.userId);
    const { pushToUser } = await import("@/lib/push-broadcast.server");
    return pushToUser(data.targetUserId, {
      title: "New follower",
      body: `${me.name} started following you.`,
      url: me.username ? `/u/${me.username}` : "/notifications",
      tag: `follow-${context.userId}`,
      icon: me.avatar,
    });
  });

/** Tell an author that someone liked their post. */
export const notifyNoteLike = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ noteId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: note } = await context.supabase
      .from("notes")
      .select("id, author_id, body")
      .eq("id", data.noteId)
      .maybeSingle();
    if (!note || note.author_id === context.userId) return { sent: 0, failed: 0 };
    const me = await actorName(context.supabase, context.userId);
    const preview = (note.body ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
    const { pushToUser } = await import("@/lib/push-broadcast.server");
    return pushToUser(note.author_id, {
      title: `${me.name} liked your post`,
      body: preview,
      url: `/note/${note.id}`,
      tag: `like-${note.id}`,
      icon: me.avatar,
    });
  });

/** Tell an author that someone commented on their article. */
export const notifyComment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ postId: z.string().uuid(), preview: z.string().max(300) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { data: post } = await context.supabase
      .from("posts")
      .select("id, author_id, slug, title")
      .eq("id", data.postId)
      .maybeSingle();
    if (!post || post.author_id === context.userId) return { sent: 0, failed: 0 };
    const me = await actorName(context.supabase, context.userId);
    const { pushToUser } = await import("@/lib/push-broadcast.server");
    return pushToUser(post.author_id, {
      title: `${me.name} commented on “${post.title}”`,
      body: data.preview.replace(/\s+/g, " ").trim().slice(0, 140),
      url: `/post/${post.slug}`,
      tag: `comment-${post.id}`,
      icon: me.avatar,
    });
  });

/** Tell an author that someone replied to their post. */
export const notifyNoteReply = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ parentNoteId: z.string().uuid(), preview: z.string().max(300) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { data: note } = await context.supabase
      .from("notes")
      .select("id, author_id")
      .eq("id", data.parentNoteId)
      .maybeSingle();
    if (!note || note.author_id === context.userId) return { sent: 0, failed: 0 };
    const me = await actorName(context.supabase, context.userId);
    const { pushToUser } = await import("@/lib/push-broadcast.server");
    return pushToUser(note.author_id, {
      title: `${me.name} replied to your post`,
      body: data.preview.replace(/\s+/g, " ").trim().slice(0, 140),
      url: `/note/${note.id}`,
      tag: `reply-${note.id}`,
      icon: me.avatar,
    });
  });
