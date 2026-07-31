import { useQuery } from "@tanstack/react-query";
import { Link2 } from "lucide-react";
import { fetchLinkPreview } from "@/lib/link-preview.functions";

const URL_RE = /https?:\/\/[^\s<>")]+/i;

/** Returns the first http(s) link found in a body of text. */
export function firstUrl(text: string): string | null {
  const m = text.match(URL_RE);
  if (!m) return null;
  return m[0].replace(/[.,;:!?)]+$/, "");
}

export function LinkPreview({ url }: { url: string }) {
  const { data } = useQuery({
    queryKey: ["link-preview", url],
    queryFn: () => fetchLinkPreview({ data: { url } }),
    staleTime: 1000 * 60 * 60,
    retry: false,
  });

  if (!data) return null;

  return (
    <a
      href={data.url}
      target="_blank"
      rel="noopener noreferrer nofollow"
      onClick={(e) => e.stopPropagation()}
      className="mt-3 block overflow-hidden rounded-xl border border-border transition-colors hover:border-foreground/25"
    >
      {data.image && (
        <img src={data.image} alt="" loading="lazy" className="h-40 w-full object-cover" />
      )}
      <div className="p-3">
        <span className="flex items-center gap-1.5 text-[0.7rem] uppercase tracking-wide text-muted-foreground">
          <Link2 className="h-3 w-3" /> {data.domain}
        </span>
        <p className="mt-1 line-clamp-2 text-sm font-semibold leading-snug">
          {data.title ?? data.url}
        </p>
        {data.description && (
          <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{data.description}</p>
        )}
      </div>
    </a>
  );
}
