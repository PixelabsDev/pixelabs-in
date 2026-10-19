import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Ban, ShieldOff } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/useAuth";
import { useIsBlocked } from "@/lib/useIsBlocked";
import { Button } from "@/components/ui/button";

export function BlockButton({
  userId,
  size = "sm",
  className,
}: {
  userId: string;
  size?: "sm" | "default" | "icon";
  className?: string;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const me = user?.id ?? null;
  const { data: blocked } = useIsBlocked(userId);

  const toggle = useMutation({
    mutationFn: async () => {
      if (!me) throw new Error("Sign in to block people.");
      if (blocked) {
        const { error } = await supabase
          .from("user_blocks")
          .delete()
          .eq("blocker_id", me)
          .eq("blocked_id", userId);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("user_blocks")
          .insert({ blocker_id: me, blocked_id: userId });
        if (error) throw error;
      }
    },
    onSuccess: async () => {
      toast.success(blocked ? "User unblocked" : "User blocked");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["block", me, userId] }),
        queryClient.invalidateQueries({ queryKey: ["follow", me, userId] }),
        queryClient.invalidateQueries({ queryKey: ["follow-counts"] }),
        queryClient.invalidateQueries({ queryKey: ["feed"] }),
      ]);
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Couldn't update block");
    },
  });

  if (!me || me === userId) return null;

  return (
    <Button
      type="button"
      size={size}
      variant={blocked ? "destructive" : "outline"}
      className={className ?? "gap-1.5 rounded-full"}
      disabled={toggle.isPending}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle.mutate();
      }}
    >
      {blocked ? <ShieldOff className="h-3.5 w-3.5" /> : <Ban className="h-3.5 w-3.5" />}
      {blocked ? "Unblock" : "Block"}
    </Button>
  );
}
