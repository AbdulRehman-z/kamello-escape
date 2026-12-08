import { createRouter, type RouterHistory } from "@tanstack/react-router";
import { createQueryClient } from "@/lib/query-client";
import { routeTree } from "./routeTree.gen";

// Builds the app's router and its query cache. main.tsx uses the browser's address bar;
// tests pass an in-memory history.
export function createAppRouter(history?: RouterHistory) {
  // When any request finds the session gone, send staff to A04 and clients back to sign-in.
  const queryClient = createQueryClient(() => {
    const onAdmin = router.state.location.pathname.startsWith("/admin");
    if (onAdmin) router.navigate({ to: "/admin/session-ended" });
    else router.navigate({ to: "/login", search: { notice: "session-ended" } });
  });
  const router = createRouter({
    routeTree,
    history,
    context: { queryClient },
    defaultPreload: "intent",
    scrollRestoration: true,
  });
  return router;
}

export type AppRouter = ReturnType<typeof createAppRouter>;

// TanStack Router learns the app's routes through this declaration, which makes every
// <Link to> and navigate() call type-checked. TypeScript only allows extending a library's
// types with an interface, so this is the one place the project uses one (see AGENTS.md).
declare module "@tanstack/react-router" {
  // biome-ignore lint/style/useConsistentTypeDefinitions: module augmentation requires an interface.
  interface Register {
    router: AppRouter;
  }
}
