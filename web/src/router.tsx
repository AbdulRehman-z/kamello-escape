import { createRouter, type RouterHistory } from "@tanstack/react-router";
import { createQueryClient } from "@/lib/query-client";
import { routeTree } from "./routeTree.gen";

// Builds the app's router and its query cache. main.tsx uses the browser's address bar;
// tests pass an in-memory history.
export function createAppRouter(history?: RouterHistory) {
  // When any request finds the session gone, send staff to A04 and clients back to sign-in,
  // remembering the page so signing in again returns to it.
  const queryClient = createQueryClient(() => {
    const { pathname, href } = router.state.location;
    // Several requests can fail together; only the first one, from the page itself, counts.
    if (pathname === "/admin/session-ended" || pathname === "/login") return;
    if (pathname.startsWith("/admin")) {
      router.navigate({ to: "/admin/session-ended", search: { redirect: href } });
    } else {
      router.navigate({ to: "/login", search: { notice: "session-ended", redirect: href } });
    }
  });
  const router = createRouter({
    routeTree,
    history,
    context: { queryClient },
    defaultPreload: "intent",
    // Page changes cross-fade through the browser's view transitions (styles.css). Filters and
    // search change only the query string, often per keystroke, so they skip it.
    defaultViewTransition: { types: ({ pathChanged }) => (pathChanged ? ["page"] : false) },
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
