import type { ReactElement } from "react";

/**
 * Article image with its alt text rendered as a visible caption.
 * Images without alt text render as plain lazy-loaded images.
 */
export function CaptionedImage(props: {
  node?: unknown;
  [key: string]: unknown;
}): ReactElement {
  const { node, alt, ...rest } = props as { node?: unknown; alt?: unknown };
  const caption = typeof alt === "string" ? alt.trim() : "";
  if (!caption) {
    return <img {...rest} alt="" loading="lazy" />;
  }
  return (
    <figure>
      <img {...rest} alt={caption} loading="lazy" />
      <figcaption className="mt-2 text-center text-xs text-muted-foreground">
        {caption}
      </figcaption>
    </figure>
  );
}
