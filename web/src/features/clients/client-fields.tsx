import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { fieldError } from "@/lib/api";
import { readText } from "@/lib/form";
import type { ClientDto } from "./queries";

// What the create (A09) and edit (A11) forms send.
export function readClientFields(form: FormData) {
  return {
    name: readText(form, "name"),
    email: readText(form, "email"),
    phone: readText(form, "phone"),
    address: readText(form, "address"),
  };
}

type ClientFieldsProps = {
  defaults?: Pick<ClientDto, "name" | "email" | "phone" | "address">;
  emailHint: string;
  error: unknown;
};

// Name, email, phone and address, with the API's field errors under each one.
export function ClientFields({ defaults, emailHint, error }: ClientFieldsProps) {
  const errors = {
    name: fieldError(error, "name"),
    email: fieldError(error, "email"),
    phone: fieldError(error, "phone"),
    address: fieldError(error, "address"),
  };
  return (
    <>
      <Field data-invalid={Boolean(errors.name)} className="md:col-span-2">
        <FieldLabel htmlFor="name">Full name</FieldLabel>
        <Input
          id="name"
          name="name"
          autoComplete="off"
          maxLength={200}
          defaultValue={defaults?.name}
          aria-invalid={Boolean(errors.name)}
        />
        <FieldError>{errors.name}</FieldError>
      </Field>
      <Field data-invalid={Boolean(errors.email)}>
        <FieldLabel htmlFor="email">Email</FieldLabel>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="off"
          defaultValue={defaults?.email}
          aria-invalid={Boolean(errors.email)}
        />
        {errors.email ? (
          <FieldError>{errors.email}</FieldError>
        ) : (
          <FieldDescription>{emailHint}</FieldDescription>
        )}
      </Field>
      <Field data-invalid={Boolean(errors.phone)}>
        <FieldLabel htmlFor="phone">Phone</FieldLabel>
        <Input
          id="phone"
          name="phone"
          type="tel"
          autoComplete="off"
          maxLength={20}
          defaultValue={defaults?.phone ?? ""}
          aria-invalid={Boolean(errors.phone)}
        />
        {errors.phone ? (
          <FieldError>{errors.phone}</FieldError>
        ) : (
          <FieldDescription>
            Include the country code, for example{" "}
            <span className="whitespace-nowrap">+1 242 555 0142</span>.
          </FieldDescription>
        )}
      </Field>
      <Field data-invalid={Boolean(errors.address)} className="md:col-span-2">
        <FieldLabel htmlFor="address">Address</FieldLabel>
        <Input
          id="address"
          name="address"
          autoComplete="off"
          maxLength={500}
          defaultValue={defaults?.address ?? ""}
          aria-invalid={Boolean(errors.address)}
        />
        {errors.address ? (
          <FieldError>{errors.address}</FieldError>
        ) : (
          <FieldDescription>Optional.</FieldDescription>
        )}
      </Field>
    </>
  );
}
