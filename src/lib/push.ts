import { supabase } from "@/integrations/supabase/client";
import { activeSwUrl } from "./pwa";

export const VAPID_PUBLIC_KEY =
  "BAUQUUt1eRW9B9inFnrsAu2vLGufCPbMTc-DGiaqV1T-dgyCJgNQK6_l8mCmM5nWKlVOoi8lUG0U4JRlgq-yoN8";

export function pushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export function notificationPermission(): NotificationPermission | "unsupported" {
  if (!pushSupported()) return "unsupported";
  return Notification.permission;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; ++i) output[i] = raw.charCodeAt(i);
  return output;
}

async function getRegistration(): Promise<ServiceWorkerRegistration> {
  let url = activeSwUrl();
  if (url === "/sw.js") {
    const head = await fetch(url, { method: "HEAD", cache: "no-store" }).catch(() => null);
    if (!head?.ok) url = "/push-sw.js";
  }
  const existing = await navigator.serviceWorker.getRegistration("/");
  if (existing && (existing.active?.scriptURL ?? "").endsWith(url)) return existing;
  return navigator.serviceWorker.register(url, { scope: "/" });
}

function keyToB64(sub: PushSubscription, name: "p256dh" | "auth"): string {
  const key = sub.getKey(name);
  if (!key) throw new Error(`Missing ${name} key`);
  const bytes = new Uint8Array(key);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return window.btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function getCurrentUserId(): Promise<string> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");
  return user.id;
}

export async function enablePushNotifications(): Promise<{ ok: boolean; reason?: string }> {
  if (!pushSupported())
    return { ok: false, reason: "Notifications are not supported in this browser." };

  let permission = Notification.permission;
  if (permission === "default") permission = await Notification.requestPermission();
  if (permission !== "granted")
    return { ok: false, reason: "Notification permission was not granted." };

  const userId = await getCurrentUserId();

  const reg = await getRegistration();
  await navigator.serviceWorker.ready;

  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) as BufferSource,
    });
  }

  // Save directly to Supabase from client — no server function needed
  const { error } = await supabase.from("push_subscriptions").upsert(
    {
      user_id: userId,
      endpoint: sub.endpoint,
      p256dh: keyToB64(sub, "p256dh"),
      auth: keyToB64(sub, "auth"),
      user_agent: navigator.userAgent.slice(0, 500),
    },
    { onConflict: "endpoint" },
  );

  if (error) return { ok: false, reason: error.message };
  return { ok: true };
}

export async function disablePushNotifications(): Promise<void> {
  if (!pushSupported()) return;
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    // Delete from Supabase directly
    await supabase.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
    await sub.unsubscribe().catch(() => undefined);
  }
}

export async function isPushEnabled(): Promise<boolean> {
  if (!pushSupported() || Notification.permission !== "granted") return false;
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  return !!sub;
}
