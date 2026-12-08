import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "@/components/ui/toast";
import { signOut } from "@/lib/auth";
import { type Audience, authPaths } from "./audience";

export function useSignOut(audience: Audience) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: signOut,
    onSuccess: () => {
      // Drop every cached record, so nothing from this account stays in memory.
      queryClient.clear();
      navigate({ to: authPaths[audience].signIn, replace: true });
    },
    onError: () =>
      toast.add({
        type: "error",
        title: "We couldn't sign you out",
        description: "Check your connection and try again.",
      }),
  });
}
