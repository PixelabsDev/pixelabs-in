import { createFileRoute } from "@tanstack/react-router";

/**
 * Streams a media file back from Google Drive.
 *
 * Public objects are addressed by an unguessable id (same guarantee as the
 * long-lived signed URLs used before). Private objects additionally require a
 * short-lived signed token issued by the server.
 */
export const Route = createFileRoute("/api/public/media/$id")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const id = params.id;
        if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: row } = await supabaseAdmin
          .from("drive_files")
          .select("drive_file_id, mime, visibility, server_encrypted")
          .eq("id", id)
          .maybeSingle();
        if (!row) return new Response("Not found", { status: 404 });

        if (row.visibility !== "public") {
          const url = new URL(request.url);
          const token = url.searchParams.get("t") ?? "";
          const exp = Number(url.searchParams.get("e") ?? 0);
          const { verifyMediaToken } = await import("@/lib/media-crypto.server");
          if (!token || !(await verifyMediaToken(id, exp, token))) {
            return new Response("Forbidden", { status: 403 });
          }
        }

        try {
          const { driveDownload } = await import("@/lib/drive.server");
          const stored = await driveDownload(row.drive_file_id);
          let bytes = stored;
          if (row.server_encrypted) {
            const { decryptMedia } = await import("@/lib/media-crypto.server");
            bytes = await decryptMedia(stored);
          }
          return new Response(bytes as unknown as BodyInit, {
            headers: {
              "Content-Type": row.mime || "application/octet-stream",
              "Content-Length": String(bytes.byteLength),
              "Cache-Control":
                row.visibility === "public"
                  ? "public, max-age=31536000, immutable"
                  : "private, max-age=60",
              "X-Content-Type-Options": "nosniff",
            },
          });
        } catch (err) {
          console.error("Drive download failed", err);
          return new Response("Storage unavailable", { status: 502 });
        }
      },
    },
  },
});
