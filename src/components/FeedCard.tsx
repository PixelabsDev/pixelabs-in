import { Suspense, lazy, memo } from "react";
import { Link } from "@tanstack/react-router";
import { formatDistanceToNow } from "date-fns";
import { Lock, Clock, Sparkles } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { FeedActions } from "@/components/FeedActions";
import { firstUrl } from "@/lib/text";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { SourceBadge } from "@/components/SourceBadge";
import { PostImages } from "@/components/ImageLightbox";
import { getResponsiveImageProps } from "@/lib/image-responsive";
import type { FeedItem } from "@/lib/feed";

// Secondary widgets: they render nothing until their data arrives, so keep
// them out of the initial feed bundle.
const Poll = lazy(() => import("@/components/Poll").then((m) => ({ default: m.Poll })));
const LinkPreview = lazy(() =>
  import("@/components/LinkPreview").then((m) => ({ default: m.LinkPreview })),
);
const OwnerMenu = lazy(() =>
  import("@/components/OwnerMenu").then((m) => ({ default: m.OwnerMenu })),
);

function Meta({ item }: { item: FeedItem }) {
  const name = item.author?.display_name ?? "Writer";
  const username = item.author?.username ?? null;
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2 text-sm">
      {username ? (
        <Link
          to="/u/$username"
          params={{ username }}
          search={{ tab: undefined }}
          className="inline-flex min-h-[24px] items-center truncate font-semibold hover:underline"
          onClick={(e) => e.stopPropagation()}
        >
          {name}
        </Link>
      ) : (
        <span className="inline-flex min-h-[24px] items-center truncate font-semibold">{name}</span>
      )}
      {item.author?.verified && <VerifiedBadge />}
      {username && (
        <Link
          to="/u/$username"
          params={{ username }}
          search={{ tab: undefined }}
          className="hidden min-h-[24px] items-center truncate text-muted-foreground hover:underline sm:inline-flex"
          onClick={(e) => e.stopPropagation()}
        >
          @{username}
        </Link>
      )}
      <span className="text-muted-foreground">·</span>
      <span className="shrink-0 text-xs text-muted-foreground">
        {formatDistanceToNow(new Date(item.created_at), { addSuffix: true })}
      </span>
      {item.is_private && <Lock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
    </div>
  );
}

// ⚡ Bolt Optimization:
// Wrapped FeedCard in React.memo() to prevent unnecessary re-renders during feed scroll
// or when parent component state (like isFetching) changes.
// Expected Impact: Significantly smoother scrolling and reduced CPU usage on large feeds.
export const FeedCard = memo(function FeedCard({
  item,
  priority = false,
}: {
  item: FeedItem;
  priority?: boolean;
}) {
  if (item.kind === "note") {
    return (
      <article className="rounded-2xl border border-border bg-card p-4 transition-colors hover:border-foreground/15">
        <div className="flex gap-3">
          <Avatar profile={item.author} className="h-10 w-10 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <Meta item={item} />
              {item.category && (
                <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[0.65rem] font-medium text-muted-foreground">
                  {item.category.name}
                </span>
              )}
              <Suspense fallback={null}>
                <OwnerMenu kind="note" id={item.id} authorId={item.author_id} />
              </Suspense>
            </div>
            <Link to="/note/$id" params={{ id: item.id }} className="mt-1.5 block">
              <p className="whitespace-pre-wrap text-[0.95rem] leading-relaxed">{item.body}</p>
            </Link>
            <PostImages images={item.image_urls} className="mt-3" priority={priority} />
            <Suspense fallback={null}>
              {(() => {
                const url = firstUrl(item.body);
                return url ? <LinkPreview url={url} /> : null;
              })()}
              <Poll noteId={item.id} />
            </Suspense>
            <FeedActions
              target="note"
              id={item.id}
              replyTo={{ to: "/note/$id", params: { id: item.id } }}
              likeCount={item.like_count}
              replyCount={item.reply_count}
              repostCount={item.repost_count}
              shareUrl={`/note/${item.id}`}
            />
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="rounded-2xl border border-border bg-card p-4 transition-colors hover:border-foreground/15">
      <div className="flex gap-3">
        <Avatar profile={item.author} className="h-10 w-10 shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Meta item={item} />
            <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-[0.65rem] font-medium text-accent-foreground">
              Article
            </span>
            <SourceBadge source={item.source} authorId={item.author_id} />
            <Suspense fallback={null}>
              <OwnerMenu kind="article" id={item.id} authorId={item.author_id} slug={item.slug} />
            </Suspense>
          </div>

          <Link to="/post/$slug" params={{ slug: item.slug }} className="mt-2 block">
            {item.cover_image_url && (
              <img
                src={item.cover_image_url}
                alt={item.title ? `Cover image for ${item.title}` : "Article cover image"}
                loading={priority ? "eager" : "lazy"}
                fetchPriority={priority ? "high" : "auto"}
                decoding="async"
                className="mb-3 aspect-video w-full rounded-xl border border-border bg-muted/40 object-cover"
                {...getResponsiveImageProps(item.cover_image_url, true)}
              />
            )}
            {item.cover_image_ai && (
              <span className="mb-1.5 inline-flex items-center gap-1 rounded-full border border-border bg-muted/50 px-2 py-0.5 text-[0.65rem] text-muted-foreground">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                AI-generated image
              </span>
            )}
            <h2 className="font-display text-lg font-semibold leading-snug tracking-tight">
              {item.title}
            </h2>
            {item.excerpt && (
              <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-muted-foreground">
                {item.excerpt}
              </p>
            )}
          </Link>

          <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
            <Clock className="h-3.5 w-3.5" /> {item.reading_minutes} min read
            {item.category && <> · {item.category.name}</>}
          </p>

          <FeedActions
            target="post"
            id={item.id}
            replyTo={{ to: "/post/$slug", params: { slug: item.slug } }}
            replyCount={item.comment_count}
            shareUrl={`/post/${item.slug}`}
          />
        </div>
      </div>
    </article>
  );
});
