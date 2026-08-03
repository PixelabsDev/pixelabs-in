import { createFileRoute } from "@tanstack/react-router";

const MAX_BYTES = 50 * 1024 * 1024;

/**
 * Receives a file from a signed-in user, encrypts it (unless the browser
 * already end-to-end encrypted it) and stores it on the connected Google
 * Drive account. Returns an opaque media id the app can link to.
 */
export const Route = createFileRoute("/api/media/upload")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
        if (!bearer) return new Response("Unauthorized", { status: 401 });

        const { createClient } = await import("@supabase/supabase-js");
        const auth = createClient(
          process.env["SUPABASE_URL"]!,
          process.env["SUPABASE_PUBLISHABLE_KEY"]!,
          { auth: { persistSession: false, autoRefreshToken: false } },
        );
        const { data: userData, error: userErr } = await auth.auth.getUser(bearer);
        if (userErr || !userData.user) return new Response("Unauthorized", { status: 401 });

        const declared = Number(request.headers.get("content-length") ?? 0);
        if (declared > MAX_BYTES) return new Response("File is too large", { status: 413 });

        const raw = new Uint8Array(await request.arrayBuffer());
        if (raw.byteLength === 0) return new Response("File is empty", { status: 400 });
        if (raw.byteLength > MAX_BYTES) return new Response("File is too large", { status: 413 });

        const preEncrypted = request.headers.get("x-precrypted") === "1";
        const visibility = request.headers.get("x-visibility") === "public" ? "public" : "private";
        const mime = request.headers.get("x-file-type") || "application/octet-stream";
        const name = (request.headers.get("x-file-name") || "file").slice(0, 120);

        const { encryptMedia } = await import("@/lib/media-crypto.server");
        const { driveUpload, DriveQuotaExceededError } = await import("@/lib/drive.server");

        const bytes = preEncrypted ? raw : await encryptMedia(raw);
        let driveFileId: string;
        try {
          driveFileId = await driveUpload(
            bytes,
            `${Date.now()}-${name.replace(/[^\w.-]/g, "_")}.bin`,
            "application/octet-stream",
          );
        } catch (err) {
          console.error("Drive upload failed", err);
          if (err instanceof DriveQuotaExceededError) {
            return new Response("Daily Drive upload limit reached. Try again later.", { status: 429 });
          }
          return new Response("Storage upload failed", { status: 502 });
        }


        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: row, error } = await supabaseAdmin
          .from("drive_files")
          .insert({
            drive_file_id: driveFileId,
            owner_id: userData.user.id,
            mime,
            size_bytes: raw.byteLength,
            server_encrypted: !preEncrypted,
            visibility,
          })
          .select("id")
          .single();

        if (error || !row) {
          console.error("drive_files insert failed", error);
          return new Response("Could not register the file", { status: 500 });
        }

        return Response.json({
          id: row.id,
          url: visibility === "public" ? `/api/public/media/${row.id}` : null,
        });
      },
    },
  },
});
