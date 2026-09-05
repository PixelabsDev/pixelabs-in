import { supabase } from "@/integrations/supabase/client";

export type ConversationWithDetails = {
  id: string;
  created_at: string;
  last_message_at: string;
  partner: {
    id: string;
    username: string | null;
    display_name: string | null;
    avatar_url: string | null;
    verified: boolean;
  };
  last_message: string | null;
  last_message_at: string | null;
  unread: number;
};

export type ChatMessage = {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string;
  created_at: string;
  read_at: string | null;
};

/** List all conversations for the current user with the other participant and last message. */
export async function listConversations(): Promise<ConversationWithDetails[]> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  // Get all conversation_ids the user participates in
  const { data: participations, error: pErr } = await supabase
    .from("conversation_participants")
    .select("conversation_id")
    .eq("user_id", user.id);

  if (pErr || !participations?.length) return [];
  const convIds = participations.map((p) => p.conversation_id);

  // Fetch conversations
  const { data: convs, error: cErr } = await supabase
    .from("conversations")
    .select("id, created_at, last_message_at")
    .in("id", convIds)
    .order("last_message_at", { ascending: false });

  if (cErr || !convs?.length) return [];

  // For each conversation, find the OTHER participant
  const result: ConversationWithDetails[] = [];
  for (const conv of convs) {
    const { data: participants } = await supabase
      .from("conversation_participants")
      .select("user_id")
      .eq("conversation_id", conv.id)
      .neq("user_id", user.id);

    const partnerId = participants?.[0]?.user_id;
    if (!partnerId) continue;

    const { data: partnerProfile } = await supabase
      .from("profiles")
      .select("id, username, display_name, avatar_url, verified")
      .eq("id", partnerId)
      .maybeSingle();

    if (!partnerProfile) continue;

    // Get last message
    const { data: lastMsg } = await supabase
      .from("messages")
      .select("content, created_at, sender_id")
      .eq("conversation_id", conv.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    // Count unread
    const { count: unread } = await supabase
      .from("messages")
      .select("id", { count: "exact", head: true })
      .eq("conversation_id", conv.id)
      .neq("sender_id", user.id)
      .is("read_at", null);

    result.push({
      ...conv,
      partner: partnerProfile as ConversationWithDetails["partner"],
      last_message: lastMsg?.content ?? null,
      last_message_at: lastMsg?.created_at ?? conv.last_message_at,
      unread: unread ?? 0,
    });
  }

  return result;
}

/** Get all messages in a conversation, ordered oldest first. */
export async function getMessages(conversationId: string): Promise<ChatMessage[]> {
  const { data, error } = await supabase
    .from("messages")
    .select("id, conversation_id, sender_id, content, created_at, read_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });

  if (error) return [];
  return (data ?? []) as ChatMessage[];
}

/** Mark messages from the other user as read. */
export async function markAsRead(conversationId: string): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  await supabase
    .from("messages")
    .update({ read_at: new Date().toISOString() })
    .eq("conversation_id", conversationId)
    .neq("sender_id", user.id)
    .is("read_at", null);
}

/** Send a message in a conversation. */
export async function sendMessage(
  conversationId: string,
  content: string,
): Promise<ChatMessage | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data, error } = await supabase
    .from("messages")
    .insert({
      conversation_id: conversationId,
      sender_id: user.id,
      content: content.trim(),
    })
    .select("id, conversation_id, sender_id, content, created_at, read_at")
    .single();

  if (error) return null;

  // Update last_message_at on the conversation
  await supabase
    .from("conversations")
    .update({ last_message_at: new Date().toISOString() })
    .eq("id", conversationId);

  return data as ChatMessage;
}

/** Find or create a conversation between the current user and a target username. */
export async function findOrCreateConversation(
  targetUsername: string,
): Promise<string | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  // Look up the target user's profile by username
  const { data: targetProfile } = await supabase
    .from("profiles")
    .select("id")
    .eq("username", targetUsername)
    .maybeSingle();

  if (!targetProfile) return null;
  const targetId = targetProfile.id;

  // Check if a conversation already exists between these two users
  // We do this by finding conversation_ids where BOTH users are participants
  const { data: myParticipations } = await supabase
    .from("conversation_participants")
    .select("conversation_id")
    .eq("user_id", user.id);

  if (myParticipations?.length) {
    const myConvIds = myParticipations.map((p) => p.conversation_id);

    const { data: theirParticipations } = await supabase
      .from("conversation_participants")
      .select("conversation_id")
      .eq("user_id", targetId)
      .in("conversation_id", myConvIds);

    if (theirParticipations?.length) {
      return theirParticipations[0].conversation_id;
    }
  }

  // Create a new conversation
  const { data: newConv, error: convErr } = await supabase
    .from("conversations")
    .insert({})
    .select("id")
    .single();

  if (convErr || !newConv) return null;

  const convId = newConv.id;

  // Insert both participants
  await supabase.from("conversation_participants").insert([
    { conversation_id: convId, user_id: user.id },
    { conversation_id: convId, user_id: targetId },
  ]);

  return convId;
}

/** Get the conversation partner's profile by conversation id. */
export async function getConversationPartner(
  conversationId: string,
): Promise<{ id: string; username: string | null; display_name: string | null; avatar_url: string | null; verified: boolean } | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: participants } = await supabase
    .from("conversation_participants")
    .select("user_id")
    .eq("conversation_id", conversationId)
    .neq("user_id", user.id);

  const partnerId = participants?.[0]?.user_id;
  if (!partnerId) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, username, display_name, avatar_url, verified")
    .eq("id", partnerId)
    .maybeSingle();

  return profile as any;
}
