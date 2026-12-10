import type { ReactNode } from "react";
import { BrandMark } from "@/components/brand";

// C22 and C23: public pages for guests, who have no account. The brand and what the page is for.
export function GuestLayout({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-h-svh">
      <header className="border-b bg-card">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-4 px-4 md:px-8">
          <span className="flex items-center gap-3 font-semibold">
            <BrandMark />
            Ka'Mello Escapes
          </span>
          <span className="text-sm text-muted-foreground">{label}</span>
        </div>
      </header>
      <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-10 md:px-8">{children}</main>
    </div>
  );
}
