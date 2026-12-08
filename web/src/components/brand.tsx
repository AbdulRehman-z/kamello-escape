import { cn } from "@/lib/utils";

// The KE monogram cropped from the full logo, as a small round mark.
// The background size and offset centre the logo's circle in a 40px disc.
export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "size-10 shrink-0 rounded-full bg-logo-ground bg-[length:86px_82px] bg-[position:-23px_-5px] bg-no-repeat",
        className,
      )}
      style={{ backgroundImage: "url(/logo.jpeg)" }}
    />
  );
}
