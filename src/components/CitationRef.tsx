import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { linkWarnings } from "@/lib/link-safety";
import { checkLinkSafety } from "@/lib/link-safety.functions";

// A citation marker in the article text. Tapping it does NOT jump straight to
// another website — it opens a small card showing which source it points to,
// with an explicit "Open source" link.
//
// The card is positioned with `position: fixed` and clamped to the viewport, so
// it can never be cut off at a screen edge (and can never widen the page). On
// phones it is a bottom sheet instead — always fully visible.

function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

type Coords = { left: number; bottom?: number; top?: number };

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
  const [coords, setCoords] = useState<Coords | null>(null);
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

  useEffect(() => {
    if (!open) return;

    const el = wrapRef.current;
    const isPhone = window.matchMedia("(max-width: 640px)").matches;
    if (el && !isPhone) {
      // Fixed coordinates, clamped so the card stays fully on screen whatever
      // the marker's position. Above the marker when there is room, else below.
      const rect = el.getBoundingClientRect();
      const cardWidth = Math.min(window.innerWidth * 0.8, 320);
      const left = Math.min(
        Math.max(rect.left, 8),
        Math.max(8, window.innerWidth - cardWidth - 8),
      );
      if (rect.top > 170) {
        setCoords({ left, bottom: window.innerHeight - rect.top + 8 });
      } else {
        setCoords({ left, top: rect.bottom + 8 });
      }
    } else {
      setCoords(null); // phone: the CSS bottom sheet handles it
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
          className={`citation-popover${coords ? " is-fixed" : ""}`}
          style={coords ? { left: coords.left, bottom: coords.bottom, top: coords.top } : undefined}
          role="dialog"
          aria-label={citation ? `Source ${n}` : "Link details"}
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
