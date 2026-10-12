import { useEffect, useState } from "react";
import { Bell, BellOff, X } from "lucide-react";
import { toast } from "sonner";
import { errorMessage } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/useAuth";
import {
  disablePushNotifications,
  enablePushNotifications,
  isPushEnabled,
  notificationPermission,
  pushSupported,
} from "@/lib/push";

const DISMISS_KEY = "pixelabs:push-prompt-dismissed";

/** Inline banner asking the signed-in user for notification permission. */
export function PushPrompt() {
  const { user } = useAuth();
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user || !pushSupported()) return;
    if (notificationPermission() !== "default") return;
    if (localStorage.getItem(DISMISS_KEY) === "1") return;
    setVisible(true);
  }, [user]);

  if (!visible) return null;

  async function enable() {
    setBusy(true);
    try {
      const res = await enablePushNotifications();
      if (res.ok) {
        toast.success("Notifications enabled");
        setVisible(false);
      } else {
        toast.error(res.reason ?? "Could not enable notifications");
        setVisible(false);
      }
    } catch (e: unknown) {
      toast.error(errorMessage(e, "Could not enable notifications"));
    } finally {
      setBusy(false);
    }
  }

  function dismiss() {
    localStorage.setItem(DISMISS_KEY, "1");
    setVisible(false);
  }

  return (
    <div className="mb-4 flex items-start gap-3 rounded-lg border border-border bg-card p-4">
      <Bell className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">Turn on notifications</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Get alerted about replies, follows and support updates — even when Pixelabs.in isn’t open.
        </p>
        <div className="mt-3 flex gap-2">
          <Button size="sm" onClick={enable} disabled={busy}>
            {busy ? "Enabling…" : "Enable"}
          </Button>
          <Button size="sm" variant="ghost" onClick={dismiss}>
            Not now
          </Button>
        </div>
      </div>
      <button
        type="button"
        aria-label="Dismiss notification prompt"
        onClick={dismiss}
        className="text-muted-foreground transition-colors hover:text-foreground"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

/** Explicit on/off control, e.g. on the notifications page. */
export function PushToggle() {
  const { user } = useAuth();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const supported = pushSupported();

  useEffect(() => {
    if (!user || !supported) return;
    isPushEnabled().then(setEnabled);
  }, [user, supported]);

  if (!user) return null;

  if (!supported) {
    return (
      <p className="mb-4 rounded-lg border border-border bg-card p-3 text-xs text-muted-foreground">
        This browser doesn’t support push notifications.
      </p>
    );
  }

  async function toggle() {
    setBusy(true);
    try {
      if (enabled) {
        await disablePushNotifications();
        setEnabled(false);
        toast.success("Notifications turned off on this device");
      } else {
        const res = await enablePushNotifications();
        if (res.ok) {
          setEnabled(true);
          toast.success("Notifications enabled on this device");
        } else {
          toast.error(res.reason ?? "Could not enable notifications");
        }
      }
    } catch (e: unknown) {
      toast.error(errorMessage(e, "Something went wrong"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-border bg-card p-4">
      <div className="flex items-center gap-3">
        {enabled ? (
          <Bell className="h-4 w-4" />
        ) : (
          <BellOff className="h-4 w-4 text-muted-foreground" />
        )}
        <div>
          <p className="text-sm font-medium">Push notifications</p>
          <p className="text-xs text-muted-foreground">
            {enabled ? "On for this device" : "Off for this device"}
          </p>
        </div>
      </div>
      <Button size="sm" variant={enabled ? "outline" : "default"} onClick={toggle} disabled={busy}>
        {busy ? "…" : enabled ? "Turn off" : "Turn on"}
      </Button>
    </div>
  );
}
