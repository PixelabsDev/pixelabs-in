import { useEffect, useRef, useState } from "react";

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

export function CitationRef({ n, url }: { n: string; url: string }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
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
        className="citation-ref"
        aria-expanded={open}
        aria-label={`Source ${n}`}
        onClick={(event) => {
          event.preventDefault();
          setOpen((value) => !value);
        }}
      >
        {n}
      </a>
      {open && (
        <span className="citation-popover" role="dialog" aria-label={`Source ${n}`}>
          <span className="citation-popover-label">Source {n}</span>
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
