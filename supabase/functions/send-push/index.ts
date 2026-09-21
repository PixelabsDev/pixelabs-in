import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// send-push — DEPRECATED / TOMBSTONE.
// The app now delivers web push directly from its server runtime
// (src/lib/push.server.ts); no client calls this function. The old
// version accepted {user_id, title, body, url} with no authentication
// (verify_jwt=false), letting anyone push to any user with an arbitrary
// click-through URL (code-review findings H3 / L3 / L6). It is replaced
// by this hard tombstone so the public URL rejects every caller.
Deno.serve(
  () =>
    new Response(
      JSON.stringify({ error: "This endpoint is no longer available." }),
      {
        status: 410,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      },
    ),
);
