import { useMutation } from "@tanstack/react-query";
import { DownloadIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { type CommissionFilters, downloadCommissionExport } from "./queries";

// A25 and A27: the records behind the page's current filters, as an Excel-compatible CSV.
export function ExportButton({ filters }: { filters: CommissionFilters }) {
  const download = useMutation({
    mutationFn: () => downloadCommissionExport(filters),
    onError: (error) =>
      toast.add({
        type: "error",
        title: "The export didn't download",
        description: error.message,
      }),
  });
  return (
    <Button variant="outline" disabled={download.isPending} onClick={() => download.mutate()}>
      {download.isPending ? (
        <Spinner data-icon="inline-start" />
      ) : (
        <DownloadIcon data-icon="inline-start" />
      )}
      Export
    </Button>
  );
}
