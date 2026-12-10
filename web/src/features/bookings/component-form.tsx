import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { CircleAlertIcon } from "lucide-react";
import { useRef, useState } from "react";
import { DatePicker } from "@/components/date-picker";
import { FormAlert } from "@/components/form-alert";
import { RadioChoices } from "@/components/radio-choices";
import { SearchPicker } from "@/components/search-picker";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { supplierCategoryLabel } from "@/features/suppliers/labels";
import { type SupplierCategory, supplierOptionsQuery } from "@/features/suppliers/queries";
import {
  ApiError,
  client,
  type FieldErrors,
  fieldError,
  readJson,
  validationError,
} from "@/lib/api";
import { readText, useFocusFirstInvalid } from "@/lib/form";
import { parseMoney, toMoneyInput } from "@/lib/money";
import { CostWarning, sumCosts } from "./cost-warning";
import {
  type ComponentType,
  componentStatuses,
  componentStatusLabel,
  componentTypeLabel,
  componentTypes,
} from "./labels";
import { type BookingDto, type ComponentDto, componentsQuery, refreshBookings } from "./queries";

const typeOptions = componentTypes.map((value) => ({ value, label: componentTypeLabel[value] }));
// Picking a supplier preselects the type its category usually means. Staff can still change it.
// Tour operators, host agencies and "other" sell many kinds of service, so they choose nothing.
const typeForCategory: Partial<Record<SupplierCategory, ComponentType>> = {
  airline: "flight",
  cruise_line: "cruise",
  hotel: "hotel",
  resort: "hotel",
  transport: "transport",
};

const statusItems = componentStatuses.map((value) => ({
  label: componentStatusLabel(value),
  value,
}));

// What A18 sends. Every problem the browser can see is reported at once, without a request.
function readComponentFields(form: FormData) {
  const supplierId = readText(form, "supplierId");
  const type = componentTypes.find((value) => value === readText(form, "type"));
  const status = componentStatuses.find((value) => value === readText(form, "status"));
  const costText = readText(form, "cost").trim();
  const costMinor = costText ? parseMoney(costText) : null;
  const problems: FieldErrors = {};
  if (!supplierId) problems.supplierId = ["Choose a supplier."];
  if (!type) problems.type = ["Choose a component type."];
  if (!status) problems.status = ["Choose a status."];
  if (!readText(form, "details").trim()) {
    problems.details = ["Describe the service, like the flight route or the room."];
  }
  if (!readText(form, "startDate")) problems.startDate = ["Enter the start date."];
  if (costText && costMinor === null) {
    problems.costMinor = ["Enter an amount like 512.00, or leave it blank."];
  }
  if (!type || !status || Object.keys(problems).length > 0) throw validationError(problems);
  return {
    supplierId,
    type,
    status,
    details: readText(form, "details"),
    reference: readText(form, "reference"),
    startDate: readText(form, "startDate"),
    endDate: readText(form, "endDate") || null,
    costMinor,
  };
}

type ComponentFormProps = { booking: BookingDto; component?: ComponentDto };

// A18 add and edit. Pass `component` to edit it.
export function ComponentForm({ booking, component }: ComponentFormProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const [startDate, setStartDate] = useState(component?.startDate ?? booking.startDate);
  const [endDate, setEndDate] = useState(component?.endDate ?? "");
  const [type, setType] = useState<ComponentType | null>(component?.type ?? null);
  const [costText, setCostText] = useState(
    component && component.costMinor !== null ? toMoneyInput(component.costMinor) : "",
  );
  // The other components' costs plus this one, for the warning. Until the list loads, or while
  // the cost isn't an amount yet, there is nothing to warn about.
  const others = useQuery(componentsQuery(booking.id));
  const thisCost = parseMoney(costText) ?? 0;
  const costAfterSave = others.data
    ? sumCosts(others.data.filter((row) => row.id !== component?.id)) + thisCost
    : 0;

  const mutation = useMutation({
    mutationFn: async (form: FormData) => {
      const fields = readComponentFields(form);
      if (!component) {
        return readJson(
          client.bookings[":id"].components.$post({ param: { id: booking.id }, json: fields }),
        );
      }
      return readJson(
        client.components[":id"].$patch({
          param: { id: component.id },
          json: { ...fields, version: component.version },
        }),
      );
    },
    onSuccess: async () => {
      await refreshBookings(queryClient);
      toast.add({ type: "success", title: component ? "Component saved." : "Component added." });
      navigate({ to: "/admin/bookings/$bookingId/components", params: { bookingId: booking.id } });
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);
  const conflict = mutation.error instanceof ApiError && mutation.error.code === "VERSION_CONFLICT";
  const datesBackwards = Boolean(endDate && endDate < startDate);
  const errors = {
    supplierId: fieldError(mutation.error, "supplierId"),
    type: fieldError(mutation.error, "type"),
    details: fieldError(mutation.error, "details"),
    reference: fieldError(mutation.error, "reference"),
    startDate: fieldError(mutation.error, "startDate"),
    endDate: datesBackwards
      ? "End date can't be before the start date."
      : fieldError(mutation.error, "endDate"),
    status: fieldError(mutation.error, "status"),
    costMinor: fieldError(mutation.error, "costMinor"),
  };

  return (
    <Card className="max-w-3xl">
      <form
        ref={formRef}
        noValidate
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault();
          if (!mutation.isPending) mutation.mutate(new FormData(event.currentTarget));
        }}
      >
        <CardContent className="flex flex-col gap-5">
          {conflict ? (
            <Alert variant="destructive">
              <CircleAlertIcon />
              <AlertTitle>
                Someone else changed this component. Go back to the list to see the latest version.
              </AlertTitle>
            </Alert>
          ) : (
            <FormAlert error={mutation.error} />
          )}
          <FieldGroup className="grid gap-x-6 gap-y-5 md:grid-cols-2">
            <SearchPicker
              name="supplierId"
              label="Supplier"
              placeholder="Search supplier name"
              hint="Type a supplier's name to find it."
              loadErrorText="Suppliers didn't load."
              noMatches={
                <>
                  <p className="font-medium text-foreground">No active suppliers match</p>
                  <p>
                    Check the spelling, or{" "}
                    <Link to="/admin/suppliers" className="underline underline-offset-4">
                      add it under Suppliers
                    </Link>
                    .
                  </p>
                </>
              }
              search={supplierOptionsQuery}
              renderOption={(option) => ({
                title: option.name,
                detail: supplierCategoryLabel[option.category],
              })}
              // A component may keep a supplier that was archived after it was added.
              initial={component?.supplier}
              onPick={(option) => {
                const suggested = typeForCategory[option.category];
                if (suggested) setType(suggested);
              }}
              error={errors.supplierId}
              className="md:col-span-2"
            />
            <RadioChoices
              legend="Type"
              name="type"
              options={typeOptions}
              value={type}
              onChange={setType}
              error={errors.type}
              className="md:col-span-2"
            />
            <Field data-invalid={Boolean(errors.details)} className="md:col-span-2">
              <FieldLabel htmlFor="details">Service details</FieldLabel>
              <Textarea
                id="details"
                name="details"
                maxLength={500}
                defaultValue={component?.details}
                aria-invalid={Boolean(errors.details)}
              />
              {errors.details ? (
                <FieldError>{errors.details}</FieldError>
              ) : (
                <FieldDescription>
                  For example: Nassau (NAS) to Fort Lauderdale (FLL), 2 adults.
                </FieldDescription>
              )}
            </Field>
            <Field data-invalid={Boolean(errors.reference)}>
              <FieldLabel htmlFor="reference">Confirmation number</FieldLabel>
              <Input
                id="reference"
                name="reference"
                autoComplete="off"
                maxLength={100}
                defaultValue={component?.reference ?? ""}
                aria-invalid={Boolean(errors.reference)}
              />
              {errors.reference ? (
                <FieldError>{errors.reference}</FieldError>
              ) : (
                <FieldDescription>
                  From the supplier's confirmation email, like an airline PNR.
                </FieldDescription>
              )}
            </Field>
            <Field data-invalid={Boolean(errors.status)}>
              <FieldLabel htmlFor="status">Status</FieldLabel>
              <Select
                name="status"
                items={statusItems}
                defaultValue={component?.status ?? "pending"}
              >
                <SelectTrigger id="status" className="w-full" aria-invalid={Boolean(errors.status)}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {statusItems.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              {errors.status ? (
                <FieldError>{errors.status}</FieldError>
              ) : (
                <FieldDescription>Set by staff. It doesn't contact the supplier.</FieldDescription>
              )}
            </Field>
            <Field data-invalid={Boolean(errors.startDate)}>
              <FieldLabel htmlFor="startDate">Start date</FieldLabel>
              <DatePicker
                id="startDate"
                name="startDate"
                value={startDate}
                onChange={setStartDate}
                aria-invalid={Boolean(errors.startDate)}
              />
              <FieldError>{errors.startDate}</FieldError>
            </Field>
            <Field data-invalid={Boolean(errors.endDate)}>
              <FieldLabel htmlFor="endDate">End date</FieldLabel>
              <DatePicker
                id="endDate"
                name="endDate"
                min={startDate || undefined}
                value={endDate}
                onChange={setEndDate}
                aria-invalid={Boolean(errors.endDate)}
              />
              {errors.endDate ? (
                <FieldError>{errors.endDate}</FieldError>
              ) : (
                <FieldDescription>
                  Leave blank for a one-day service, like a flight.
                </FieldDescription>
              )}
            </Field>
            <Field data-invalid={Boolean(errors.costMinor)}>
              <FieldLabel htmlFor="cost">Supplier cost</FieldLabel>
              <InputGroup>
                <InputGroupAddon>
                  <InputGroupText>{booking.currency}</InputGroupText>
                </InputGroupAddon>
                <InputGroupInput
                  id="cost"
                  name="cost"
                  inputMode="decimal"
                  autoComplete="off"
                  value={costText}
                  onChange={(event) => setCostText(event.target.value)}
                  aria-invalid={Boolean(errors.costMinor)}
                />
              </InputGroup>
              {errors.costMinor ? (
                <FieldError>{errors.costMinor}</FieldError>
              ) : (
                <FieldDescription>Optional. Internal only; clients never see it.</FieldDescription>
              )}
            </Field>
          </FieldGroup>
          <CostWarning
            costMinor={costAfterSave}
            totalMinor={booking.totalMinor}
            currency={booking.currency}
          />
        </CardContent>
        <CardFooter className="justify-end gap-2 border-t">
          <Link
            to="/admin/bookings/$bookingId/components"
            params={{ bookingId: booking.id }}
            className={buttonVariants({ variant: "ghost" })}
          >
            Cancel
          </Link>
          <Button type="submit" disabled={mutation.isPending}>
            {mutation.isPending && <Spinner data-icon="inline-start" />}
            {mutation.isPending ? "Saving…" : "Save component"}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
