import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sendWebPush } from "./push.server";

type PublishedContent =
  | { kind: "note"; id: string; authorId: string; preview: string; url: string; image?: string }
  | { kind: "post"; id: string; authorId: string; preview: string; url: string; image?: string };

async function loadPublishedContent(
  kind: "note" | "post",
  id: string,
  authorId: string,
): Promise<PublishedContent | null> {
  if (kind === "note") {
    const { data, error } = await supabaseAdmin
      .from("notes")
      .select("id, author_id, body, image_urls, is_private, parent_id")
      .eq("id", id)
      .eq("author_id", authorId)
      .maybeSingle();
    if (error) throw error;
    if (!data || data.is_private || data.parent_id) return null;
    return {
      kind,
      id: data.id,
      authorId: data.author_id,
      preview: data.body,
      url: `/note/${data.id}`,
      image: data.image_urls?.[0] ?? undefined,
    };
  }

  const { data, error } = await supabaseAdmin
    .from("posts")
    .select("id, author_id, title, slug, cover_image_url, published, is_private")
    .eq("id", id)
    .eq("author_id", authorId)
    .maybeSingle();
  if (error) throw error;
  if (!data || !data.published || data.is_private) return null;
  return {
    kind,
    id: data.id,
    authorId: data.author_id,
    preview: data.title,
    url: `/post/${data.slug}`,
    image: data.cover_image_url ?? undefined,
  };
}

export async function broadcastPublishedContent(
  kind: "note" | "post",
  id: string,
  authorId: string,
): Promise<{ sent: number; failed: number }> {
  const content = await loadPublishedContent(kind, id, authorId);
  if (!content) return { sent: 0, failed: 0 };

  const [{ data: profile }, { data: subscriptions, error }] = await Promise.all([
    supabaseAdmin
      .from("profiles")
      .select("display_name, username, avatar_url")
      .eq("id", authorId)
      .maybeSingle(),
    supabaseAdmin
      .from("push_subscriptions")
      .select("endpoint, p256dh, auth")
      .neq("user_id", authorId),
  ]);
  if (error) throw error;

  const authorName = profile?.display_name ?? profile?.username ?? "Someone";
  const cleanPreview = content.preview.replace(/\s+/g, " ").trim();
  const message = {
    title: content.kind === "post" ? `New article from ${authorName}` : `New post from ${authorName}`,
    body: cleanPreview.length > 140 ? `${cleanPreview.slice(0, 137)}…` : cleanPreview,
    url: content.url,
    tag: `${content.kind}-${content.id}`,
    image: content.image,
    icon: profile?.avatar_url ?? undefined,
  };

  let sent = 0;
  let failed = 0;
  const expired: string[] = [];
  const targets = subscriptions ?? [];

  for (let offset = 0; offset < targets.length; offset += 50) {
    const batch = targets.slice(offset, offset + 50);
    const results = await Promise.all(batch.map((target) => sendWebPush(target, message)));
    results.forEach((result, index) => {
      if (result.ok) sent += 1;
      else failed += 1;
      if (result.expired) expired.push(batch[index].endpoint);
    });
  }

  if (expired.length > 0) {
    await supabaseAdmin.from("push_subscriptions").delete().in("endpoint", expired);
  }

  return { sent, failed };
}

/** Send a push notification to every device of a single user. */
export async function pushToUser(
  userId: string,
  message: { title: string; body?: string; url?: string; tag?: string; icon?: string },
): Promise<{ sent: number; failed: number }> {
  const { data: subscriptions } = await supabaseAdmin
    .from("push_subscriptions")
    .select("endpoint, p256dh, auth")
    .eq("user_id", userId);

  const targets = subscriptions ?? [];
  if (!targets.length) return { sent: 0, failed: 0 };

  let sent = 0;
  let failed = 0;
  const expired: string[] = [];
  const results = await Promise.all(targets.map((target) => sendWebPush(target, message)));
  results.forEach((result, index) => {
    if (result.ok) sent += 1;
    else failed += 1;
    if (result.expired) expired.push(targets[index].endpoint);
  });

  if (expired.length > 0) {
    await supabaseAdmin.from("push_subscriptions").delete().in("endpoint", expired);
  }
  return { sent, failed };
}
