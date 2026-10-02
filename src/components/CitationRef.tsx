import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { linkWarnings } from "@/lib/link-safety";
import { checkLinkSafety } from "@/lib/link-safety.functions";

// A citation marker in the article text. Tapping it does NOT jump straight to
// another website — it opens a small card showing which source it points to,
// with an explicit "Open source" link. (Jumping away on the first tap is the
// kind of surprise the article itself is about.)

function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function CitationRef({
  n,
  url,
  citation = true,
}: {
  n: string;
  url: string;
  citation?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [alignRight, setAlignRight] = useState(false);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const warnings = linkWarnings(url, citation ? "" : n);

  // Asked only when the card is opened, and cached for hours client-side too.
  const { data: safety } = useQuery({
    queryKey: ["link-safety", url],
    queryFn: () => checkLinkSafety({ data: { url } }),
    enabled: open,
    staleTime: 6 * 60 * 60 * 1000,
    retry: false,
  });

  // A card anchored at a marker near the right edge would push the page wider
  // than the screen (mobile Chrome then zooms out and everything looks shifted
  // left). Measure first, then flip the card to the other side when needed.
  useEffect(() => {
    if (!open) return;
    const el = wrapRef.current;
    if (el) {
      const rect = el.getBoundingClientRect();
      const cardWidth = Math.min(window.innerWidth * 0.8, 320);
      setAlignRight(rect.left + cardWidth > window.innerWidth - 12);
    }
    const onPointerDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <span ref={wrapRef} className="citation-wrap">
      <a
        href={url}
        className={citation ? "citation-ref" : "link-check"}
        aria-expanded={open}
        aria-label={citation ? `Source ${n}` : `Link to ${n} — check destination`}
        onClick={(event) => {
          event.preventDefault();
          setOpen((value) => !value);
        }}
      >
        {n}
        {!citation && warnings.length > 0 && (
          <span className="link-warn-mark" aria-hidden="true">
            {" "}
            &#9888;
          </span>
        )}
      </a>
      {open && (
        <span
          className={`citation-popover${alignRight ? " is-right" : ""}`}
          role="dialog"
          aria-label={`Source ${n}`}
        >
          <span className="citation-popover-label">
            {citation ? `Source ${n}` : "Before you open this link"}
          </span>
          {warnings.map((w) => (
            <span key={w.text} className="citation-popover-warning">
              {w.text}
            </span>
          ))}
          {safety?.flagged && (
            <span className="citation-popover-danger">
              Google Safe Browsing has flagged this address as unsafe.
            </span>
          )}
          {safety?.checked && !safety.flagged && (
            <span className="citation-popover-ok">
              Checked with Google Safe Browsing — no known threats.
            </span>
          )}
          <span className="citation-popover-url">{url}</span>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="citation-popover-open"
          >
            Open source — {domainOf(url)} ↗
          </a>
        </span>
      )}
    </span>
  );
}
