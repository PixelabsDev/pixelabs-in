import { memo } from "react";
import { Link } from "@tanstack/react-router";
import { formatDistanceToNow } from "date-fns";

export interface PostCardData {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  cover_image_url: string | null;
  published_at: string | null;
  created_at: string;
  category: { name: string; slug: string } | null;
  author: {
    display_name: string | null;
    username: string | null;
    avatar_url: string | null;
  } | null;
  reaction_count?: number;
  comment_count?: number;
}

// ⚡ Bolt Optimization:
// Wrapped PostCard in React.memo() to prevent unnecessary re-renders when
// mapped in lists or when parent component state changes.
// Expected Impact: Smoother scrolling and reduced CPU usage on pages with many posts.
export const PostCard = memo(function PostCard({ post }: { post: PostCardData }) {
  const date = post.published_at ?? post.created_at;
  return (
    <article className="group border-b border-border py-7 last:border-b-0">
      <Link
        to="/post/$slug"
        params={{ slug: post.slug }}
        className="grid gap-6 sm:grid-cols-[1fr_180px]"
      >
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground">
            {post.author?.display_name && (
              <span className="font-medium text-foreground">{post.author.display_name}</span>
            )}
            {post.category && (
              <>
                <span aria-hidden>·</span>
                <span>{post.category.name}</span>
              </>
            )}
          </div>
          <h2 className="font-display text-xl font-semibold leading-snug tracking-tight transition-colors group-hover:text-primary sm:text-2xl">
            {post.title}
          </h2>
          {post.excerpt && (
            <p className="mt-2 line-clamp-2 text-[15px] leading-relaxed text-muted-foreground">
              {post.excerpt}
            </p>
          )}
          <div className="mt-3 flex items-center gap-3 text-xs text-muted-foreground">
            <span>{formatDistanceToNow(new Date(date), { addSuffix: true })}</span>
            {typeof post.comment_count === "number" && <span>· {post.comment_count} comments</span>}
          </div>
        </div>
        {post.cover_image_url && (
          <div className="order-first aspect-[4/3] overflow-hidden rounded-md bg-muted sm:order-last sm:aspect-square">
            <img
              src={post.cover_image_url}
              alt=""
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
              loading="lazy"
            />
          </div>
        )}
      </Link>
    </article>
  );
});
