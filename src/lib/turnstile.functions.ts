import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { verifyTurnstile } from "./turnstile.server";

/**
 * Standalone Turnstile gate for flows whose write happens directly against
 * the auth provider from the browser (password sign-in / sign-up).
 */
export const verifyTurnstileToken = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ token: z.string().min(1).max(4096) }).parse(d))
  .handler(async ({ data }) => {
    await verifyTurnstile(data.token);
    return { ok: true };
  });
