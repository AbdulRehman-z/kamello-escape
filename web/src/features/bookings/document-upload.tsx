import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { FormAlert } from "@/components/form-alert";
import { RadioChoices } from "@/components/radio-choices";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { client, type FieldErrors, fieldError, readJson, validationError } from "@/lib/api";
import { readText, useFocusFirstInvalid } from "@/lib/form";
import { documentCategories, documentCategoryLabel } from "./labels";
import { refreshBookings } from "./queries";

// The API refuses larger files too; checking here saves uploading 10 MB just to hear no.
const MAX_BYTES = 10 * 1024 * 1024;

const categoryOptions = documentCategories.map((value) => ({
  value,
  label: documentCategoryLabel[value],
}));

export function UploadDocumentCard({ bookingId }: { bookingId: string }) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [visible, setVisible] = useState(false);
  // A new key empties the form, including the file input, after an upload.
  const [formKey, setFormKey] = useState(0);

  const mutation = useMutation({
    mutationFn: async (form: FormData) => {
      const category = documentCategories.find((value) => value === readText(form, "category"));
      const problems: FieldErrors = {};
      if (!file) problems.file = ["Choose a file to upload."];
      else if (file.size > MAX_BYTES) problems.file = ["Choose a file of 10 MB or less."];
      if (!category) problems.category = ["Choose a category."];
      if (!file || !category || Object.keys(problems).length > 0) throw validationError(problems);
      const res = await readJson(
        client.bookings[":id"].documents.$post({
          param: { id: bookingId },
          form: { file, category, visibleToClient: visible ? "true" : "false" },
        }),
      );
      return res.data;
    },
    onSuccess: async (saved) => {
      await refreshBookings(queryClient);
      toast.add({ type: "success", title: `${saved.fileName} uploaded.` });
      setFile(null);
      setVisible(false);
      setFormKey((key) => key + 1);
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);
  const errors = {
    file: fieldError(mutation.error, "file"),
    category: fieldError(mutation.error, "category"),
  };

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle>Upload a document</CardTitle>
        <CardDescription>
          PDF, JPG or PNG, up to 10 MB. Passports and ID cards don't belong here.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          key={formKey}
          ref={formRef}
          noValidate
          className="flex flex-col gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            if (!mutation.isPending) mutation.mutate(new FormData(event.currentTarget));
          }}
        >
          <FormAlert error={mutation.error} />
          <FieldGroup className="flex flex-col gap-5">
            <Field data-invalid={Boolean(errors.file)}>
              <FieldLabel htmlFor="document-file">File</FieldLabel>
              <Input
                id="document-file"
                type="file"
                accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png"
                aria-invalid={Boolean(errors.file)}
                onChange={(event) => setFile(event.currentTarget.files?.[0] ?? null)}
              />
              <FieldError>{errors.file}</FieldError>
            </Field>
            <RadioChoices
              legend="Category"
              name="category"
              options={categoryOptions}
              error={errors.category}
            />
            <Field orientation="horizontal">
              <Checkbox
                id="document-visible"
                checked={visible}
                onCheckedChange={(checked) => setVisible(checked)}
              />
              <FieldContent>
                <FieldLabel htmlFor="document-visible">Client can see this</FieldLabel>
                <FieldDescription>
                  Leave it off for supplier invoices and other internal files.
                </FieldDescription>
              </FieldContent>
            </Field>
          </FieldGroup>
          <div>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Spinner data-icon="inline-start" />}
              {mutation.isPending ? "Uploading…" : "Upload"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
