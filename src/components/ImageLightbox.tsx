import { Suspense, lazy, useState } from "react";
import { getResponsiveImageProps } from "@/lib/image-responsive";

/**
 * The full-screen viewer is only needed after a tap, so it ships in its own
 * chunk instead of the initial feed bundle.
 */
const ImageLightboxView = lazy(() =>
  import("./ImageLightboxView").then((m) => ({ default: m.ImageLightbox })),
);

export { ImageLightboxView as ImageLightbox };

/** Post image grid that keeps the natural aspect ratio and opens a full viewer on click. */
export function PostImages({
  images,
  className = "",
  priority = false,
}: {
  images: string[];
  className?: string;
  /** Set on the first feed item so the LCP image is not lazy-loaded. */
  priority?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  if (!images || images.length === 0) return null;
  const single = images.length === 1;

  return (
    <>
      <div className={`${single ? "" : "grid grid-cols-2 gap-2"} ${className}`}>
        {images.map((url, i) => (
          <button
            key={url}
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setIndex(i);
              setOpen(true);
            }}
            className={`block w-full overflow-hidden rounded-xl border border-border bg-muted/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              single ? "aspect-4/3" : "aspect-square"
            }`}
            aria-label="View image full size"
          >
            <img
              src={url}
              alt=""
              loading={priority && i === 0 ? "eager" : "lazy"}
              fetchPriority={priority && i === 0 ? "high" : "auto"}
              decoding="async"
              className={single ? "h-full w-full object-contain" : "h-full w-full object-cover"}
              {...getResponsiveImageProps(url, single)}
            />
          </button>
        ))}
      </div>
      {open && (
        <Suspense fallback={null}>
          <ImageLightboxView
            images={images}
            index={index}
            onIndexChange={setIndex}
            onClose={() => setOpen(false)}
          />
        </Suspense>
      )}
    </>
  );
}
