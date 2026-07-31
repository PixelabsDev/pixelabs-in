import { BadgeCheck } from "lucide-react";
import { cn } from "@/lib/utils";

/** Blue tick shown next to verified profile names. */
export function VerifiedBadge({ className }: { className?: string }) {
  return (
    <BadgeCheck
      aria-label="Verified profile"
      className={cn("h-4 w-4 shrink-0 fill-sky-500 text-background", className)}
    />
  );
}
