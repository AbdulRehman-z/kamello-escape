import { CopyIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";

export function CopyButton({
  text,
  label,
  copiedMessage,
}: {
  text: string;
  label: string;
  copiedMessage: string;
}) {
  const copy = () =>
    navigator.clipboard.writeText(text).then(
      () => toast.add({ type: "success", title: copiedMessage }),
      () =>
        toast.add({
          type: "error",
          title: "Couldn't copy",
          description: "Select the text and copy it yourself.",
        }),
    );
  return (
    <Button variant="outline" size="sm" onClick={copy}>
      <CopyIcon data-icon="inline-start" />
      {label}
    </Button>
  );
}
