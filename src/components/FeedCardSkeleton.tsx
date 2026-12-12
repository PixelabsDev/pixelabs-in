import { Skeleton } from "@/components/ui/skeleton";

interface FeedCardSkeletonProps {
  count?: number;
  showCover?: boolean;
}

export function FeedCardSkeleton({ count = 3, showCover = false }: FeedCardSkeletonProps) {
  return (
    <div aria-busy="true" aria-label="Loading posts" className="space-y-3">
      {Array.from({ length: count }, (_, idx) => (
        <div key={idx} className="rounded-2xl border border-border bg-card p-4">
          <div className="flex gap-3">
            <Skeleton className="h-10 w-10 shrink-0 rounded-full bg-muted" />
            <div className="min-w-0 flex-1 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Skeleton className="h-3.5 w-24 bg-muted" />
                  <Skeleton className="h-3 w-16 bg-muted/80" />
                </div>
                <Skeleton className="h-5 w-14 rounded-full bg-muted/80" />
              </div>

              {showCover && <Skeleton className="aspect-video w-full rounded-xl bg-muted/70" />}

              <div className="space-y-2">
                <Skeleton className="h-5 w-3/4 bg-muted" />
                <Skeleton className="h-3.5 w-full bg-muted/80" />
                <Skeleton className="h-3.5 w-5/6 bg-muted/70" />
              </div>

              <div className="flex items-center gap-4 pt-1">
                <Skeleton className="h-3.5 w-20 bg-muted/80" />
                <Skeleton className="h-3.5 w-14 bg-muted/70" />
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
