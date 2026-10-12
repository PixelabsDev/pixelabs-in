import { createFileRoute } from "@tanstack/react-router";

// TEMPORARY server-side env diagnostic — safe to delete once SSR env
// verification is done. Renders plain SSR text (no JS needed) showing
// whether the server function's runtime environment is populated.
const ENV_KEYS = [
  "SUPABASE_URL",
  "SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_JWKS_URL",
  "TURNSTILE_SECRET",
] as const;

export const Route = createFileRoute("/envcheck")({
  loader: () => {
    const present = ENV_KEYS.filter(
      (k) => typeof process !== "undefined" && !!process.env[k as string],
    );
    return {
      present: present.length,
      total: ENV_KEYS.length,
      list: present.join(","),
    };
  },
  component: EnvCheckPage,
});

function EnvCheckPage() {
  const { present, total, list } = Route.useLoaderData();
  return (
    <div style={{ fontFamily: "monospace", padding: 24 }}>
      <h1>SSR ENV CHECK</h1>
      <p id="result">
        RESULT: {present === total ? "ALL_PRESENT" : "MISSING"} {present}/{total}
      </p>
      <p id="keys">PRESENT_KEYS: {list}</p>
    </div>
  );
}
