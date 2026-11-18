/**
 * Returns responsive srcset and sizes for images (e.g. Unsplash CDN images)
 * so mobile devices load appropriately sized images without wasting bandwidth.
 */
export function getResponsiveImageProps(url: string | null | undefined, single = true) {
  if (!url) return {};
  if (url.includes("images.unsplash.com")) {
    const base = url.replace(/([?&])w=\d+/, "");
    const joiner = base.includes("?") ? "&" : "?";
    const srcSet = `${base}${joiner}w=400 400w, ${base}${joiner}w=800 800w, ${base}${joiner}w=1200 1200w`;
    const sizes = single ? "(max-width: 768px) 100vw, 768px" : "(max-width: 768px) 50vw, 384px";
    return { srcSet, sizes };
  }
  return {};
}
