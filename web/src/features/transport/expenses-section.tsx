import { useMutation, useQueryClient } from "@tanstack/react-query";
import { PlusIcon } from "lucide-react";
import { useRef, useState } from "react";
import { ConfirmButton } from "@/components/confirm-button";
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
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { client, expectOk, fieldError, readJson, validationError } from "@/lib/api";
import { useFocusFirstInvalid } from "@/lib/form";
import { formatMoney, parseMoney } from "@/lib/money";
import { type ExpenseCategory, expenseCategories, expenseCategoryLabel } from "./labels";
import { refreshTransport } from "./queries";
import type { Transfer } from "./trip-queries";

type SectionProps = { transfer: Transfer; editable: boolean };

// Expenses save at once, apart from the form around them (spec, "Costs and profit").
export function ExpensesSection({ transfer, editable }: SectionProps) {
  const queryClient = useQueryClient();
  return (
    <section aria-labelledby="expenses-title" className="flex flex-col gap-3">
      <h2 id="expenses-title" className="font-semibold">
        Expenses
      </h2>
      {transfer.expenses.length === 0 ? (
        <p className="text-muted-foreground">No expenses yet.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Category</TableHead>
              <TableHead>Note</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              {editable && (
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {transfer.expenses.map((expense) => {
              const label = expenseCategoryLabel[expense.category];
              const amount = formatMoney(expense.amountMinor, transfer.currency);
              return (
                <TableRow key={expense.id}>
                  <TableCell>{label}</TableCell>
                  <TableCell className="min-w-16 break-words whitespace-pre-line text-muted-foreground sm:min-w-40">
                    {expense.note}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{amount}</TableCell>
                  {editable && (
                    <TableCell className="text-right">
                      <ConfirmButton
                        variant="ghost"
                        size="sm"
                        label={`Remove ${label}, ${amount}`}
                        title={`Remove this ${amount} expense?`}
                        description="It stops counting against the profit. The record is kept with your name and the date."
                        confirm="Remove expense"
                        destructive
                        action={() =>
                          expectOk(
                            client.transport.expenses[":id"].$delete({ param: { id: expense.id } }),
                          )
                        }
                        refresh={() => refreshTransport(queryClient)}
                        failure="The expense wasn't removed"
                      >
                        Remove
                      </ConfirmButton>
                    </TableCell>
                  )}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
      {editable && <AddExpenseDialog transfer={transfer} />}
    </section>
  );
}

function AddExpenseDialog({ transfer }: { transfer: Transfer }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm" className="w-fit" />}>
        <PlusIcon data-icon="inline-start" />
        Add expense
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        {open && <AddExpenseForm transfer={transfer} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

const categoryOptions = expenseCategories.map((value) => ({
  value,
  label: expenseCategoryLabel[value],
}));

function AddExpenseForm({ transfer, onDone }: { transfer: Transfer; onDone: () => void }) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const [category, setCategory] = useState<ExpenseCategory>("fuel");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  // TanStack Query sets isPending on a later tick, so a fast second click would still see false.
  const saving = useRef(false);
  const mutation = useMutation({
    mutationFn: async () => {
      const amountMinor = parseMoney(amount);
      if (amountMinor === null) {
        throw validationError({ amountMinor: ["Enter the amount in dollars, like 12.00."] });
      }
      return readJson(
        client.transport.bookings[":id"].expenses.$post({
          param: { id: transfer.id },
          json: { version: transfer.version, category, amountMinor, note },
        }),
      );
    },
    onSuccess: async () => {
      await refreshTransport(queryClient);
      toast.add({ type: "success", title: "Expense added. Estimated profit updated." });
      onDone();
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
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving.current) return;
        saving.current = true;
        mutation.mutate();
      }}
    >
      <DialogHeader>
        <DialogTitle>Add an expense</DialogTitle>
        <DialogDescription>
          What {transfer.reference} cost Ka'Mello, apart from the driver's pay.
        </DialogDescription>
      </DialogHeader>
      <FormAlert
        error={mutation.error}
        conflict={{ subject: "trip", onReload: () => refreshTransport(queryClient) }}
      />
      <RadioChoices
        legend="Category"
        name="expense-category"
        options={categoryOptions}
        value={category}
        onChange={setCategory}
        error={error("category")}
      />
      <Field data-invalid={Boolean(error("amountMinor"))}>
        <FieldLabel htmlFor="expense-amount">Amount</FieldLabel>
        <InputGroup>
          <InputGroupAddon>
            <InputGroupText>{transfer.currency}</InputGroupText>
          </InputGroupAddon>
          <InputGroupInput
            id="expense-amount"
            inputMode="decimal"
            autoComplete="off"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            aria-invalid={Boolean(error("amountMinor"))}
          />
        </InputGroup>
        <FieldError>{error("amountMinor")}</FieldError>
      </Field>
      <Field data-invalid={Boolean(error("note"))}>
        <FieldLabel htmlFor="expense-note">Note</FieldLabel>
        <Textarea
          id="expense-note"
          maxLength={500}
          autoComplete="off"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          aria-invalid={Boolean(error("note"))}
        />
        <FieldError>{error("note")}</FieldError>
      </Field>
      <DialogFooter>
        <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending && <Spinner data-icon="inline-start" />}
          Add expense
        </Button>
      </DialogFooter>
    </form>
  );
}
