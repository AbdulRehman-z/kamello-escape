import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { RadioChoices } from "@/components/radio-choices";
import { SearchPicker } from "@/components/search-picker";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  type BookingOption,
  bookingOptionsQuery,
  componentsQuery,
} from "@/features/bookings/queries";

type Supplier = { id: string; name: string };

type BookingSupplierFieldsProps = {
  idPrefix: string;
  // Set when the booking is already known, as on A15. Then only the supplier is chosen.
  fixedBooking?: BookingOption;
  booking: BookingOption | null;
  onBookingChange: (booking: BookingOption) => void;
  supplierId: string | null;
  onSupplierChange: (supplier: Supplier) => void;
  errors: { bookingId?: string; supplierId?: string };
  // Suppliers that already have a record on this booking, with that record's id.
  taken?: Map<string, string>;
};

// A booking, then one of the suppliers its components name. Used by booking overrides on A26
// and by new commission records.
export function BookingSupplierFields({
  idPrefix,
  fixedBooking,
  booking,
  onBookingChange,
  supplierId,
  onSupplierChange,
  errors,
  taken,
}: BookingSupplierFieldsProps) {
  return (
    <div className="flex flex-col gap-5">
      {fixedBooking ? (
        <div className="flex flex-col gap-1">
          <span className="font-medium">Booking</span>
          <span>
            {fixedBooking.reference} · {fixedBooking.title}
          </span>
        </div>
      ) : (
        <SearchPicker
          name={`${idPrefix}-booking`}
          label="Booking"
          placeholder="Search reference, trip or client"
          hint="Type a booking reference, trip or client name to find it."
          noMatches="No open booking matches. Archived bookings can't take commission."
          loadErrorText="Bookings didn't load."
          search={bookingOptionsQuery}
          renderOption={(option) => ({
            title: `${option.reference} · ${option.title}`,
            detail: option.clientName,
          })}
          onPick={onBookingChange}
          error={errors.bookingId}
        />
      )}
      {booking && (
        <SupplierChoices
          key={booking.id}
          name={`${idPrefix}-supplier`}
          bookingId={booking.id}
          value={supplierId}
          onChange={onSupplierChange}
          error={errors.supplierId}
          taken={taken}
        />
      )}
    </div>
  );
}

type SupplierChoicesProps = {
  name: string;
  bookingId: string;
  value: string | null;
  onChange: (supplier: Supplier) => void;
  error?: string;
  // Suppliers that already have a record on this booking, with that record's id.
  taken?: Map<string, string>;
};

function SupplierChoices({ name, bookingId, value, onChange, error, taken }: SupplierChoicesProps) {
  const components = useQuery(componentsQuery(bookingId));
  if (components.isPending) {
    return (
      <div role="status">
        <span className="sr-only">Loading the booking's suppliers</span>
        <Skeleton className="h-16" />
      </div>
    );
  }
  if (components.isError) {
    return (
      <p className="flex items-center gap-3 text-destructive">
        The booking's suppliers didn't load.
        <Button variant="outline" size="sm" onClick={() => components.refetch()}>
          Try again
        </Button>
      </p>
    );
  }
  // One choice per supplier, however many components it has on the booking.
  const suppliers = [
    ...new Map(
      components.data.map((component) => [component.supplier.id, component.supplier]),
    ).values(),
  ];
  if (suppliers.length === 0) {
    return (
      <p className="text-muted-foreground">
        This booking has no suppliers yet.{" "}
        <Link
          to="/admin/bookings/$bookingId/components"
          params={{ bookingId }}
          className="font-medium text-foreground underline underline-offset-4"
        >
          Add its components
        </Link>{" "}
        first.
      </p>
    );
  }
  const recorded = suppliers.filter((supplier) => taken?.has(supplier.id));
  return (
    <div className="flex flex-col gap-2">
      <RadioChoices
        legend="Supplier"
        name={name}
        options={suppliers.map((supplier) => ({
          value: supplier.id,
          label: taken?.has(supplier.id) ? `${supplier.name} (already recorded)` : supplier.name,
          disabled: taken?.has(supplier.id),
        }))}
        value={value}
        onChange={(id) => {
          const supplier = suppliers.find((item) => item.id === id);
          if (supplier) onChange({ id: supplier.id, name: supplier.name });
        }}
        error={error}
      />
      {recorded.map((supplier) => (
        <Link
          key={supplier.id}
          to="/admin/commission/records"
          search={{ record: taken?.get(supplier.id) }}
          className="w-fit text-sm font-medium underline underline-offset-4"
        >
          Open the {supplier.name} record
        </Link>
      ))}
    </div>
  );
}
