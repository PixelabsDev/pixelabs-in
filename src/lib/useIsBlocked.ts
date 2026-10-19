import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/useAuth";

export function useIsBlocked(userId: string | null | undefined) {
  const { user } = useAuth();
  const me = user?.id ?? null;
  return useQuery({
    queryKey: ["block", me, userId],
    enabled: Boolean(me && userId) && me !== userId,
    queryFn: async () => {
      const { data } = await supabase
        .from("user_blocks")
        .select("id")
        .eq("blocker_id", me!)
        .eq("blocked_id", userId!)
        .maybeSingle();
      return Boolean(data);
    },
  });
}
