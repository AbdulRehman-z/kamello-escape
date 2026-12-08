import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { toast } from "@/components/ui/toast";
import { ApiError, isGone } from "./api";
import { sessionQuery } from "./auth";

// Our API answers 401 UNAUTHENTICATED when a session has expired or was revoked.
// (Better Auth's 401 for a wrong password has a different code and is not a session end.)
export const isSessionEnd = (error: unknown) =>
  error instanceof ApiError && error.code === "UNAUTHENTICATED";

// Client errors (4xx) will fail the same way again. Network and server errors may not.
export const shouldRetry = (failureCount: number, error: unknown) => {
  const isClientError = error instanceof ApiError && error.status >= 400 && error.status < 500;
  return !isClientError && failureCount < 2;
};

export function createQueryClient(onSessionEnd: () => void) {
  const queryClient: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        handle(error);
        // Pages keep showing what loaded before, so say the refresh failed. One shared id keeps
        // several failed requests from stacking several toasts.
        const keptOnScreen = query.state.data !== undefined && !isGone(error);
        if (keptOnScreen && !isSessionEnd(error)) {
          toast.add({
            id: "refresh-failed",
            type: "error",
            title: "The latest changes didn't load",
            description: "You're seeing what loaded before. It tries again when you come back.",
          });
        }
      },
    }),
    mutationCache: new MutationCache({ onError: handle }),
    defaultOptions: { queries: { retry: shouldRetry } },
  });
  function handle(error: unknown) {
    if (!isSessionEnd(error)) return;
    queryClient.setQueryData(sessionQuery.queryKey, null);
    onSessionEnd();
  }
  return queryClient;
}
