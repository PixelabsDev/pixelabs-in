/**
 * Browser-side image downscaling + re-encoding.
 *
 * Uploads from phones are routinely 1–5 MB PNG/JPEG, which dominates page
 * weight in the feed. We shrink to a sane display size and re-encode as WebP
 * before uploading. Animated GIFs and SVGs are passed through untouched.
 */

// Mobile-first sizing: covers render at most ~640 CSS px wide in the feed, so
// 1280 px is already 2x for retina. Smaller files are the single biggest
// image-delivery win (PageSpeed flagged ~479 KiB of savings on the feed).
const MAX_EDGE = 1280;
const QUALITY = 0.78;
const PASSTHROUGH = ["image/gif", "image/svg+xml", "image/avif"];

export const UPLOAD_CACHE_CONTROL = "31536000";

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read image"));
    };
    img.src = url;
  });
}

/**
 * Returns a compressed File, or the original when compression isn't useful
 * (unsupported type, already small, or encoding failed).
 */
export async function compressImage(file: File): Promise<File> {
  if (typeof document === "undefined") return file;
  if (!file.type.startsWith("image/")) return file;
  if (PASSTHROUGH.includes(file.type)) return file;

  try {
    const img = await loadImage(file);
    const scale = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
    // Nothing to gain: already small and already a modern format.
    if (scale === 1 && file.type === "image/webp" && file.size < 300_000) return file;

    const width = Math.round(img.naturalWidth * scale);
    const height = Math.round(img.naturalHeight * scale);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", QUALITY),
    );
    if (!blob || blob.size >= file.size) return file;

    const name = file.name.replace(/\.[^.]+$/, "") + ".webp";
    return new File([blob], name, { type: "image/webp", lastModified: Date.now() });
  } catch {
    return file;
  }
}
