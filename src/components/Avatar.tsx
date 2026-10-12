import { cn } from "@/lib/utils";

interface ProfileLike {
  display_name?: string | null;
  username?: string | null;
  avatar_url?: string | null;
}

export function Avatar({
  profile,
  className,
}: {
  profile: ProfileLike | null;
  className?: string;
}) {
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
}
