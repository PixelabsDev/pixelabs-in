import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export interface DMPartner {
  id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  verified: boolean;
}

export interface DMConversation {
  partner: DMPartner;
  last_message: string;
  last_at: string;
  unread: number;
}

export interface DMMessage {
  id: string;
  sender_id: string;
  body: string;
  created_at: string;
  read_at: string | null;
}

const PROFILE_COLUMNS = "id, username, display_name, avatar_url, verified";

/** People the signed-in user can message: mutual follows only. */
export const listMessageablePeople = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<DMPartner[]> => {
    const { supabase, userId } = context;
    const [following, followers] = await Promise.all([
      supabase.from("follows").select("following_id").eq("follower_id", userId),
      supabase.from("follows").select("follower_id").eq("following_id", userId),
    ]);
    const followingIds = new Set((following.data ?? []).map((r) => r.following_id));
    const mutual = (followers.data ?? [])
      .map((r) => r.follower_id)
      .filter((id) => followingIds.has(id));
    if (!mutual.length) return [];
    const { data } = await supabase.from("profiles").select(PROFILE_COLUMNS).in("id", mutual);
    return (data ?? []) as DMPartner[];
  });

export const listConversations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<DMConversation[]> => {
    const { supabase, userId } = context;
    const { openMessage } = await import("@/lib/dm-crypto.server");

    const { data } = await supabase
      .from("direct_messages")
      .select("id, sender_id, recipient_id, ciphertext, iv, read_at, created_at")
      .or(`sender_id.eq.${userId},recipient_id.eq.${userId}`)
      .order("created_at", { ascending: false })
      .limit(500);

    const rows = data ?? [];
    const byPartner = new Map<string, { last: (typeof rows)[number]; unread: number }>();
    for (const row of rows) {
      const partnerId = row.sender_id === userId ? row.recipient_id : row.sender_id;
      const entry = byPartner.get(partnerId) ?? { last: row, unread: 0 };
      if (row.recipient_id === userId && !row.read_at) entry.unread += 1;
      byPartner.set(partnerId, entry);
    }
    if (!byPartner.size) return [];

    const { data: profiles } = await supabase
      .from("profiles")
      .select(PROFILE_COLUMNS)
      .in("id", Array.from(byPartner.keys()));
    const profileMap = new Map((profiles ?? []).map((p) => [p.id, p as DMPartner]));

    const conversations = await Promise.all(
      Array.from(byPartner.entries()).map(async ([partnerId, entry]) => ({
        partner:
          profileMap.get(partnerId) ??
          ({ id: partnerId, username: null, display_name: null, avatar_url: null, verified: false } as DMPartner),
        last_message: await openMessage(entry.last.ciphertext, entry.last.iv),
        last_at: entry.last.created_at,
        unread: entry.unread,
      })),
    );
    return conversations.sort((a, b) => (a.last_at < b.last_at ? 1 : -1));
  });

export const getConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { username: string }) => {
    if (!data?.username) throw new Error("Username is required.");
    return { username: data.username };
  })
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { openMessage } = await import("@/lib/dm-crypto.server");

    const { data: partner } = await supabase
      .from("profiles")
      .select(PROFILE_COLUMNS)
      .eq("username", data.username)
      .maybeSingle();
    if (!partner) return { partner: null, canMessage: false, messages: [] as DMMessage[] };

    const { data: mutual } = await supabase.rpc("is_mutual_follow", {
      _a: userId,
      _b: partner.id,
    });

    const { data: rows } = await supabase
      .from("direct_messages")
      .select("id, sender_id, recipient_id, ciphertext, iv, read_at, created_at")
      .or(
        `and(sender_id.eq.${userId},recipient_id.eq.${partner.id}),and(sender_id.eq.${partner.id},recipient_id.eq.${userId})`,
      )
      .order("created_at", { ascending: true })
      .limit(300);

    const messages: DMMessage[] = await Promise.all(
      (rows ?? []).map(async (row) => ({
        id: row.id,
        sender_id: row.sender_id,
        created_at: row.created_at,
        read_at: row.read_at,
        body: await openMessage(row.ciphertext, row.iv),
      })),
    );

    const unreadIds = (rows ?? [])
      .filter((r) => r.recipient_id === userId && !r.read_at)
      .map((r) => r.id);
    if (unreadIds.length) {
      await supabase
        .from("direct_messages")
        .update({ read_at: new Date().toISOString() })
        .in("id", unreadIds);
    }

    return { partner: partner as DMPartner, canMessage: mutual === true, messages };
  });

export const sendDirectMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { recipientId: string; body: string }) => {
    const body = (data?.body ?? "").trim();
    if (!data?.recipientId) throw new Error("Recipient is required.");
    if (!body) throw new Error("Message cannot be empty.");
    if (body.length > 4000) throw new Error("Message is too long (max 4000 characters).");
    return { recipientId: data.recipientId, body };
  })
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { sealMessage } = await import("@/lib/dm-crypto.server");

    const { data: mutual } = await supabase.rpc("is_mutual_follow", {
      _a: userId,
      _b: data.recipientId,
    });
    if (mutual !== true) throw new Error("You can only message people who follow you back.");

    const { ciphertext, iv } = await sealMessage(data.body);
    const { error } = await supabase.from("direct_messages").insert({
      sender_id: userId,
      recipient_id: data.recipientId,
      ciphertext,
      iv,
    });
    if (error) throw new Error(error.message);

    try {
      const { data: sender } = await supabase
        .from("profiles")
        .select("username, display_name, avatar_url")
        .eq("id", userId)
        .maybeSingle();
      const { pushToUser } = await import("@/lib/push-broadcast.server");
      const name = sender?.display_name ?? sender?.username ?? "Someone";
      const preview = data.body.replace(/\s+/g, " ").trim();
      await pushToUser(data.recipientId, {
        title: `New message from ${name}`,
        body: preview.length > 120 ? `${preview.slice(0, 117)}…` : preview,
        url: sender?.username ? `/messages/${sender.username}` : "/messages",
        tag: `dm-${userId}`,
        icon: sender?.avatar_url ?? undefined,
      });
    } catch {
      // notification failures must never block message delivery
    }

    return { ok: true };
  });
