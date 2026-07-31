import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { UserPlus, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/useAuth";
import { Button } from "@/components/ui/button";

export function FollowButton({
  userId,
  size = "sm",
  className,
}: {
  userId: string;
  size?: "sm" | "default";
  className?: string;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const me = user?.id ?? null;

  const { data: following } = useQuery({
    queryKey: ["follow", me, userId],
    enabled: Boolean(me) && me !== userId,
    queryFn: async () => {
      const { data } = await supabase
        .from("follows")
        .select("follower_id")
        .eq("follower_id", me!)
        .eq("following_id", userId)
        .maybeSingle();
      return Boolean(data);
    },
  });

  const toggle = useMutation({
    mutationFn: async () => {
      if (!me) throw new Error("Sign in to follow people.");
      if (following) {
        const { error } = await supabase
          .from("follows")
          .delete()
          .eq("follower_id", me)
          .eq("following_id", userId);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("follows")
          .insert({ follower_id: me, following_id: userId });
        if (error) throw error;
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["follow", me, userId] });
      await queryClient.invalidateQueries({ queryKey: ["feed"] });
      await queryClient.invalidateQueries({ queryKey: ["follow-counts"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Couldn't update follow"),
  });

  if (!me || me === userId) return null;

  return (
    <Button
      type="button"
      size={size}
      variant={following ? "secondary" : "default"}
      className={className ?? "gap-1.5 rounded-full"}
      disabled={toggle.isPending}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle.mutate();
      }}
    >
      {following ? <UserCheck className="h-3.5 w-3.5" /> : <UserPlus className="h-3.5 w-3.5" />}
      {following ? "Following" : "Follow"}
    </Button>
  );
}
