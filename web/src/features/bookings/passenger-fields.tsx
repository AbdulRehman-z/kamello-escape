import { DatePicker } from "@/components/date-picker";
import { RadioChoices } from "@/components/radio-choices";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { fieldError, validationError } from "@/lib/api";
import { readText } from "@/lib/form";
import { passengerTypeLabel, passengerTypes } from "./labels";
import type { PassengerDto } from "./queries";

const typeOptions = passengerTypes.map((value) => ({ value, label: passengerTypeLabel[value] }));

// What the add form and the edit panel send: nothing more than A19 needs.
export function readPassengerFields(form: FormData, isLead: boolean) {
  const typeText = readText(form, "type");
  const type = passengerTypes.find((value) => value === typeText);
  if (!type) throw validationError({ type: ["Choose adult, child or infant."] });
  return {
    fullName: readText(form, "fullName"),
    type,
    dateOfBirth: readText(form, "dateOfBirth") || null,
    isLead,
  };
}

type PassengerFieldsProps = {
  // The add form and the edit panel can be on screen together; ids must not clash.
  idPrefix: string;
  defaults?: PassengerDto;
  error: unknown;
  isLead: boolean;
  onLeadChange: (isLead: boolean) => void;
};

export function PassengerFields({
  idPrefix,
  defaults,
  error,
  isLead,
  onLeadChange,
}: PassengerFieldsProps) {
  const errors = {
    fullName: fieldError(error, "fullName"),
    type: fieldError(error, "type"),
    dateOfBirth: fieldError(error, "dateOfBirth"),
  };
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <Field data-invalid={Boolean(errors.fullName)}>
        <FieldLabel htmlFor={`${idPrefix}-fullName`}>Full name as on passport</FieldLabel>
        <Input
          id={`${idPrefix}-fullName`}
          name="fullName"
          autoComplete="off"
          maxLength={200}
          defaultValue={defaults?.fullName}
          aria-invalid={Boolean(errors.fullName)}
        />
        <FieldError>{errors.fullName}</FieldError>
      </Field>
      <Field data-invalid={Boolean(errors.dateOfBirth)}>
        <FieldLabel htmlFor={`${idPrefix}-dateOfBirth`}>Date of birth</FieldLabel>
        <DatePicker
          id={`${idPrefix}-dateOfBirth`}
          name="dateOfBirth"
          max={today}
          defaultValue={defaults?.dateOfBirth ?? ""}
          aria-invalid={Boolean(errors.dateOfBirth)}
        />
        {errors.dateOfBirth ? (
          <FieldError>{errors.dateOfBirth}</FieldError>
        ) : (
          <FieldDescription>
            Optional. Usually needed only for children and infants.
          </FieldDescription>
        )}
      </Field>
      <RadioChoices
        legend="Type"
        name="type"
        options={typeOptions}
        defaultValue={defaults?.type ?? "adult"}
        error={errors.type}
        className="md:col-span-2"
      />
      <Field orientation="horizontal" className="md:col-span-2">
        <Checkbox
          id={`${idPrefix}-isLead`}
          checked={isLead}
          onCheckedChange={(checked) => onLeadChange(checked)}
          aria-describedby={`${idPrefix}-isLead-description`}
        />
        <FieldContent>
          <FieldLabel htmlFor={`${idPrefix}-isLead`}>Lead traveller</FieldLabel>
          <FieldDescription id={`${idPrefix}-isLead-description`}>
            The main contact for this trip. Suppliers usually put the reservation in their name.
            Only one passenger can be the lead, so choosing someone new moves it to them.
          </FieldDescription>
        </FieldContent>
      </Field>
    </>
  );
}
