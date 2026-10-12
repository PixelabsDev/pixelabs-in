import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

/** Shared helpers for notification server functions. */
export async function actorName(
  supabase: SupabaseClient<Database>,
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
