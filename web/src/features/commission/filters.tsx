import { useQuery } from "@tanstack/react-query";
import { DatePicker } from "@/components/date-picker";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supplierChoicesQuery } from "./queries";

type SupplierFilterProps = {
  value: string | undefined;
  onChange: (supplierId: string | undefined) => void;
};

// A25 and A27's supplier filter.
export function SupplierFilter({ value, onChange }: SupplierFilterProps) {
  const suppliers = useQuery(supplierChoicesQuery);
  // Until the names arrive the trigger says so, rather than showing a raw id.
  const items: { label: string; value: string | null }[] = suppliers.data
    ? [
        { label: "All suppliers", value: null },
        ...suppliers.data.map((supplier) => ({ label: supplier.name, value: supplier.id })),
      ]
    : [
        {
          label: suppliers.isError ? "Suppliers didn't load" : "Loading suppliers…",
          value: value ?? null,
        },
      ];
  return (
    <Select
      items={items}
      value={value ?? null}
      onValueChange={(next) => onChange(typeof next === "string" ? next : undefined)}
    >
      <SelectTrigger aria-label="Supplier" className="w-52" disabled={!suppliers.data}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {items.map((item) => (
            <SelectItem key={item.value ?? "all"} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

type BookingDateRangeProps = {
  from: string;
  to: string;
  onChange: (range: { from?: string; to?: string }) => void;
};

// Filters on the booking's created date in Nassau, the date A25's months use.
export function BookingDateRange({ from, to, onChange }: BookingDateRangeProps) {
  return (
    // Wraps on phones, where the two date fields don't fit beside each other.
    <div className="flex flex-wrap items-center gap-2">
      <Label htmlFor="booked-from" className="whitespace-nowrap text-muted-foreground">
        Booked from
      </Label>
      <DatePicker
        id="booked-from"
        className="w-40"
        placeholder="Any date"
        value={from}
        max={to || undefined}
        onChange={(value) => onChange({ from: value || undefined })}
      />
      <Label htmlFor="booked-to" className="text-muted-foreground">
        to
      </Label>
      <DatePicker
        id="booked-to"
        className="w-40"
        placeholder="Any date"
        value={to}
        min={from || undefined}
        onChange={(value) => onChange({ to: value || undefined })}
      />
    </div>
  );
}
