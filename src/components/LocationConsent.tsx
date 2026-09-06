import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { MapPin, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { recordVisit } from "@/lib/visitors.functions";

const CHOICE_KEY = "pixelabs.location-consent";
const SESSION_KEY = "pixelabs.visit-logged";

/**
 * Logs a coarse (IP-based) visit once per session, and asks once for precise
 * location — precise coordinates are only sent after an explicit "Allow".
 */
export function LocationConsent() {
  const send = useServerFn(recordVisit);
  const [ask, setAsk] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

    if (!sessionStorage.getItem(SESSION_KEY)) {
      sessionStorage.setItem(SESSION_KEY, "1");
      void send({ data: { path: window.location.pathname, timezone: tz } })
        .then((res) => console.log("[LocationConsent] recordVisit response:", res))
        .catch((err) => console.error("[LocationConsent] recordVisit FAILED:", err));
    }

    const choice = localStorage.getItem(CHOICE_KEY);
    if (choice === "granted") {
      sharePrecise();
    } else if (!choice) {
      const t = setTimeout(() => setAsk(true), 3000);
      return () => clearTimeout(t);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function sharePrecise() {
    if (!("geolocation" in navigator)) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void send({
          data: {
            path: window.location.pathname,
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
            consent: true,
          },
        })
          .then((res) => console.log("[LocationConsent] precise response:", res))
          .catch((err) => console.error("[LocationConsent] precise FAILED:", err));
      },
      () => undefined,
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 300000 },
    );
  }

  if (!ask) return null;

  return (
    <div className="mb-4 rounded-lg border border-border bg-card p-4">
      <div className="flex items-start gap-3">
        <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium">Share your precise location?</div>
          <p className="mt-1 text-xs text-muted-foreground">
            Helps us show you relevant local content and keep your account secure. You can change this
            anytime in your browser settings.
          </p>
          <div className="mt-3 flex gap-2">
            <Button
              size="sm"
              onClick={() => {
                localStorage.setItem(CHOICE_KEY, "granted");
                setAsk(false);
                sharePrecise();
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