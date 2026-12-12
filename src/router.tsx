import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: 60_000 } },
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreload: "intent",
    defaultPreloadStaleTime: 15_000,
  });

  // Dehydrate/rehydrate the query cache across SSR so the first client render
  // matches the server HTML (no hydration mismatch, no refetch flash).
  setupRouterSsrQueryIntegration({ router, queryClient });

  return router;
};
