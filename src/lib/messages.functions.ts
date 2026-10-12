import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export interface PublicJwk {
  kty: string;
  crv?: string;
  x?: string;
  y?: string;
  ext?: boolean;
  key_ops?: string[];
}

export interface DMPartner {
  id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  verified: boolean;
}

export interface DMConversation {
  partner: DMPartner;
  partner_public_key: PublicJwk | null;
  /** Legacy (server-encrypted) preview, or null for end-to-end encrypted threads. */
  last_message: string | null;
  last_ciphertext: string;
  last_iv: string;
  last_e2ee: boolean;
  last_at: string;
  unread: number;
}

export interface DMAttachment {
  path: string;
  iv: string;
  /** "<ciphertext>.<iv>" of the original file name — the server cannot read it. */
  name: string;
  kind: "image" | "video" | "audio" | "pdf" | "file";
  mime: string;
  size: number;
}

export interface DMMessage {
  id: string;
  sender_id: string;
  created_at: string;
  read_at: string | null;
  e2ee: boolean;
  ciphertext: string;
  iv: string;
  /** Only present for legacy server-encrypted messages. */
  body: string | null;
  /** True when the sender deleted this message for everyone. */
  deleted: boolean;
  attachment: DMAttachment | null;
}

const ATTACHMENT_COLUMNS =
  "attachment_path, attachment_iv, attachment_name, attachment_kind, attachment_mime, attachment_size";

type AttachmentRow = {
  attachment_path: string | null;
  attachment_iv: string | null;
  attachment_name: string | null;
  attachment_kind: string | null;
  attachment_mime: string | null;
  attachment_size: number | null;
};

function toAttachment(row: AttachmentRow): DMAttachment | null {
  if (!row.attachment_path || !row.attachment_iv) return null;
  return {
    path: row.attachment_path,
    iv: row.attachment_iv,
    name: row.attachment_name ?? "",
    kind: (row.attachment_kind ?? "file") as DMAttachment["kind"],
    mime: row.attachment_mime ?? "application/octet-stream",
    size: row.attachment_size ?? 0,
  };
}

const PROFILE_COLUMNS = "id, username, display_name, avatar_url, verified";

/** Publishes this device's public key so others can encrypt messages to me. */
export const publishDmPublicKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { publicKey: PublicJwk }) => {
    if (!data?.publicKey || typeof data.publicKey !== "object")
      throw new Error("A public key is required.");
    return { publicKey: data.publicKey };
  })
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { error } = await supabase.from("dm_public_keys").upsert(
      {
        user_id: userId,
        public_key: data.publicKey as never,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
    if (error) throw new Error(error.message);
    return { ok: true };
  });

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
      .select(
        "id, sender_id, recipient_id, ciphertext, iv, e2ee, read_at, created_at, deleted_for, deleted_at",
      )
      .or(`sender_id.eq.${userId},recipient_id.eq.${userId}`)
      .order("created_at", { ascending: false })
      .limit(500);

    const rows = (data ?? []).filter((r) => !((r.deleted_for ?? []) as string[]).includes(userId));
    const byPartner = new Map<string, { last: (typeof rows)[number]; unread: number }>();
    for (const row of rows) {
      const partnerId = row.sender_id === userId ? row.recipient_id : row.sender_id;
      const entry = byPartner.get(partnerId) ?? { last: row, unread: 0 };
      if (row.recipient_id === userId && !row.read_at) entry.unread += 1;
      byPartner.set(partnerId, entry);
    }
    if (!byPartner.size) return [];

    const partnerIds = Array.from(byPartner.keys());
    const [{ data: profiles }, { data: keys }] = await Promise.all([
      supabase.from("profiles").select(PROFILE_COLUMNS).in("id", partnerIds),
      supabase.from("dm_public_keys").select("user_id, public_key").in("user_id", partnerIds),
    ]);
    const profileMap = new Map((profiles ?? []).map((p) => [p.id, p as DMPartner]));
    const keyMap = new Map(
      (keys ?? []).map((k) => [k.user_id, k.public_key as unknown as PublicJwk]),
    );

    const conversations = await Promise.all(
      Array.from(byPartner.entries()).map(async ([partnerId, entry]) => ({
        partner:
          profileMap.get(partnerId) ??
          ({
            id: partnerId,
            username: null,
            display_name: null,
            avatar_url: null,
            verified: false,
          } as DMPartner),
        partner_public_key: keyMap.get(partnerId) ?? null,
        last_message: entry.last.deleted_at
          ? "This message was deleted"
          : entry.last.e2ee
            ? null
            : await openMessage(entry.last.ciphertext, entry.last.iv),
        last_ciphertext: entry.last.deleted_at ? "" : entry.last.ciphertext,
        last_iv: entry.last.deleted_at ? "" : entry.last.iv,
        last_e2ee: entry.last.deleted_at ? false : entry.last.e2ee,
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
    if (!partner)
      return {
        partner: null,
        canMessage: false,
        partnerPublicKey: null as PublicJwk | null,
        messages: [] as DMMessage[],
      };

    const [{ data: mutual }, { data: keyRow }] = await Promise.all([
      supabase.rpc("is_mutual_follow", { user_a: userId, user_b: partner.id }),
      supabase.from("dm_public_keys").select("public_key").eq("user_id", partner.id).maybeSingle(),
    ]);

    const { data: allRows } = await supabase
      .from("direct_messages")
      .select(
        `id, sender_id, recipient_id, ciphertext, iv, e2ee, read_at, created_at, deleted_for, deleted_at, ${ATTACHMENT_COLUMNS}`,
      )
      .or(
        `and(sender_id.eq.${userId},recipient_id.eq.${partner.id}),and(sender_id.eq.${partner.id},recipient_id.eq.${userId})`,
      )
      .order("created_at", { ascending: true })
      .limit(300);

    // Hide rows the current user deleted just for themselves.
    const rows = (allRows ?? []).filter(
      (r) => !((r.deleted_for ?? []) as string[]).includes(userId),
    );

    const messages: DMMessage[] = await Promise.all(
      rows.map(async (row) => ({
        id: row.id,
        sender_id: row.sender_id,
        created_at: row.created_at,
        read_at: row.read_at,
        e2ee: row.e2ee,
        ciphertext: row.deleted_at ? "" : row.ciphertext,
        iv: row.deleted_at ? "" : row.iv,
        body: row.deleted_at || row.e2ee ? null : await openMessage(row.ciphertext, row.iv),
        deleted: Boolean(row.deleted_at),
        attachment: row.deleted_at ? null : toAttachment(row),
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

    return {
      partner: partner as DMPartner,
      canMessage: mutual === true,
      partnerPublicKey: (keyRow?.public_key ?? null) as unknown as PublicJwk | null,
      messages,
    };
  });

const ATTACHMENT_BUCKET = "dm-attachments";
const MAX_ATTACHMENT_BYTES = 50 * 1024 * 1024;

/**
 * Hands the sender a short-lived signed upload URL for an encrypted attachment.
 * The bytes are encrypted in the browser before upload, so the file is opaque
 * to the server and to storage.
 */
export const createDmUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { recipientId: string; size: number }) => {
    if (!data?.recipientId) throw new Error("Recipient is required.");
    if (!Number.isFinite(data.size) || data.size <= 0) throw new Error("File is empty.");
    if (data.size > MAX_ATTACHMENT_BYTES) throw new Error("File is too large (max 50 MB).");
    return { recipientId: data.recipientId, size: data.size };
  })
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: mutual } = await supabase.rpc("is_mutual_follow", {
      user_a: userId,
      user_b: data.recipientId,
    });
    if (mutual !== true) throw new Error("You can only message people who follow you back.");

    return { ok: true as const };
  });

/** Returns a short-lived signed URL for downloading an encrypted attachment. */
export const getDmAttachmentUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { messageId: string }) => {
    if (!data?.messageId) throw new Error("Message is required.");
    return { messageId: data.messageId };
  })
  .handler(async ({ data, context }): Promise<{ url: string }> => {
    const { supabase, userId } = context;
    const { data: row } = await supabase
      .from("direct_messages")
      .select("id, sender_id, recipient_id, deleted_at, deleted_for, attachment_path")
      .eq("id", data.messageId)
      .maybeSingle();
    if (!row?.attachment_path || row.deleted_at) throw new Error("Attachment not found.");
    if (row.sender_id !== userId && row.recipient_id !== userId) throw new Error("Not allowed.");
    if (((row.deleted_for ?? []) as string[]).includes(userId))
      throw new Error("Attachment not found.");

    if (row.attachment_path.startsWith("drive:")) {
      const mediaId = row.attachment_path.slice("drive:".length);
      const expiresAt = Math.floor(Date.now() / 1000) + 300;
      const { signMediaToken } = await import("@/lib/media-crypto.server");
      const token = await signMediaToken(mediaId, expiresAt);
      return { url: `/api/public/media/${mediaId}?e=${expiresAt}&t=${token}` };
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: signed, error } = await supabaseAdmin.storage
      .from(ATTACHMENT_BUCKET)
      .createSignedUrl(row.attachment_path, 300);
    if (error || !signed) throw new Error(error?.message ?? "Could not open the attachment.");
    return { url: signed.signedUrl };
  });

/**
 * Stores an already end-to-end encrypted message. The server only ever sees
 * ciphertext — it cannot read the conversation.
 */
export const sendDirectMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (data: {
      recipientId: string;
      ciphertext: string;
      iv: string;
      attachment?: DMAttachment | null;
    }) => {
      if (!data?.recipientId) throw new Error("Recipient is required.");
      if (!data?.ciphertext || !data?.iv) throw new Error("Message could not be encrypted.");
      if (data.ciphertext.length > 12000)
        throw new Error("Message is too long (max 4000 characters).");
      const a = data.attachment ?? null;
      if (a && (!a.path || !a.iv)) throw new Error("Attachment could not be encrypted.");
      return {
        recipientId: data.recipientId,
        ciphertext: data.ciphertext,
        iv: data.iv,
        attachment: a,
      };
    },
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: mutual } = await supabase.rpc("is_mutual_follow", {
      user_a: userId,
      user_b: data.recipientId,
    });
    if (mutual !== true) throw new Error("You can only message people who follow you back.");

    const a = data.attachment;
    const { error } = await supabase.from("direct_messages").insert({
      sender_id: userId,
      recipient_id: data.recipientId,
      ciphertext: data.ciphertext,
      iv: data.iv,
      e2ee: true,
      attachment_path: a?.path ?? null,
      attachment_iv: a?.iv ?? null,
      attachment_name: a?.name ?? null,
      attachment_kind: a?.kind ?? null,
      attachment_mime: a?.mime ?? null,
      attachment_size: a?.size ?? null,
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
      await pushToUser(data.recipientId, {
        title: `New message from ${name}`,
        // End-to-end encrypted: the server cannot read the message body.
        body: "Open Pixelabs to read this encrypted message.",
        url: sender?.username ? `/messages/${sender.username}` : "/messages",
        tag: `dm-${userId}`,
        icon: sender?.avatar_url ?? undefined,
      });
    } catch {
      // notification failures must never block message delivery
    }

    return { ok: true };
  });

/**
 * Deletes a direct message.
 * - `scope: "me"` hides it only for the signed-in user.
 * - `scope: "everyone"` (sender only) replaces it with a "deleted" tombstone for both sides.
 */
export const deleteDirectMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { messageId: string; scope: "me" | "everyone" }) => {
    if (!data?.messageId) throw new Error("Message is required.");
    if (data.scope !== "me" && data.scope !== "everyone") throw new Error("Invalid delete option.");
    return { messageId: data.messageId, scope: data.scope };
  })
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: row } = await supabase
      .from("direct_messages")
      .select("id, sender_id, recipient_id, deleted_for, attachment_path")
      .eq("id", data.messageId)
      .maybeSingle();
    if (!row) throw new Error("Message not found.");
    if (row.sender_id !== userId && row.recipient_id !== userId) throw new Error("Not allowed.");

    if (data.scope === "everyone") {
      if (row.sender_id !== userId) throw new Error("Only the sender can delete for everyone.");
      const { error } = await supabase
        .from("direct_messages")
        .update({
          deleted_at: new Date().toISOString(),
          ciphertext: "",
          iv: "",
          attachment_path: null,
          attachment_iv: null,
          attachment_name: null,
          attachment_kind: null,
          attachment_mime: null,
          attachment_size: null,
        })
        .eq("id", row.id);
      if (error) throw new Error(error.message);
      if (row.attachment_path) {
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          if (row.attachment_path.startsWith("drive:")) {
            const mediaId = row.attachment_path.slice("drive:".length);
            const { data: file } = await supabaseAdmin
              .from("drive_files")
              .select("drive_file_id")
              .eq("id", mediaId)
              .maybeSingle();
            if (file?.drive_file_id) {
              const { driveDelete } = await import("@/lib/drive.server");
              await driveDelete(file.drive_file_id);
            }
            await supabaseAdmin.from("drive_files").delete().eq("id", mediaId);
          } else {
            await supabaseAdmin.storage.from(ATTACHMENT_BUCKET).remove([row.attachment_path]);
          }
        } catch {
          // storage cleanup failures must not block the delete
        }
      }
      return { ok: true };
    }

    const current = ((row.deleted_for ?? []) as string[]).filter(Boolean);
    if (!current.includes(userId)) current.push(userId);
    const { error } = await supabase
      .from("direct_messages")
      .update({ deleted_for: current })
      .eq("id", row.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
