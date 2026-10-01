import { useEffect, useRef } from "react";

// Google AdSense — publisher ID for pixelabs.in.
export const ADSENSE_CLIENT = "ca-pub-6795538156080857";

// Ad unit slot from the AdSense dashboard (Ads > By ad unit > Display ads).
// Leave empty until an ad unit exists: the banner then renders nothing, so no
// empty box is shown while the site is still under AdSense review.
export const ADSENSE_SLOT = "";

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

// Single responsive banner, used only at the very bottom of an article.
export function AdBanner() {
  const pushed = useRef(false);

  useEffect(() => {
    if (!ADSENSE_SLOT || pushed.current) return;
    pushed.current = true;
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch (err) {
      console.error("adsbygoogle push failed", err);
    }
  }, []);

  if (!ADSENSE_SLOT) return null;

  return (
    <div className="mt-10">
      <div className="mb-1 text-center text-[10px] uppercase tracking-wider text-muted-foreground">
        Advertisement
      </div>
      <ins
        className="adsbygoogle block"
        style={{ display: "block" }}
        data-ad-client={ADSENSE_CLIENT}
        data-ad-slot={ADSENSE_SLOT}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </div>
  );
}
