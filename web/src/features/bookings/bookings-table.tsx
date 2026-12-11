import { Link } from "@tanstack/react-router";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDateRange } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { ArchivedBadge, BookingStatusBadge, bookingTypeLabel } from "./labels";
import type { BookingListItem } from "./queries";

type BookingsTableProps = {
  // null draws skeleton rows while the first page loads.
  rows: BookingListItem[] | null;
  // The client profile's own card leaves the client column out.
  showClient?: boolean;
};

export function BookingsTable({ rows, showClient = true }: BookingsTableProps) {
  const columns = showClient ? 6 : 5;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-6">Booking</TableHead>
          {showClient && <TableHead>Client</TableHead>}
          <TableHead>Type</TableHead>
          <TableHead>Travel dates</TableHead>
          <TableHead className="text-right">Total</TableHead>
          <TableHead className="pr-6">Status</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows === null
          ? Array.from({ length: 6 }, (_, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows have no identity.
              <TableRow key={index}>
                <TableCell className="pl-6" colSpan={columns}>
                  <Skeleton className="h-8 w-full" />
                </TableCell>
              </TableRow>
            ))
          : rows.map((row) => (
              <TableRow key={row.id}>
                {/* Long trip titles wrap at 320px instead of being cut off. The limit sits on the link because
                    browsers ignore max-width on table cells; min-w keeps the column readable when squeezed. */}
                <TableCell className="min-w-48 pl-6 whitespace-normal">
                  <Link
                    to="/admin/bookings/$bookingId"
                    params={{ bookingId: row.id }}
                    className="block max-w-80 font-medium break-words underline-offset-4 hover:underline"
                  >
                    {row.title}
                  </Link>
                  <span className="block text-xs text-muted-foreground tabular-nums">
                    {row.reference}
                  </span>
                </TableCell>
                {showClient && (
                  <TableCell className="max-w-[220px] truncate">{row.client.name}</TableCell>
                )}
                <TableCell>{bookingTypeLabel[row.type]}</TableCell>
                <TableCell className="whitespace-nowrap">
                  {formatDateRange(row.startDate, row.endDate)}
                </TableCell>
                <TableCell className="text-right whitespace-nowrap tabular-nums">
                  {formatMoney(row.totalMinor, row.currency)}
                </TableCell>
                <TableCell className="pr-6">
                  {row.archivedAt ? <ArchivedBadge /> : <BookingStatusBadge value={row.status} />}
                </TableCell>
              </TableRow>
            ))}
      </TableBody>
    </Table>
  );
}
