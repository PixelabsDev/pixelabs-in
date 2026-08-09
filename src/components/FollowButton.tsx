import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { UserPlus, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { notifyFollow } from "@/lib/notify.functions";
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
        void notifyFollow({ data: { targetUserId: userId } }).catch(() => undefined);
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["follow", me, userId] });
      await queryClient.invalidateQueries({ queryKey: ["feed"] });
      await queryClient.invalidateQueries({ queryKey: ["follow-counts"] });
    },
    onError: (err: unknown) => {
      const raw =
        err instanceof Error
          ? err.message
          : typeof err === "object" && err && "message" in err
            ? String((err as { message: unknown }).message)
            : "";
      const restricted = /row-level security|violates|policy/i.test(raw);
      toast.error(
        restricted
          ? "Your account is restricted right now, so you can't follow people."
          : raw || "Couldn't update follow",
      );
    },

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
