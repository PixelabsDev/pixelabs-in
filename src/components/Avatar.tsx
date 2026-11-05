import { memo } from "react";
import { cn } from "@/lib/utils";

interface ProfileLike {
  display_name?: string | null;
  username?: string | null;
  avatar_url?: string | null;
}

// ⚡ Bolt Optimization:
// Wrapped Avatar in React.memo() with a custom equality function because some parent
// components (like Composer) pass inline object literals for the `profile` prop,
// which would otherwise defeat standard shallow comparison and cause unnecessary re-renders.
// Expected Impact: Reduces re-renders of the Avatar component across the app, especially in lists.
export const Avatar = memo(
  function Avatar({ profile, className }: { profile: ProfileLike | null; className?: string }) {
    const name = profile?.display_name || profile?.username || "U";
    const initials = name.trim().slice(0, 2).toUpperCase();

    if (profile?.avatar_url) {
      return (
        <img
          src={profile.avatar_url}
          alt=""
          width={40}
          height={40}
          loading="lazy"
          className={cn(
            "h-10 w-10 shrink-0 rounded-full bg-muted object-cover text-[0px]",
            className,
          )}
        />
      );
    }
    return (
      <span
        aria-hidden
        className={cn(
          "grid h-10 w-10 place-items-center rounded-full bg-accent text-xs font-semibold text-accent-foreground",
          className,
        )}
      >
        {initials}
      </span>
    );
  },
  (prevProps, nextProps) => {
    if (prevProps.className !== nextProps.className) return false;

    const p1 = prevProps.profile;
    const p2 = nextProps.profile;

    if (p1 === p2) return true;
    if (!p1 || !p2) return false;

    return (
      p1.display_name === p2.display_name &&
      p1.username === p2.username &&
      p1.avatar_url === p2.avatar_url
    );
  },
);
