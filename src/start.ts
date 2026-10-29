import { createStart, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";
import { makeReference } from "./lib/error-cause";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";

const errorMiddleware = createMiddleware().server(async ({ request, next }) => {
  const url = new URL(request.url);
  const isServerFunctionRequest = request.headers.get("x-tsr-serverFn") === "true";

  if (url.pathname.startsWith("/lovable/") || url.pathname === "/email/unsubscribe") {
    return next();
  }
  try {
    return await next();
  } catch (error) {
    // Server-function callers expect TanStack's serialized RPC error response.
    // Returning the normal HTML error page here makes the client parse HTML as
    // RPC data and produces the misleading "Invariant failed" error.
    if (isServerFunctionRequest) {
      throw error;
    }
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    const reference = makeReference();
    console.error(`[${reference}] ssr failure`, error);
    return new Response(renderErrorPage({ reference }), {
      status: 500,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
      },
    });
  }
});

export const startInstance = createStart(() => ({
  functionMiddleware: [attachSupabaseAuth],
  requestMiddleware: [errorMiddleware],
}));
