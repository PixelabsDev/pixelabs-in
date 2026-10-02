import { createServerFn } from "@tanstack/react-start";
import { bumpRateLimit, clientIp } from "@/lib/server-rate-limit.server";

export interface LinkSafetyResult {
  // false when we could not check (no API key, over budget, or a failed lookup)
  checked: boolean;
  flagged: boolean;
}

// Server-side so the API key never reaches the browser, and per-IP limited so
// the endpoint cannot be used to burn the Safe Browsing quota.
export const checkLinkSafety = createServerFn({ method: "GET" })
  .inputValidator((data: { url: string }) => {
    const parsed = new URL(data.url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new Error("Unsupported URL");
    }
    return { url: parsed.toString() };
  })
  .handler(async ({ data }): Promise<LinkSafetyResult> => {
    const ip = clientIp();
    if (ip && (await bumpRateLimit("link-safety", ip, 120, 3600))) {
      return { checked: false, flagged: false };
    }

    const { isUrlFlagged } = await import("@/lib/safe-browsing.server");
    const flagged = await isUrlFlagged(data.url);
    return { checked: flagged !== null, flagged: flagged === true };
  });
