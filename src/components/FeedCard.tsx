import { Link } from "@tanstack/react-router";
import { formatDistanceToNow } from "date-fns";
import { Lock, Clock } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { FeedActions } from "@/components/FeedActions";
import { Poll } from "@/components/Poll";
import { LinkPreview, firstUrl } from "@/components/LinkPreview";
import { OwnerMenu } from "@/components/OwnerMenu";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import type { FeedItem } from "@/lib/feed";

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
          className="truncate font-semibold hover:underline"
          onClick={(e) => e.stopPropagation()}
        >
          {name}
        </Link>
      ) : (
        <span className="truncate font-semibold">{name}</span>
      )}
      {item.author?.verified && <VerifiedBadge />}
      {username && (
        <Link
          to="/u/$username"
          params={{ username }}
          search={{ tab: undefined }}
          className="hidden truncate text-muted-foreground hover:underline sm:inline"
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

export function FeedCard({ item }: { item: FeedItem }) {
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
              <OwnerMenu kind="note" id={item.id} authorId={item.author_id} />
            </div>
            <Link to="/note/$id" params={{ id: item.id }} className="mt-1.5 block">
              <p className="whitespace-pre-wrap text-[0.95rem] leading-relaxed">{item.body}</p>
            </Link>
            {item.image_urls.length > 0 && (
              <div className={item.image_urls.length > 1 ? "mt-3 grid grid-cols-2 gap-2" : "mt-3"}>
                {item.image_urls.map((url) => (
                  <img
                    key={url}
                    src={url}
                    alt=""
                    loading="lazy"
                    className="max-h-80 w-full rounded-xl border border-border object-cover"
                  />
                ))}
              </div>
            )}
            {(() => {
              const url = firstUrl(item.body);
              return url ? <LinkPreview url={url} /> : null;
            })()}
            <Poll noteId={item.id} />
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
            <OwnerMenu kind="article" id={item.id} authorId={item.author_id} slug={item.slug} />
          </div>

          <Link to="/post/$slug" params={{ slug: item.slug }} className="mt-2 block">
            {item.cover_image_url && (
              <img
                src={item.cover_image_url}
                alt=""
                loading="lazy"
                className="mb-3 max-h-64 w-full rounded-xl border border-border object-cover"
              />
            )}
            <h2 className="font-display text-lg font-semibold leading-snug tracking-tight">{item.title}</h2>
            {item.excerpt && (
              <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-muted-foreground">{item.excerpt}</p>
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
}
