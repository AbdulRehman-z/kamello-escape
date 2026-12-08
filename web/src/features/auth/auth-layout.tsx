import type { ReactNode } from "react";
import type { Audience } from "./audience";

const footnote: Record<Audience, string> = {
  staff: "Staff access only. Sessions end after 7 days without activity.",
  client: "Your trips, documents and payments in one place.",
};

// Logo panel beside the form on wide screens, a short logo band above it on phones.
export function AuthLayout({ audience, children }: { audience: Audience; children: ReactNode }) {
  return (
    <div className="grid min-h-svh grid-rows-[auto_1fr] md:grid-cols-2 md:grid-rows-1">
      <div className="flex flex-col justify-between gap-6 bg-logo-ground p-6 md:p-10">
        <img
          src="/logo.jpeg"
          alt="Ka'Mello Escapes. Curated journeys, elevated experiences."
          className="mx-auto w-40 md:my-auto md:w-[min(420px,80%)]"
        />
        <p className="hidden text-xs text-sidebar-muted-foreground md:block">
          {footnote[audience]}
        </p>
      </div>
      <main className="flex items-start justify-center px-6 py-10 md:items-center">
        <div className="flex w-full max-w-[400px] flex-col gap-6">{children}</div>
      </main>
    </div>
  );
}

export function AuthHeading({ title, lead }: { title: string; lead: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h1 className="text-3xl leading-tight font-semibold tracking-tight">{title}</h1>
      <p className="text-base text-muted-foreground">{lead}</p>
    </div>
  );
}
