import { useState } from "react";
import { RadioChoices } from "@/components/radio-choices";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { Textarea } from "@/components/ui/textarea";
import { type FieldErrors, fieldError, validationError } from "@/lib/api";
import { readText } from "@/lib/form";
import { parseMoney, toMoneyInput } from "@/lib/money";
import { bookingTypeLabel, bookingTypes } from "./labels";
import type { BookingDto } from "./queries";

const typeOptions = bookingTypes.map((value) => ({ value, label: bookingTypeLabel[value] }));

// What the create (A14) and edit (A16) forms send. Problems the browser can see (an amount it
// can't read, a blank passenger count, no type) stop here without a request.
// Every problem the browser can see is reported at once, so a person fixes the form in one pass.
// `problems` lets the caller add checks for its own fields, like the create form's client.
export function readBookingFields(form: FormData, problems: FieldErrors = {}) {
  const totalText = readText(form, "total");
  const totalMinor = parseMoney(totalText);
  const passengerText = readText(form, "passengerCount").trim();
  const required = {
    title: "Enter the trip title.",
    destination: "Enter the destination.",
    startDate: "Enter the start date.",
    endDate: "Enter the end date.",
  };
  for (const [name, message] of Object.entries(required)) {
    if (!readText(form, name).trim()) problems[name] = [message];
  }
  if (totalMinor === null) {
    problems.totalMinor = [
      totalText.trim() ? "Enter an amount like 4,980.00." : "Enter the booking total.",
    ];
  }
  if (!passengerText) problems.passengerCount = ["Enter the number of passengers."];
  const typeText = readText(form, "type");
  const type = bookingTypes.find((value) => value === typeText);
  if (!type) problems.type = ["Choose a booking type."];
  if (totalMinor === null || !type || Object.keys(problems).length > 0) {
    throw validationError(problems);
  }
  return {
    title: readText(form, "title"),
    destination: readText(form, "destination"),
    type,
    startDate: readText(form, "startDate"),
    endDate: readText(form, "endDate"),
    passengerCount: Number(passengerText),
    totalMinor,
    notes: readText(form, "notes"),
  };
}

type BookingFieldsProps = {
  defaults?: BookingDto;
  error: unknown;
  // Lets the edit form notice a changed total and ask for a reason.
  onTotalChange?: (text: string) => void;
};

export function BookingFields({ defaults, error, onTotalChange }: BookingFieldsProps) {
  const [startDate, setStartDate] = useState(defaults?.startDate ?? "");
  const [endDate, setEndDate] = useState(defaults?.endDate ?? "");
  const datesBackwards = Boolean(startDate && endDate && endDate < startDate);
  const errors = {
    title: fieldError(error, "title"),
    destination: fieldError(error, "destination"),
    type: fieldError(error, "type"),
    startDate: fieldError(error, "startDate"),
    endDate: datesBackwards
      ? "End date can't be before the start date."
      : fieldError(error, "endDate"),
    passengerCount: fieldError(error, "passengerCount"),
    totalMinor: fieldError(error, "totalMinor"),
    notes: fieldError(error, "notes"),
  };
  return (
    <>
      <Field data-invalid={Boolean(errors.title)}>
        <FieldLabel htmlFor="title">Trip title</FieldLabel>
        <Input
          id="title"
          name="title"
          autoComplete="off"
          maxLength={200}
          defaultValue={defaults?.title}
          aria-invalid={Boolean(errors.title)}
        />
        {errors.title ? (
          <FieldError>{errors.title}</FieldError>
        ) : (
          <FieldDescription>Clients will see this title in their portal.</FieldDescription>
        )}
      </Field>
      <Field data-invalid={Boolean(errors.destination)}>
        <FieldLabel htmlFor="destination">Destination</FieldLabel>
        <Input
          id="destination"
          name="destination"
          autoComplete="off"
          maxLength={200}
          defaultValue={defaults?.destination}
          aria-invalid={Boolean(errors.destination)}
        />
        <FieldError>{errors.destination}</FieldError>
      </Field>
      <RadioChoices
        legend="Type"
        name="type"
        options={typeOptions}
        defaultValue={defaults?.type}
        error={errors.type}
        className="md:col-span-2"
      />
      <Field data-invalid={Boolean(errors.passengerCount)}>
        <FieldLabel htmlFor="passengerCount">Passengers</FieldLabel>
        <Input
          id="passengerCount"
          name="passengerCount"
          type="number"
          inputMode="numeric"
          min={1}
          max={999}
          defaultValue={defaults?.passengerCount}
          aria-invalid={Boolean(errors.passengerCount)}
        />
        <FieldError>{errors.passengerCount}</FieldError>
      </Field>
      <Field data-invalid={Boolean(errors.startDate)}>
        <FieldLabel htmlFor="startDate">Start date</FieldLabel>
        <Input
          id="startDate"
          name="startDate"
          type="date"
          value={startDate}
          onChange={(event) => setStartDate(event.target.value)}
          aria-invalid={Boolean(errors.startDate)}
        />
        <FieldError>{errors.startDate}</FieldError>
      </Field>
      <Field data-invalid={Boolean(errors.endDate)}>
        <FieldLabel htmlFor="endDate">End date</FieldLabel>
        <Input
          id="endDate"
          name="endDate"
          type="date"
          min={startDate || undefined}
          value={endDate}
          onChange={(event) => setEndDate(event.target.value)}
          aria-invalid={Boolean(errors.endDate)}
        />
        <FieldError>{errors.endDate}</FieldError>
      </Field>
      <Field data-invalid={Boolean(errors.totalMinor)}>
        <FieldLabel htmlFor="total">Booking total</FieldLabel>
        <InputGroup>
          <InputGroupAddon>
            <InputGroupText>USD</InputGroupText>
          </InputGroupAddon>
          <InputGroupInput
            id="total"
            name="total"
            inputMode="decimal"
            autoComplete="off"
            placeholder="4,980.00"
            defaultValue={defaults ? toMoneyInput(defaults.totalMinor) : undefined}
            onChange={(event) => onTotalChange?.(event.target.value)}
            aria-invalid={Boolean(errors.totalMinor)}
          />
        </InputGroup>
        {errors.totalMinor ? (
          <FieldError>{errors.totalMinor}</FieldError>
        ) : (
          <FieldDescription>What the client pays in total.</FieldDescription>
        )}
      </Field>
      <Field data-invalid={Boolean(errors.notes)} className="md:col-span-2">
        <FieldLabel htmlFor="notes">Internal notes</FieldLabel>
        <Textarea
          id="notes"
          name="notes"
          maxLength={2000}
          defaultValue={defaults?.notes ?? ""}
          aria-invalid={Boolean(errors.notes)}
        />
        {errors.notes ? (
          <FieldError>{errors.notes}</FieldError>
        ) : (
          <FieldDescription>Staff only. Clients never see these notes.</FieldDescription>
        )}
      </Field>
    </>
  );
}
