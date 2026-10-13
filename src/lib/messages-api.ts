/**
 * Client-side messaging — bypasses Azure SWA server functions entirely.
 * Uses the browser Supabase client with RLS for all operations.
 * Security is enforced by Postgres RLS policies on direct_messages and dm_public_keys.
 *
 * NOTE: This file is named messages-api.ts (not messages.client.ts) because
 * TanStack Start's import-protection plugin blocks files with a .client suffix
 * from being imported in server-rendered route files.
 */
import { supabase } from "@/integrations/supabase/client";
import { deleteAttachmentStorage } from "@/lib/media-upload";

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
  name: string;
  kind: "image" | "video" | "audio" | "pdf" | "file";
  mime: string;
  size: number;
}

export interface DMMessage {
  id: string;
  sender_id: string;
  recipient_id: string;
  created_at: string;
  read_at: string | null;
  e2ee: boolean;
  ciphertext: string;
  iv: string;
  body: string | null;
  deleted: boolean;
  attachment: DMAttachment | null;
}

const PROFILE_COLUMNS = "id, username, display_name, avatar_url, verified";

/* eslint-disable @typescript-eslint/no-explicit-any */

async function getCurrentUserId(): Promise<string> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");
  return user.id;
}

export async function publishDmPublicKey(
  publicKey: PublicJwk,
  expectedUserId?: string,
): Promise<{ ok: boolean }> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");
  if (expectedUserId && user.id !== expectedUserId)
    throw new Error("The signed-in account changed while setting up encrypted messaging.");
  const { error } = await supabase.from("dm_public_keys").upsert(
    {
      user_id: user.id,
      public_key: JSON.parse(JSON.stringify(publicKey)),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" },
  );
  if (error) throw new Error(error.message);
  return { ok: true };
}

export async function listMessageablePeople(): Promise<DMPartner[]> {
  const userId = await getCurrentUserId();
  const [following, followers] = await Promise.all([
    supabase.from("follows").select("following_id").eq("follower_id", userId),
    supabase.from("follows").select("follower_id").eq("following_id", userId),
  ]);
  const followingIds = new Set((following.data ?? []).map((r: any) => r.following_id));
  const mutual = (followers.data ?? [])
    .map((r: any) => r.follower_id)
    .filter((id: string) => followingIds.has(id));
  if (!mutual.length) return [];
  const { data } = await supabase.from("profiles").select(PROFILE_COLUMNS).in("id", mutual);
  return (data ?? []) as unknown as DMPartner[];
}

export async function listConversations(): Promise<DMConversation[]> {
  // M11: the conversation list used to scan the last 500 DM rows on every
  // render and group them in JS. A security_invoker RPC now returns one row
  // per partner (last message + unread count), so the work happens in the
  // database under the same RLS rules.
  const { data: rpcRows, error: rpcError } = await supabase.rpc("get_dm_conversations");
  if (rpcError) throw new Error(rpcError.message);
  const rows = (rpcRows ?? []) as Array<{
    partner_id: string;
    last_ciphertext: string | null;
    last_iv: string | null;
    last_e2ee: boolean | null;
    last_deleted_at: string | null;
    last_at: string;
    unread: number;
  }>;
  if (!rows.length) return [];

  const partnerIds = rows.map((r) => r.partner_id);
  const [{ data: profiles }, { data: keys }] = await Promise.all([
    supabase.from("profiles").select(PROFILE_COLUMNS).in("id", partnerIds),
    supabase.from("dm_public_keys").select("user_id, public_key").in("user_id", partnerIds),
  ]);
  const profileMap = new Map((profiles ?? []).map((p: any) => [p.id, p as DMPartner]));
  const keyMap = new Map(
    (keys ?? []).map((k: any) => [k.user_id, k.public_key as unknown as PublicJwk]),
  );

  const conversations: DMConversation[] = rows.map((row) => ({
    partner:
      profileMap.get(row.partner_id) ??
      ({
        id: row.partner_id,
        username: null,
        display_name: null,
        avatar_url: null,
        verified: false,
      } as DMPartner),
    partner_public_key: keyMap.get(row.partner_id) ?? null,
    last_message: row.last_deleted_at ? "This message was deleted" : null,
    last_ciphertext: row.last_deleted_at ? "" : (row.last_ciphertext ?? ""),
    last_iv: row.last_deleted_at ? "" : (row.last_iv ?? ""),
    last_e2ee: row.last_deleted_at ? false : !!row.last_e2ee,
    last_at: row.last_at,
    unread: Number(row.unread ?? 0),
  }));
  return conversations.sort((a, b) => (a.last_at < b.last_at ? 1 : -1));
}

export async function getConversation(username: string): Promise<{
  partner: DMPartner | null;
  canMessage: boolean;
  partnerPublicKey: PublicJwk | null;
  messages: DMMessage[];
}> {
  const userId = await getCurrentUserId();

  const { data: partner } = await supabase
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("username", username)
    .maybeSingle();

  if (!partner) return { partner: null, canMessage: false, partnerPublicKey: null, messages: [] };

  const partnerId = partner.id;

  const [{ data: mutual }, { data: keyRow }] = await Promise.all([
    supabase.rpc("is_mutual_follow", { user_a: userId, user_b: partnerId }),
    supabase.from("dm_public_keys").select("public_key").eq("user_id", partnerId).maybeSingle(),
  ]);

  const { data: allRows } = await supabase
    .from("direct_messages")
    .select(
      `id, sender_id, recipient_id, ciphertext, iv, e2ee, read_at, created_at, deleted_for, deleted_at, attachment_path, attachment_iv, attachment_name, attachment_kind, attachment_mime, attachment_size`,
    )
    .or(
      `and(sender_id.eq.${userId},recipient_id.eq.${partnerId}),and(sender_id.eq.${partnerId},recipient_id.eq.${userId})`,
    )
    .order("created_at", { ascending: true })
    .limit(500);

  const messages: DMMessage[] = (allRows ?? [])
    .filter((r: any) => !((r.deleted_for ?? []) as string[]).includes(userId))
    .map((r: any) => {
      const deleted = r.deleted_at !== null;
      let attachment: DMAttachment | null = null;
      if (r.attachment_path && r.attachment_iv) {
        attachment = {
          path: r.attachment_path,
          iv: r.attachment_iv,
          name: r.attachment_name ?? "",
          kind: (r.attachment_kind ?? "file") as DMAttachment["kind"],
          mime: r.attachment_mime ?? "application/octet-stream",
          size: r.attachment_size ?? 0,
        };
      }
      return {
        id: r.id as string,
        sender_id: r.sender_id as string,
        recipient_id: r.recipient_id as string,
        created_at: r.created_at as string,
        read_at: (r.read_at as string | null) ?? null,
        e2ee: r.e2ee as boolean,
        ciphertext: r.ciphertext as string,
        iv: r.iv as string,
        body: null,
        deleted,
        attachment,
      };
    });

  // Mark received messages as read
  const unreadIds = messages
    .filter((m) => m.recipient_id === userId && !m.read_at && !m.deleted)
    .map((m) => m.id);
  if (unreadIds.length) {
    await supabase
      .from("direct_messages")
      .update({ read_at: new Date().toISOString() })
      .in("id", unreadIds);
  }

  return {
    partner: partner as unknown as DMPartner,
    canMessage: mutual === true,
    partnerPublicKey: (keyRow?.public_key ?? null) as unknown as PublicJwk | null,
    messages,
  };
}

export async function sendDirectMessage(data: {
  recipientId: string;
  ciphertext: string;
  iv: string;
  attachment?: DMAttachment | null;
}): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");

  const insertData: any = {
    sender_id: user.id,
    recipient_id: data.recipientId,
    ciphertext: data.ciphertext,
    iv: data.iv,
    e2ee: true,
  };
  if (data.attachment) {
    insertData.attachment_path = data.attachment.path;
    insertData.attachment_iv = data.attachment.iv;
    insertData.attachment_name = data.attachment.name;
    insertData.attachment_kind = data.attachment.kind;
    insertData.attachment_mime = data.attachment.mime;
    insertData.attachment_size = data.attachment.size;
  }

  const { error } = await supabase.from("direct_messages").insert(insertData);
  if (error) throw new Error(error.message);
}

export async function deleteDirectMessage(data: {
  messageId: string;
  scope: "me" | "everyone";
}): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");

  if (data.scope === "everyone") {
    const { error } = await supabase
      .from("direct_messages")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", data.messageId)
      .eq("sender_id", user.id);
    if (error) throw new Error(error.message);
  } else {
    const { data: msg } = await supabase
      .from("direct_messages")
      .select("deleted_for")
      .eq("id", data.messageId)
      .maybeSingle();
    const existing = Array.isArray(msg?.deleted_for)
      ? msg.deleted_for.filter((id): id is string => typeof id === "string")
      : [];
    if (!existing.includes(user.id)) {
      const { error } = await supabase
        .from("direct_messages")
        .update({ deleted_for: [...existing, user.id] })
        .eq("id", data.messageId);
      if (error) throw new Error(error.message);
    }
  }
}

export async function deleteMessageAttachment(
  messageId: string,
  attachmentPath: string,
): Promise<void> {
  // Delete file from storage (R2 + legacy Supabase Storage)
  await deleteAttachmentStorage(attachmentPath);

  // Clear attachment fields from the message row
  const { error } = await supabase
    .from("direct_messages")
    .update({
      attachment_path: null,
      attachment_iv: null,
      attachment_name: null,
      attachment_kind: null,
      attachment_mime: null,
      attachment_size: null,
    })
    .eq("id", messageId);

  if (error) {
    // If RLS blocks update (e.g. receiver can't modify sender's message),
    // fall back to hiding the message for this user only.
    await deleteDirectMessage({ messageId, scope: "me" });
  }
}
