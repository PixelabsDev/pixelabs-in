// Only the production project's Auth endpoints go through the Worker.
const projectOrigin = "https://jydvotfwvhealwwceiel.supabase.co";
const proxyOrigin = "https://auth.pixelabs.in";

export function authProxyUrl(url: string): string {
  return url.startsWith(projectOrigin + "/auth/v1/")
    ? proxyOrigin + url.slice(projectOrigin.length)
    : url;
}
