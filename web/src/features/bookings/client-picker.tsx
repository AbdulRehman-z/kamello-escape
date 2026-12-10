import { Link } from "@tanstack/react-router";
import { SearchPicker } from "@/components/search-picker";
import type { ClientDto } from "@/features/clients/queries";
import { clientOptionsQuery } from "./queries";

export type ClientOption = Pick<ClientDto, "id" | "name" | "email">;

type ClientPickerProps = {
  initial?: ClientOption;
  error?: string;
};

// A14: search active clients by name or email and choose one. Submits as "clientId".
export function ClientPicker({ initial, error }: ClientPickerProps) {
  return (
    <SearchPicker
      name="clientId"
      label="Client"
      placeholder="Search name or email"
      hint="Type a name or email to find the client."
      loadErrorText="Clients didn't load."
      noMatches={
        <>
          <p className="font-medium text-foreground">No active clients match</p>
          <p>
            Check the spelling, or{" "}
            <Link to="/admin/clients/new" className="underline underline-offset-4">
              add the client first
            </Link>
            .
          </p>
        </>
      }
      search={clientOptionsQuery}
      renderOption={(option) => ({ title: option.name, detail: option.email })}
      initial={initial}
      error={error}
      className="md:col-span-2"
    />
  );
}
