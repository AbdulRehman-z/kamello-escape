import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { PlusIcon } from "lucide-react";
import { useRef, useState } from "react";
import { ConflictNotice, plainValue } from "@/components/conflict-notice";
import { FormAlert } from "@/components/form-alert";
import { RadioChoices } from "@/components/radio-choices";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { ApiError, client, fieldError, readJson } from "@/lib/api";
import { type ConflictMerge, useConflictMerge } from "@/lib/conflict";
import { readText, requireValues, useFocusFirstInvalid } from "@/lib/form";
import { formatCalendarDate } from "@/lib/format";
import { driverStatusLabel } from "./labels";
import { refreshTransport } from "./queries";
import type { DriverDto, DriverStatus } from "./trip-queries";

const statusOptions = [
  { value: "active", label: driverStatusLabel.active },
  { value: "inactive", label: driverStatusLabel.inactive },
] as const satisfies readonly { value: DriverStatus; label: string }[];

function readDriverFields(form: FormData) {
  const fields = {
    name: readText(form, "name"),
    phone: readText(form, "phone"),
    vehicle: readText(form, "vehicle"),
    plate: readText(form, "plate"),
  };
  requireValues(fields, {
    name: "Enter the driver's name.",
    phone: "Enter the driver's phone number.",
  });
  return fields;
}

const readStatus = (form: FormData): DriverStatus =>
  readText(form, "status") === "inactive" ? "inactive" : "active";

// A33 add and edit. Pass `driver` to edit them.
export function DriverDialog({ driver }: { driver?: DriverDto }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {driver ? (
        <DialogTrigger
          render={<Button variant="ghost" size="sm" aria-label={`Edit ${driver.name}`} />}
        >
          Edit
        </DialogTrigger>
      ) : (
        <DialogTrigger render={<Button />}>
          <PlusIcon data-icon="inline-start" />
          Add driver
        </DialogTrigger>
      )}
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 p-0 sm:max-w-lg">
        {open &&
          (driver ? (
            <EditDriver driver={driver} onDone={() => setOpen(false)} />
          ) : (
            <DriverForm onDone={() => setOpen(false)} />
          ))}
      </DialogContent>
    </Dialog>
  );
}

// Keeps what was typed when a save loses the race, as the supplier dialog does.
function EditDriver({ driver, onDone }: { driver: DriverDto; onDone: () => void }) {
  const merge = useConflictMerge(driver);
  return <DriverForm key={driver.version} driver={driver} merge={merge} onDone={onDone} />;
}

const fieldLabels = {
  name: "Full name",
  phone: "Phone",
  vehicle: "Vehicle",
  plate: "Plate",
  status: "Status",
};

type DriverFormProps = {
  driver?: DriverDto;
  merge?: ConflictMerge<DriverDto>;
  onDone: () => void;
};

function DriverForm({ driver, merge, onDone }: DriverFormProps) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  // TanStack Query sets isPending on a later tick, so a fast second click would still see false.
  const saving = useRef(false);
  const defaults = merge?.defaults ?? driver;
  const mutation = useMutation({
    mutationFn: async (form: FormData) => {
      const fields = readDriverFields(form);
      if (!driver) return (await readJson(client.drivers.$post({ json: fields }))).data;
      return (
        await readJson(
          client.drivers[":id"].$patch({
            param: { id: driver.id },
            json: { ...fields, status: readStatus(form), version: driver.version },
          }),
        )
      ).data;
    },
    onSuccess: async (saved) => {
      await refreshTransport(queryClient);
      toast.add({
        type: "success",
        title: driver ? "Driver saved." : `${saved.name} added. You can assign them legs now.`,
      });
      onDone();
    },
    onError: (error, form) => {
      if (error instanceof ApiError && error.code === "VERSION_CONFLICT") {
        merge?.keepMine({ ...readDriverFields(form), status: readStatus(form) });
      }
    },
    onSettled: () => {
      saving.current = false;
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);
  const error = (name: string) => fieldError(mutation.error, name);

  return (
    <form
      ref={formRef}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving.current) return;
        saving.current = true;
        mutation.mutate(new FormData(event.currentTarget));
      }}
    >
      <DialogHeader className="p-6 pr-14">
        <DialogTitle>{driver ? `Edit ${driver.name}` : "Add a driver"}</DialogTitle>
        <DialogDescription>
          Drivers are internal records for assigning legs. They don't get a login.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-5 overflow-y-auto px-6 pb-6">
        {driver && merge?.changes && (
          <ConflictNotice
            changes={merge.changes}
            theirs={driver}
            labels={fieldLabels}
            format={(field, value) =>
              field === "status" && (value === "active" || value === "inactive")
                ? driverStatusLabel[value]
                : plainValue(value)
            }
          />
        )}
        <FormAlert
          error={mutation.error}
          conflict={{ subject: "driver", onReload: () => refreshTransport(queryClient) }}
        />
        {driver?.nextLegOn &&
          mutation.error instanceof ApiError &&
          mutation.error.code === "DRIVER_HAS_LEGS" && (
            <Link
              to="/admin/transport/assignment"
              search={{ date: driver.nextLegOn }}
              className="w-fit font-medium underline underline-offset-4"
            >
              Open {formatCalendarDate(driver.nextLegOn)} in Assignment
            </Link>
          )}
        <Field data-invalid={Boolean(error("name"))}>
          <FieldLabel htmlFor="driver-name">Full name</FieldLabel>
          <Input
            id="driver-name"
            name="name"
            autoComplete="off"
            maxLength={200}
            defaultValue={defaults?.name}
            aria-invalid={Boolean(error("name"))}
          />
          <FieldError>{error("name")}</FieldError>
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field data-invalid={Boolean(error("phone"))}>
            <FieldLabel htmlFor="driver-phone">Phone</FieldLabel>
            <Input
              id="driver-phone"
              name="phone"
              type="tel"
              autoComplete="off"
              maxLength={40}
              defaultValue={defaults?.phone}
              aria-invalid={Boolean(error("phone"))}
            />
            {error("phone") ? (
              <FieldError>{error("phone")}</FieldError>
            ) : (
              <FieldDescription>Include the country code.</FieldDescription>
            )}
          </Field>
          <Field data-invalid={Boolean(error("plate"))}>
            <FieldLabel htmlFor="driver-plate">Plate</FieldLabel>
            <Input
              id="driver-plate"
              name="plate"
              autoComplete="off"
              maxLength={20}
              defaultValue={defaults?.plate ?? ""}
              aria-invalid={Boolean(error("plate"))}
            />
            {error("plate") ? (
              <FieldError>{error("plate")}</FieldError>
            ) : (
              <FieldDescription>Optional.</FieldDescription>
            )}
          </Field>
        </div>
        <Field data-invalid={Boolean(error("vehicle"))}>
          <FieldLabel htmlFor="driver-vehicle">Vehicle</FieldLabel>
          <Input
            id="driver-vehicle"
            name="vehicle"
            autoComplete="off"
            maxLength={200}
            defaultValue={defaults?.vehicle ?? ""}
            aria-invalid={Boolean(error("vehicle"))}
          />
          {error("vehicle") ? (
            <FieldError>{error("vehicle")}</FieldError>
          ) : (
            <FieldDescription>Optional. Make, model and seats.</FieldDescription>
          )}
        </Field>
        {driver && (
          <div className="flex flex-col gap-2">
            <RadioChoices
              legend="Status"
              name="status"
              options={statusOptions}
              defaultValue={defaults?.status}
              error={error("status")}
            />
            <p className="text-sm text-muted-foreground">
              Inactive drivers can't be assigned new legs.
            </p>
          </div>
        )}
      </div>
      <DialogFooter className="border-t px-6 py-4">
        <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending && <Spinner data-icon="inline-start" />}
          {driver ? "Save driver" : "Add driver"}
        </Button>
      </DialogFooter>
    </form>
  );
}
