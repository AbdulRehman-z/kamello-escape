// A client as GET /api/v1/clients/:id returns it.
export function clientRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "c1",
    name: "Marcus Pinder",
    email: "m.pinder@example.com",
    phone: "+1 242 555 0190",
    address: null,
    status: "active",
    portalStatus: "not_invited",
    invitationExpiresAt: null,
    createdAt: "2026-12-07T14:00:00.000Z",
    updatedAt: "2026-12-07T14:00:00.000Z",
    version: 1,
    ...overrides,
  };
}

export const listOf = (rows: object[], total = rows.length) => ({
  data: rows,
  meta: { page: 1, limit: 25, total },
});

// A booking as GET /api/v1/bookings/:id returns it. List items are the same minus the last three.
export function bookingRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "b1",
    reference: "BK-1048",
    client: { id: "c1", name: "Marcus Pinder" },
    title: "Western Caribbean cruise",
    type: "cruise",
    destination: "Cozumel & Roatán",
    startDate: "2027-03-14",
    endDate: "2027-03-21",
    passengerCount: 2,
    totalMinor: 684000,
    currency: "USD",
    status: "pending",
    archivedAt: null,
    version: 1,
    notes: "Client wants a late checkout.",
    createdAt: "2026-12-07T14:00:00.000Z",
    updatedAt: "2026-12-07T14:00:00.000Z",
    ...overrides,
  };
}

export function adjustmentRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "adj1",
    previousTotalMinor: 684000,
    newTotalMinor: 698000,
    deltaMinor: 14000,
    currency: "USD",
    reason: "Cabin upgrade",
    actorName: "Simone Knowles",
    createdAt: "2026-12-08T15:00:00.000Z",
    ...overrides,
  };
}

export function supplierRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "s1",
    name: "Coral Line Cruises",
    category: "cruise_line",
    contactName: "Rita Vasquez",
    email: "groups@coralline.example",
    phone: "+1 954 555 0188",
    reference: "CL-BS-20417",
    notes: null,
    status: "active",
    createdAt: "2026-12-07T14:00:00.000Z",
    updatedAt: "2026-12-07T14:00:00.000Z",
    version: 1,
    ...overrides,
  };
}

export function componentRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "k1",
    bookingId: "b1",
    supplier: { id: "s1", name: "Coral Line Cruises", category: "cruise_line" },
    type: "cruise",
    details: "Coral Serenade, 7 nights, balcony cabin 8142",
    reference: "CL-77812",
    startDate: "2027-03-14",
    endDate: "2027-03-21",
    status: "partially_paid",
    costMinor: 512400,
    createdAt: "2026-12-07T14:00:00.000Z",
    updatedAt: "2026-12-07T14:00:00.000Z",
    version: 1,
    ...overrides,
  };
}

export function passengerRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "p1",
    bookingId: "b1",
    fullName: "Tamika Rolle",
    type: "adult",
    dateOfBirth: "1988-04-17",
    createdAt: "2026-12-07T14:00:00.000Z",
    updatedAt: "2026-12-07T14:00:00.000Z",
    version: 1,
    ...overrides,
  };
}

// A document as GET /api/v1/bookings/:id/documents returns it.
export function documentRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "d1",
    bookingId: "b1",
    fileName: "Hotel voucher, Harbourline Suites.pdf",
    category: "voucher",
    mimeType: "application/pdf",
    sizeBytes: 131072,
    visibleToClient: true,
    uploadedBy: { id: "u1", name: "Simone Knowles" },
    createdAt: "2026-12-08T15:00:00.000Z",
    updatedAt: "2026-12-08T15:00:00.000Z",
    version: 1,
    ...overrides,
  };
}

// An admin user as GET /api/v1/admin-users returns it.
export function adminUserRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "u3",
    name: "Jade Wilson",
    email: "jade@example.com",
    role: "admin",
    status: "active",
    invitationExpiresAt: null,
    version: 1,
    ...overrides,
  };
}

// A transport request as GET /api/v1/transport/requests/:id returns it. List items are the same
// minus declinedByName and quote.
export function transportRequestRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "r1",
    reference: "TR-1031",
    status: "new",
    transferType: "round_trip",
    guestName: "Grace Albury",
    guestEmail: "grace.albury@example.com",
    guestPhone: "+1 305 555 0147",
    arrival: { flight: "CB 214 from Miami", date: "2027-03-14", time: "14:10" },
    departure: { flight: "CB 215 to Miami", date: "2027-03-19", time: "13:40" },
    pickup: "Lynden Pindling International (LPIA)",
    dropoff: "Westwind Villas, Cable Beach",
    passengers: 4,
    bags: 6,
    notes: "Needs a car seat for a 3-year-old.",
    timeZone: "America/Nassau",
    declinedAt: null,
    createdAt: "2026-12-09T13:52:00.000Z",
    version: 1,
    declinedByName: null,
    quote: null,
    transportBookingId: null,
    ...overrides,
  };
}

export function transportQuoteRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "q1",
    requestId: "r1",
    status: "draft",
    chargeMinor: 17000,
    currency: "USD",
    validUntil: "2027-03-01",
    noteToGuest: "A child car seat is included.",
    sentAt: null,
    sentMethod: null,
    legs: [
      {
        direction: "arrival",
        serviceDate: "2027-03-14",
        pickupTime: "14:10",
        pickup: "LPIA arrivals",
        dropoff: "Westwind Villas, Cable Beach",
      },
      {
        direction: "departure",
        serviceDate: "2027-03-19",
        pickupTime: "11:00",
        pickup: "Westwind Villas, Cable Beach",
        dropoff: "LPIA departures",
      },
    ],
    version: 1,
    ...overrides,
  };
}

// A commission rule as GET /api/v1/commission-rules returns it: Coral Line Cruises, 12% with a
// 20% host share to Horizon.
export function commissionRuleRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "rule1",
    level: "supplier" as "default" | "supplier" | "booking",
    supplier: { id: "s1", name: "Coral Line Cruises" } as { id: string; name: string } | null,
    booking: null as { id: string; reference: string } | null,
    terms: {
      commissionType: "percentage" as "percentage" | "fixed",
      rateBps: 1200 as number | null,
      fixedMinor: null as number | null,
      hostShareType: "percentage" as "percentage" | "fixed",
      hostShareBps: 2000 as number | null,
      hostShareMinor: null as number | null,
    },
    hostAgency: { id: "h1", name: "Horizon Travel Network" } as { id: string; name: string } | null,
    currency: "USD",
    updatedAt: "2026-12-10T14:00:00.000Z",
    version: 1,
    ...overrides,
  };
}

// A commission record as GET /api/v1/commissions lists it: design p.36's $5,980.00 at 12%.
export function commissionListRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "cm1",
    booking: {
      id: "b1",
      reference: "BK-1048",
      type: "cruise",
      createdAt: "2026-12-07T14:00:00.000Z",
    },
    client: { id: "c1", name: "Tamika Rolle" },
    supplier: { id: "s1", name: "Coral Line Cruises" },
    terms: commissionRuleRecord().terms,
    hostAgency: { id: "h1", name: "Horizon Travel Network" },
    baseMinor: 598000,
    grossMinor: 71760,
    hostMinor: 14352,
    netMinor: 57408,
    currency: "USD",
    status: "pending",
    expectedOn: "2027-04-05",
    receivedOn: null,
    paymentReference: null,
    adjustmentCount: 0,
    version: 1,
    ...overrides,
  };
}

// GET /api/v1/commissions/:id: the list record plus its original values and adjustments.
export function commissionDetailRecord(overrides: Record<string, unknown> = {}) {
  return {
    ...commissionListRecord(),
    ruleId: "rule1",
    original: { grossMinor: 71760, hostMinor: 14352, netMinor: 57408 },
    adjustments: [] as object[],
    createdAt: "2026-12-08T15:00:00.000Z",
    ...overrides,
  };
}

// GET /api/v1/commissions/summary for June and July 2026. Gross is up 22% on the period before.
export function commissionSummaryRecord(overrides: Record<string, unknown> = {}) {
  return {
    currency: "USD",
    hasAnyRecords: true,
    totals: {
      grossMinor: 95000,
      hostMinor: 19000,
      netMinor: 76000,
      netReceivedMinor: 40000,
      netPendingMinor: 36000,
      pendingBookings: 2,
      recordCount: 3,
    },
    previous: {
      from: "2026-04-01",
      to: "2026-05-31",
      totals: {
        grossMinor: 78000,
        hostMinor: 15600,
        netMinor: 62400,
        netReceivedMinor: 62400,
        netPendingMinor: 0,
        pendingBookings: 0,
        recordCount: 2,
      },
    },
    months: [
      { month: "2026-06", grossMinor: 80000, hostMinor: 16000, netMinor: 64000 },
      { month: "2026-07", grossMinor: 15000, hostMinor: 3000, netMinor: 12000 },
    ],
    tripTypes: [
      { type: "cruise", netMinor: 40000 },
      { type: "resort", netMinor: 24000 },
      { type: "package", netMinor: 12000 },
    ],
    pendingBySupplier: [
      { supplier: { id: "s2", name: "Azure Bay Resort" }, netMinor: 24000, bookings: 1 },
      { supplier: { id: "s4", name: "Sunstate Vacations" }, netMinor: 12000, bookings: 1 },
    ],
    hostAgency: { id: "h1", name: "Horizon Travel Network" },
    ...overrides,
  };
}

// A driver as GET /api/v1/drivers lists them.
export function driverRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "dr1",
    name: "Dion Clarke",
    phone: "+1 242 555 0202",
    vehicle: "Chevrolet Suburban, 7 seats",
    plate: "NP 7710",
    status: "active",
    legsThisMonth: 11,
    nextLegOn: null,
    version: 1,
    ...overrides,
  };
}

// A ride as GET /api/v1/transport/legs lists it.
export function dayLegRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "l1",
    version: 1,
    transportBookingId: "t1",
    reference: "TR-1031",
    guestName: "Grace Albury",
    passengers: 4,
    direction: "arrival",
    serviceDate: "2027-03-14",
    pickupTime: "14:10",
    durationMinutes: 60,
    pickup: "LPIA arrivals",
    dropoff: "Westwind Villas, Cable Beach",
    status: "pending",
    driver: null as { id: string; name: string } | null,
    note: null as string | null,
    driverPayableMinor: null as number | null,
    ...overrides,
  };
}

// One leg of a transfer, as GET /api/v1/transport/bookings/:id returns it.
export function transferLegRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "l1",
    version: 1,
    direction: "arrival",
    serviceDate: "2026-03-14",
    pickupTime: "14:10",
    durationMinutes: 60,
    pickup: "LPIA arrivals",
    dropoff: "Westwind Villas, Cable Beach",
    status: "assigned",
    driver: {
      id: "dr1",
      name: "Dion Clarke",
      vehicle: "Chevrolet Suburban, 7 seats",
      plate: "NP 7710",
    } as object | null,
    note: null as string | null,
    driverPayableMinor: null as number | null,
    ...overrides,
  };
}

// Grace's transfer: the arrival (Mar 14, 2026) has Dion; the return (Mar 19) has no driver yet.
// The dates are in the past, so both legs can be marked done.
export function transferRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "t1",
    version: 1,
    status: "scheduled",
    reference: "TR-1031",
    requestId: "r1",
    guestName: "Grace Albury",
    transferType: "round_trip",
    pickup: "LPIA",
    dropoff: "Westwind Villas, Cable Beach",
    passengers: 4,
    bags: 6,
    requestedAt: "2026-03-01T13:52:00.000Z",
    quoteSentAt: "2026-03-01T20:02:00.000Z",
    acceptedAt: "2026-03-02T14:30:00.000Z",
    acceptedByName: "Simone Knowles",
    chargeMinor: 14000,
    currency: "USD",
    legs: [
      transferLegRecord(),
      transferLegRecord({
        id: "l2",
        direction: "departure",
        serviceDate: "2026-03-19",
        pickupTime: "11:00",
        pickup: "Westwind Villas, Cable Beach",
        dropoff: "LPIA departures",
        status: "pending",
        driver: null,
      }),
    ],
    tripBooking: null as object | null,
    expenses: [] as object[],
    attachments: [] as object[],
    figures: { driverPayableMinor: 0, expensesMinor: 0, profitMinor: 14000, missingPayables: 2 },
    completedOn: null as string | null,
    completionNotes: null as string | null,
    cancelledAt: null as string | null,
    cancelledByName: null as string | null,
    cancelReason: null as string | null,
    ...overrides,
  };
}

// GET /api/v1/transport/summary, with the design's own figures (p.38).
export function transportSummaryRecord(overrides: Record<string, unknown> = {}) {
  const week = (weekStart: string, chargeMinor = 0, pay = 0, expenses = 0) => ({
    weekStart,
    chargeMinor,
    driverPayableMinor: pay,
    expensesMinor: expenses,
    profitMinor: chargeMinor - pay - expenses,
    missingPay: 0,
  });
  const none = [0, 0, 0, 0, 0, 0, 0];
  return {
    currency: "USD",
    hasAnyRequests: true,
    requests: { open: 2, newToday: 1, quoted: 1 },
    awaitingPayment: {
      count: 1,
      next: { transportBookingId: "t9", guestName: "Sophie Laurent", date: "2026-12-09" },
    },
    upcomingLegs: { count: 9, withoutDriver: 1, firstWithoutDriverOn: "2026-12-18" },
    lastMonth: {
      month: "2026-11",
      trips: 31,
      chargeMinor: 458000,
      profitMinor: 166000,
      missingPay: 0,
      firstMissingId: null as string | null,
    },
    funnel: { requests: 64, quoted: 51, accepted: 37, completed: 29 },
    pickups: [none, none, none, none, none, [2, 5, 9, 7, 2, 1, 0], [0, 0, 0, 0, 0, 0, 1]],
    weeks: [
      week("2026-10-12", 80000, 42000, 9000),
      week("2026-10-19", 98000, 51000, 12000),
      week("2026-10-26", 71000, 38000, 7000),
      week("2026-11-02", 115000, 60000, 14000),
      week("2026-11-09", 105000, 56000, 11000),
      week("2026-11-16", 124000, 64000, 15000),
      week("2026-11-23", 50000, 60000, 1000),
      week("2026-11-30"),
    ],
    nextDay: {
      date: "2026-12-18",
      legs: [
        dayLegRecord({
          id: "l1",
          pickupTime: "07:15",
          guestName: "Andre Cartwright",
          driver: { id: "dr1", name: "Dion Clarke" },
          status: "assigned",
        }),
        dayLegRecord({ id: "l2", pickupTime: "14:10" }),
      ],
    } as object | null,
    ...overrides,
  };
}
