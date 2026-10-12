import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function assertAdmin(ctx: { supabase: SupabaseClient<Database>; userId: string }) {
  const { data, error } = await ctx.supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", ctx.userId)
    .eq("role", "admin")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Forbidden");
}

/** Drive usage, 24-hour upload total, and how much media is still waiting to be migrated. */
export const driveStorageStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const [{ driveQuota, driveRecentUploadBytes }, { migrationRemaining }] = await Promise.all([
      import("@/lib/drive.server"),
      import("@/lib/drive-migrate.server"),
    ]);
    const [quota, recentBytes, remaining] = await Promise.all([
      driveQuota().catch(() => ({ limit: 0, usage: 0 })),
      driveRecentUploadBytes().catch(() => 0),
      migrationRemaining().catch(() => 0),
    ]);
    return { ...quota, recentBytes, limitBytes: 750 * 1024 * 1024 * 1024, remaining };
  });

/** Moves the next batch of existing files to Google Drive. */
export const runDriveMigration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { migrateBatch } = await import("@/lib/drive-migrate.server");
    return migrateBatch(5);
  });
