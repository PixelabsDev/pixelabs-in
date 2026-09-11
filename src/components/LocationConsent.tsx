import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { MapPin, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { recordVisit } from "@/lib/visitors.functions";

const CHOICE_KEY = "pixelabs.location-consent";
const SESSION_KEY = "pixelabs.visit-logged";
const LOC_CACHE_KEY = "pixelabs.approx-location";

/**
 * Logs a coarse (IP-based) visit once per session, and asks once for
 * approximate location — approximate coordinates are cached in
 * localStorage so we don't re-prompt on every visit.
 */
export function LocationConsent() {
  const send = useServerFn(recordVisit);
  const [ask, setAsk] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

    // 1. Coarse visit (IP-based, no coordinates) — once per session
    if (!sessionStorage.getItem(SESSION_KEY)) {
      sessionStorage.setItem(SESSION_KEY, "1");
      void send({ data: { path: window.location.pathname, timezone: tz } })
        .then((res) => console.log("[LocationConsent] coarse visit:", res))
        .catch((err) => console.error("[LocationConsent] coarse failed:", err));
    }

    // 2. If user previously granted, send cached approximate location
    const choice = localStorage.getItem(CHOICE_KEY);
    if (choice === "granted") {
      shareApproximate();
    } else if (!choice) {
      // First visit — show prompt after 3s
      const t = setTimeout(() => setAsk(true), 3000);
      return () => clearTimeout(t);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function shareApproximate() {
    // Check if we have cached coordinates in localStorage
    const cached = localStorage.getItem(LOC_CACHE_KEY);
    if (cached) {
      try {
        const loc = JSON.parse(cached);
        void send({ data: { path: window.location.pathname, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, latitude: loc.lat, longitude: loc.lng, accuracy: loc.accuracy, consent: true } })
          .then((res) => console.log("[LocationConsent] cached approx:", res))
          .catch((err) => console.error("[LocationConsent] cached failed:", err));
        return;
      } catch {
        // stale cache, fall through to fresh request
      }
    }

    if (!("geolocation" in navigator)) return;

    // enableHighAccuracy: false → uses cell tower / WiFi, NOT GPS
    // maximumAge: 5 min cache → saves battery, avoids re-prompting
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        // Round to 2 decimal places (~1km accuracy) — we don't need street-level
        const lat = Math.round(pos.coords.latitude * 100) / 100;
        const lng = Math.round(pos.coords.longitude * 100) / 100;
        const accuracy = pos.coords.accuracy;

        // Cache in localStorage so we don't ask again next visit
        localStorage.setItem(LOC_CACHE_KEY, JSON.stringify({ lat, lng, accuracy }));

        void send({
          data: {
            path: window.location.pathname,
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            latitude: lat,
            longitude: lng,
            accuracy,
            consent: true,
          },
        })
          .then((res) => console.log("[LocationConsent] approx response:", res))
          .catch((err) => console.error("[LocationConsent] approx failed:", err));
      },
      () => undefined, // user denied or error — silently skip
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
  }

  if (!ask) return null;

  return (
    <div className="mb-4 rounded-lg border border-border bg-card p-4">
      <div className="flex items-start gap-3">
        <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium">Share your approximate location?</div>
          <p className="mt-1 text-xs text-muted-foreground">
            Helps us show you relevant local content and keep your account secure.
            We only use an approximate location (city-level), not your exact GPS
            position. You can change this anytime in your browser settings.
          </p>
          <div className="mt-3 flex gap-2">
            <Button
              size="sm"
              onClick={() => {
                localStorage.setItem(CHOICE_KEY, "granted");
                setAsk(false);
                shareApproximate();
              }}
            >
              Allow
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                localStorage.setItem(CHOICE_KEY, "denied");
                setAsk(false);
              }}
            >
              Not now
            </Button>
          </div>
        </div>
        <button
          type="button"
          aria-label="Dismiss location request"
          className="text-muted-foreground hover:text-foreground"
          onClick={() => {
            localStorage.setItem(CHOICE_KEY, "denied");
            setAsk(false);
          }}
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
