import { useMutation, useQueryClient } from "@tanstack/react-query";
import { PencilIcon, PlusIcon } from "lucide-react";
import { useRef, useState } from "react";
import { ConflictNotice, plainValue } from "@/components/conflict-notice";
import { FormAlert } from "@/components/form-alert";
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
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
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
import {
  ApiError,
  client,
  type FieldErrors,
  fieldError,
  readJson,
  validationError,
} from "@/lib/api";
import { type ConflictMerge, useConflictMerge } from "@/lib/conflict";
import { readText, useFocusFirstInvalid } from "@/lib/form";
import { supplierCategories, supplierCategoryLabel } from "./labels";
import { refreshSuppliers, type SupplierDto } from "./queries";

const categoryItems = [
  { label: "Choose a category", value: null },
  ...supplierCategories.map((value) => ({ label: supplierCategoryLabel[value], value })),
];

// The browser can't send a supplier without a category, so it checks the required fields itself
// and reports them together, without a request.
function readSupplierFields(form: FormData) {
  const categoryText = readText(form, "category");
  const category = supplierCategories.find((value) => value === categoryText);
  const problems: FieldErrors = {};
  if (!readText(form, "name").trim()) problems.name = ["Enter the supplier's name."];
  if (!category) problems.category = ["Choose a category."];
  if (!category || Object.keys(problems).length > 0) throw validationError(problems);
  return {
    name: readText(form, "name"),
    category,
    contactName: readText(form, "contactName"),
    email: readText(form, "email"),
    phone: readText(form, "phone"),
    reference: readText(form, "reference"),
    notes: readText(form, "notes"),
  };
}

// A22 add and A23 edit, in a dialog. Pass `supplier` to edit it.
export function SupplierDialog({ supplier }: { supplier?: SupplierDto }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button />}>
        {supplier ? <PencilIcon data-icon="inline-start" /> : <PlusIcon data-icon="inline-start" />}
        {supplier ? "Edit" : "Add supplier"}
      </DialogTrigger>
      {/* The form scrolls between a fixed header and footer when the screen is short. */}
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 p-0 sm:max-w-xl">
        {/* Each opening starts from the saved values. */}
        {open &&
          (supplier ? (
            <EditSupplier supplier={supplier} onDone={() => setOpen(false)} />
          ) : (
            <SupplierForm onDone={() => setOpen(false)} />
          ))}
      </DialogContent>
    </Dialog>
  );
}

// Names for the notice after "Load their changes".
const fieldLabels: Record<string, string> = {
  name: "Name",
  category: "Category",
  contactName: "Contact name",
  email: "Email",
  phone: "Phone",
  reference: "Reference",
  notes: "Notes",
};

// Holds what the person typed when a save loses the race, so loading the newer version keeps it.
function EditSupplier({ supplier, onDone }: { supplier: SupplierDto; onDone: () => void }) {
  const merge = useConflictMerge(supplier);
  return (
    // A new version (after "Load their changes") remounts the form with the merged values.
    <SupplierForm key={supplier.version} supplier={supplier} merge={merge} onDone={onDone} />
  );
}

type SupplierFormProps = {
  supplier?: SupplierDto;
  merge?: ConflictMerge<SupplierDto>;
  onDone: () => void;
};

function SupplierForm({ supplier, merge, onDone }: SupplierFormProps) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const defaults = merge?.defaults ?? supplier;
  const mutation = useMutation({
    mutationFn: async (form: FormData) => {
      const fields = readSupplierFields(form);
      if (!supplier) return (await readJson(client.suppliers.$post({ json: fields }))).data;
      return (
        await readJson(
          client.suppliers[":id"].$patch({
            param: { id: supplier.id },
            json: { ...fields, version: supplier.version },
          }),
        )
      ).data;
    },
    onSuccess: async (saved) => {
      await refreshSuppliers(queryClient);
      toast.add({ type: "success", title: supplier ? "Changes saved." : `${saved.name} added.` });
      onDone();
    },
    onError: (error, form) => {
      if (error instanceof ApiError && error.code === "VERSION_CONFLICT") {
        merge?.keepMine(readSupplierFields(form));
      }
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);
  const errors = {
    name: fieldError(mutation.error, "name"),
    category: fieldError(mutation.error, "category"),
    contactName: fieldError(mutation.error, "contactName"),
    email: fieldError(mutation.error, "email"),
    phone: fieldError(mutation.error, "phone"),
    reference: fieldError(mutation.error, "reference"),
    notes: fieldError(mutation.error, "notes"),
  };

  return (
    <form
      ref={formRef}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        if (!mutation.isPending) mutation.mutate(new FormData(event.currentTarget));
      }}
    >
      <DialogHeader className="p-6 pr-14">
        <DialogTitle>{supplier ? "Edit supplier" : "Add supplier"}</DialogTitle>
        <DialogDescription>
          Components and commission link to suppliers. Contact details are for staff only.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-5 overflow-y-auto px-6 pb-6">
        {supplier && merge?.changes && (
          <ConflictNotice
            changes={merge.changes}
            theirs={supplier}
            labels={fieldLabels}
            format={(field, value) => {
              const category = supplierCategories.find((item) => item === value);
              return field === "category" && category
                ? supplierCategoryLabel[category]
                : plainValue(value);
            }}
          />
        )}
        <FormAlert
          error={mutation.error}
          conflict={{ subject: "supplier", onReload: () => refreshSuppliers(queryClient) }}
        />
        <FieldGroup className="flex flex-col gap-5">
          <Field data-invalid={Boolean(errors.name)}>
            <FieldLabel htmlFor="supplier-name">Name</FieldLabel>
            <Input
              id="supplier-name"
              name="name"
              autoComplete="off"
              maxLength={200}
              defaultValue={defaults?.name}
              aria-invalid={Boolean(errors.name)}
            />
            <FieldError>{errors.name}</FieldError>
          </Field>
          <Field data-invalid={Boolean(errors.category)}>
            <FieldLabel htmlFor="supplier-category">Category</FieldLabel>
            <Select name="category" items={categoryItems} defaultValue={defaults?.category ?? null}>
              <SelectTrigger
                id="supplier-category"
                className="w-full"
                aria-invalid={Boolean(errors.category)}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {categoryItems.map((item) => (
                    <SelectItem key={item.label} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            {errors.category ? (
              <FieldError>{errors.category}</FieldError>
            ) : (
              <FieldDescription>
                Use Host agency for the agency Ka'Mello books through.
              </FieldDescription>
            )}
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field data-invalid={Boolean(errors.contactName)}>
              <FieldLabel htmlFor="supplier-contact">Contact name</FieldLabel>
              <Input
                id="supplier-contact"
                name="contactName"
                autoComplete="off"
                maxLength={200}
                defaultValue={defaults?.contactName ?? ""}
                aria-invalid={Boolean(errors.contactName)}
              />
              <FieldError>{errors.contactName}</FieldError>
            </Field>
            <Field data-invalid={Boolean(errors.email)}>
              <FieldLabel htmlFor="supplier-email">Email</FieldLabel>
              <Input
                id="supplier-email"
                name="email"
                type="email"
                autoComplete="off"
                defaultValue={defaults?.email ?? ""}
                aria-invalid={Boolean(errors.email)}
              />
              <FieldError>{errors.email}</FieldError>
            </Field>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field data-invalid={Boolean(errors.phone)}>
              <FieldLabel htmlFor="supplier-phone">Phone</FieldLabel>
              <Input
                id="supplier-phone"
                name="phone"
                type="tel"
                autoComplete="off"
                maxLength={20}
                defaultValue={defaults?.phone ?? ""}
                aria-invalid={Boolean(errors.phone)}
              />
              <FieldError>{errors.phone}</FieldError>
            </Field>
            <Field data-invalid={Boolean(errors.reference)}>
              <FieldLabel htmlFor="supplier-reference">Account reference</FieldLabel>
              <Input
                id="supplier-reference"
                name="reference"
                autoComplete="off"
                maxLength={100}
                defaultValue={defaults?.reference ?? ""}
                aria-invalid={Boolean(errors.reference)}
              />
              {errors.reference ? (
                <FieldError>{errors.reference}</FieldError>
              ) : (
                <FieldDescription>
                  Ka'Mello's agency or account ID with this supplier.
                </FieldDescription>
              )}
            </Field>
          </div>
          <Field data-invalid={Boolean(errors.notes)}>
            <FieldLabel htmlFor="supplier-notes">Notes</FieldLabel>
            <Textarea
              id="supplier-notes"
              name="notes"
              maxLength={2000}
              defaultValue={defaults?.notes ?? ""}
              aria-invalid={Boolean(errors.notes)}
            />
            {errors.notes ? (
              <FieldError>{errors.notes}</FieldError>
            ) : (
              <FieldDescription>
                Other contacts, booking rules, anything staff should know.
              </FieldDescription>
            )}
          </Field>
        </FieldGroup>
      </div>
      <DialogFooter className="border-t px-6 py-4">
        <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending && <Spinner data-icon="inline-start" />}
          {mutation.isPending ? "Saving…" : "Save supplier"}
        </Button>
      </DialogFooter>
    </form>
  );
}
