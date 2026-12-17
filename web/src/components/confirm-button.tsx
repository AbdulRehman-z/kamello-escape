import { useMutation } from "@tanstack/react-query";
import { type ComponentProps, type ReactNode, useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";

type ButtonProps = ComponentProps<typeof Button>;

type ConfirmButtonProps = {
  children: ReactNode;
  // For a button whose text alone doesn't say what it acts on, like "Remove" in a list.
  label?: string;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  title: string;
  description: ReactNode;
  confirm: string;
  destructive?: boolean;
  // Runs on confirm. The dialog closes when it finishes; a failure stays open behind a toast.
  action: () => Promise<unknown>;
  // Reloads what the action changed. It runs after a failure too: someone else may have changed
  // the record, and trying again with the old version would fail forever.
  refresh: () => Promise<unknown>;
  failure: string;
};

// A button that asks before it acts.
export function ConfirmButton({
  children,
  label,
  variant = "outline",
  size,
  title,
  description,
  confirm,
  destructive = false,
  action,
  refresh,
  failure,
}: ConfirmButtonProps) {
  const [open, setOpen] = useState(false);
  // TanStack Query sets isPending on a later tick, so a fast second click would still see false.
  const running = useRef(false);
  const mutation = useMutation({
    mutationFn: async () => {
      try {
        await action();
      } finally {
        await refresh();
      }
    },
    onSuccess: () => setOpen(false),
    onError: (error) => toast.add({ type: "error", title: failure, description: error.message }),
    onSettled: () => {
      running.current = false;
    },
  });
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={<Button variant={variant} size={size} aria-label={label} />}>
        {children}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="break-words">{title}</AlertDialogTitle>
          <AlertDialogDescription render={<div className="flex flex-col gap-2" />}>
            {description}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Go back</AlertDialogCancel>
          <Button
            variant={destructive ? "destructive" : "default"}
            disabled={mutation.isPending}
            onClick={() => {
              if (running.current) return;
              running.current = true;
              mutation.mutate();
            }}
          >
            {mutation.isPending && <Spinner data-icon="inline-start" />}
            {confirm}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
