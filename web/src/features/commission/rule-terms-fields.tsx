import { useQuery } from "@tanstack/react-query";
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
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { FieldErrors } from "@/lib/api";
import { parseMoney, toMoneyInput } from "@/lib/money";
import { AmountFigures } from "./amount-figures";
import { valueTypeLabel } from "./labels";
import { commissionAmounts, MAX_RULE_FIXED_MINOR, parsePercent, percentInput } from "./math";
import { hostAgencyChoicesQuery, type RuleTerms, type ValueType } from "./queries";

// What the fields hold while staff type: text, turned into basis points and cents on save.
export type TermsInput = {
  commissionType: ValueType;
  rate: string;
  amount: string;
  hostShareType: ValueType;
  hostRate: string;
  hostAmount: string;
  hostAgencyId: string | null;
};

export type TermsBody = RuleTerms & { hostAgencyId: string | null };

export const blankTerms: TermsInput = {
  commissionType: "percentage",
  rate: "",
  amount: "",
  hostShareType: "percentage",
  hostRate: "",
  hostAmount: "",
  hostAgencyId: null,
};

export function termsInput(terms: RuleTerms, hostAgencyId: string | null): TermsInput {
  return {
    commissionType: terms.commissionType,
    rate: terms.rateBps === null ? "" : percentInput(terms.rateBps),
    amount: terms.fixedMinor === null ? "" : toMoneyInput(terms.fixedMinor),
    hostShareType: terms.hostShareType,
    hostRate: terms.hostShareBps === null ? "" : percentInput(terms.hostShareBps),
    hostAmount: terms.hostShareMinor === null ? "" : toMoneyInput(terms.hostShareMinor),
    hostAgencyId,
  };
}

// The terms as the API takes them, and the same field problems the API would report, found
// without a request. The value of the type not chosen is always sent as null.
export function parseTerms(input: TermsInput): { body: TermsBody; problems: FieldErrors } {
  const percentage = input.commissionType === "percentage";
  const hostPercentage = input.hostShareType === "percentage";
  const rateBps = percentage ? parsePercent(input.rate) : null;
  const fixedMinor = percentage ? null : parseMoney(input.amount);
  const hostShareBps = hostPercentage ? parsePercent(input.hostRate) : null;
  const hostShareMinor = hostPercentage ? null : parseMoney(input.hostAmount);
  const problems: FieldErrors = {};
  if (percentage && rateBps === null) {
    problems.rateBps = ["Enter a rate from 0% to 100%, like 12 or 12.5."];
  }
  if (!percentage && (fixedMinor === null || fixedMinor < 1 || fixedMinor > MAX_RULE_FIXED_MINOR)) {
    problems.fixedMinor = ["Enter an amount from $0.01 to $100,000.00."];
  }
  if (hostPercentage && hostShareBps === null) {
    problems.hostShareBps = ["Enter a host share from 0% to 100%, like 20."];
  }
  if (!hostPercentage && (hostShareMinor === null || hostShareMinor > MAX_RULE_FIXED_MINOR)) {
    problems.hostShareMinor = ["Enter a host share from $0.00 to $100,000.00."];
  }
  if (
    !percentage &&
    !hostPercentage &&
    fixedMinor !== null &&
    hostShareMinor !== null &&
    hostShareMinor > fixedMinor
  ) {
    problems.hostShareMinor = ["The fixed host share is more than the commission."];
  }
  return {
    body: {
      commissionType: input.commissionType,
      rateBps,
      fixedMinor,
      hostShareType: input.hostShareType,
      hostShareBps,
      hostShareMinor,
      hostAgencyId: input.hostAgencyId,
    },
    problems,
  };
}

const typeOptions = [
  { value: "percentage", label: valueTypeLabel.percentage },
  { value: "fixed", label: valueTypeLabel.fixed },
] as const satisfies readonly { value: ValueType; label: string }[];

type RuleTermsFieldsProps = {
  // Keeps ids and radio names apart when an editor and a dialog are on one page.
  idPrefix: string;
  value: TermsInput;
  onChange: (next: TermsInput) => void;
  error: (field: string) => string | undefined;
  // The agency the saved rule names, listed even if it was archived since.
  currentAgency?: { id: string; name: string } | null;
};

// A26's editor and Add rule dialog: type, rate or amount, host share, host agency and a preview.
export function RuleTermsFields({
  idPrefix,
  value,
  onChange,
  error,
  currentAgency,
}: RuleTermsFieldsProps) {
  const set = (patch: Partial<TermsInput>) => onChange({ ...value, ...patch });
  const percentage = value.commissionType === "percentage";
  const hostPercentage = value.hostShareType === "percentage";
  const rateField = percentage ? "rateBps" : "fixedMinor";
  const hostField = hostPercentage ? "hostShareBps" : "hostShareMinor";
  const { body, problems } = parseTerms(value);
  const previewTerms = Object.keys(problems).length === 0 ? body : null;

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <RadioChoices
          legend="Commission type"
          name={`${idPrefix}-commission-type`}
          options={typeOptions}
          value={value.commissionType}
          onChange={(commissionType) => set({ commissionType })}
        />
        <RadioChoices
          legend="Host share type"
          name={`${idPrefix}-host-type`}
          options={typeOptions}
          value={value.hostShareType}
          onChange={(hostShareType) => set({ hostShareType })}
        />
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field data-invalid={Boolean(error(rateField))}>
          <FieldLabel htmlFor={`${idPrefix}-rate`}>
            {percentage ? "Rate (%)" : "Amount (USD)"}
          </FieldLabel>
          <Input
            id={`${idPrefix}-rate`}
            inputMode="decimal"
            autoComplete="off"
            value={percentage ? value.rate : value.amount}
            onChange={(event) =>
              set(percentage ? { rate: event.target.value } : { amount: event.target.value })
            }
            aria-invalid={Boolean(error(rateField))}
          />
          {error(rateField) ? (
            <FieldError>{error(rateField)}</FieldError>
          ) : (
            <FieldDescription>
              {percentage
                ? "Of the eligible base. 0 means the supplier pays no commission."
                : "The same amount on every booking."}
            </FieldDescription>
          )}
        </Field>
        <Field data-invalid={Boolean(error(hostField))}>
          <FieldLabel htmlFor={`${idPrefix}-host`}>
            {hostPercentage ? "Host share (%)" : "Host share (USD)"}
          </FieldLabel>
          <Input
            id={`${idPrefix}-host`}
            inputMode="decimal"
            autoComplete="off"
            value={hostPercentage ? value.hostRate : value.hostAmount}
            onChange={(event) =>
              set(
                hostPercentage
                  ? { hostRate: event.target.value }
                  : { hostAmount: event.target.value },
              )
            }
            aria-invalid={Boolean(error(hostField))}
          />
          {error(hostField) ? (
            <FieldError>{error(hostField)}</FieldError>
          ) : (
            <FieldDescription>
              {hostPercentage
                ? "Of the gross commission. 0 when no host agency takes a share."
                : "Taken from each record's commission."}
            </FieldDescription>
          )}
        </Field>
      </div>
      <HostAgencySelect
        id={`${idPrefix}-host-agency`}
        value={value.hostAgencyId}
        current={currentAgency ?? null}
        onChange={(hostAgencyId) => set({ hostAgencyId })}
        error={error("hostAgencyId")}
      />
      <RulePreview idPrefix={idPrefix} terms={previewTerms} />
    </div>
  );
}

type HostAgencySelectProps = {
  id: string;
  value: string | null;
  current: { id: string; name: string } | null;
  onChange: (id: string | null) => void;
  error?: string;
};

function HostAgencySelect({ id, value, current, onChange, error }: HostAgencySelectProps) {
  const agencies = useQuery(hostAgencyChoicesQuery);
  const choices = agencies.data ?? [];
  // The saved agency stays listed even if it was archived since.
  const saved = current && !choices.some((agency) => agency.id === current.id) ? [current] : [];
  const items: { label: string; value: string | null }[] = [
    { label: "No host agency", value: null },
    ...[...saved, ...choices].map((agency) => ({ label: agency.name, value: agency.id })),
  ];
  return (
    <Field data-invalid={Boolean(error)}>
      <FieldLabel htmlFor={id}>Host agency</FieldLabel>
      <Select
        items={items}
        value={value}
        onValueChange={(next) => onChange(typeof next === "string" ? next : null)}
      >
        <SelectTrigger id={id} className="w-full" aria-invalid={Boolean(error)}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {items.map((item) => (
              <SelectItem key={item.value ?? "none"} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      {error ? (
        <FieldError>{error}</FieldError>
      ) : (
        <FieldDescription>
          {agencies.isError
            ? "Host agencies didn't load. Reload the page to choose one."
            : "Who the host share goes to: a supplier in the Host agency category."}
        </FieldDescription>
      )}
    </Field>
  );
}

// The worked numbers for a base amount staff type. Runs in the browser on every keystroke.
function RulePreview({ idPrefix, terms }: { idPrefix: string; terms: RuleTerms | null }) {
  const [base, setBase] = useState("");
  const baseMinor = parseMoney(base);
  const amounts = terms && baseMinor !== null ? commissionAmounts(baseMinor, terms) : null;
  return (
    <div className="flex flex-col gap-4 border-t pt-5">
      <Field>
        <FieldLabel htmlFor={`${idPrefix}-preview-base`}>Preview with a base amount</FieldLabel>
        <InputGroup>
          <InputGroupAddon>
            <InputGroupText>USD</InputGroupText>
          </InputGroupAddon>
          <InputGroupInput
            id={`${idPrefix}-preview-base`}
            inputMode="decimal"
            autoComplete="off"
            placeholder="5,980.00"
            value={base}
            onChange={(event) => setBase(event.target.value)}
          />
        </InputGroup>
        <FieldDescription>Eligible base: fare without taxes and port fees.</FieldDescription>
      </Field>
      {amounts ? (
        <AmountFigures amounts={amounts} />
      ) : (
        <p className="text-muted-foreground">
          Fill in the rule and a base amount to see the numbers.
        </p>
      )}
    </div>
  );
}
