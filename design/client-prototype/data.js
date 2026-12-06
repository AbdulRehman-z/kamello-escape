// Sample data for the client portal design review. Amounts are integer cents (USD).
// It matches the admin prototype's client Tamika Rolle and booking KE-1048, but holds only what the
// client-safe /api/v1/me/... shapes return: no supplier costs, commission, driver payable or profit.
const TODAY = '2026-12-02';

const ME = { name: 'Tamika Rolle', first: 'Tamika', email: 'tamika.rolle@example.com', phone: '+1 242 555 0142', address: '14 Village Road, Nassau', verified: '2026-11-14' };
const AGENCY = { phone: '+1 242 555 0100', tel: 'tel:+12425550100', email: 'hello@kamello.example', hours: 'Mon–Fri, 9am–5pm Bahamas time' };

const TRIPS = [
  { ref: 'KE-1048', title: 'Western Caribbean cruise', type: 'Cruise', dest: 'Cozumel & Roatán', start: '2027-03-14', end: '2027-03-21', pax: 2, total: 684000, paid: 324900, status: 'Confirmed', agent: 'Simone Knowles' },
  { ref: 'KE-0987', title: 'Exuma birthday weekend', type: 'Resort', dest: 'Great Exuma', start: '2026-07-17', end: '2026-07-20', pax: 2, total: 212000, paid: 212000, status: 'Completed', agent: 'Jade Wilson' },
  // Pending: the agent is still confirming with suppliers, so there is no payment plan yet.
  { ref: 'KE-1061', title: 'Harbour Island long weekend', type: 'Resort', dest: 'Harbour Island', start: '2027-05-21', end: '2027-05-24', pax: 2, total: 186000, paid: 0, status: 'Pending', agent: 'Simone Knowles' },
  // Cancelled before any payment was taken.
  { ref: 'KE-0912', title: 'Bimini fishing weekend', type: 'Resort', dest: 'North Bimini', start: '2026-09-11', end: '2026-09-13', pax: 2, total: 98000, paid: 0, status: 'Cancelled', cancelled: '2026-08-20', agent: 'Jade Wilson' },
];

// KE-1048 components in the client shape. The supplier's internal payment status ("Partially paid") becomes "Booked".
const ITINERARY = [
  { type: 'Flight', title: 'Nassau (NAS) to Fort Lauderdale (FLL)', detail: 'Caribe Air · 2 adults', ref: 'CB7Q4M', dates: 'Sat, Mar 13, 2027', status: 'Confirmed' },
  { type: 'Hotel', title: 'Harbourline Suites, Fort Lauderdale', detail: 'Pre-cruise night · king room', ref: 'HLS-220931', dates: 'Mar 13 – 14, 2027', status: 'Booked' },
  { type: 'Cruise', title: 'Coral Serenade, 7 nights', detail: 'Coral Line Cruises · balcony cabin 8142', ref: 'CL-77812', dates: 'Mar 14 – 21, 2027', status: 'Booked' },
  { type: 'Transport', title: 'FLL airport to Port Everglades', detail: 'Private car', ref: 'TR-0233', dates: 'Sun, Mar 14, 2027', status: 'Being arranged' },
];

const TRAVELLERS = [
  { name: 'Tamika Rolle', type: 'Adult', lead: true },
  { name: 'Jason Rolle', type: 'Adult', lead: false },
];

// Only files the agent marked visible. The supplier invoice on KE-1048 is staff-only and never reaches this list.
const DOCS = [
  { id: 'd1', trip: 'KE-1048', name: 'Cruise confirmation, Coral Serenade.pdf', cat: 'Confirmation', size: '412 KB', date: '2026-11-15' },
  { id: 'd2', trip: 'KE-1048', name: 'Flight itinerary NAS to FLL.pdf', cat: 'Itinerary', size: '186 KB', date: '2026-11-15' },
  { id: 'd3', trip: 'KE-1048', name: 'Hotel voucher, Harbourline Suites.pdf', cat: 'Voucher', size: '128 KB', date: '2026-11-16' },
  { id: 'd4', trip: 'KE-1048', name: 'Travel Booking & Payment Authorization, signed.pdf', cat: 'Signed agreement', size: '902 KB', date: '2026-11-14' },
  { id: 'd5', trip: 'KE-0987', name: 'Coral Bay Resort voucher.pdf', cat: 'Voucher', size: '144 KB', date: '2026-06-03' },
];

// KE-1048: 30% deposit, rest over 4 biweekly installments. Same rows as the admin prototype.
const PLAN = [
  { n: 'Deposit', due: '2026-11-14', amount: 205200, paid: 205200, status: 'Paid' },
  { n: 'Installment 1 of 4', due: '2026-11-28', amount: 119700, paid: 119700, status: 'Paid' },
  { n: 'Installment 2 of 4', due: '2026-12-12', amount: 119700, paid: 0, status: 'Due soon' },
  { n: 'Installment 3 of 4', due: '2026-12-26', amount: 119700, paid: 0, status: 'Upcoming' },
  { n: 'Installment 4 of 4', due: '2027-01-09', amount: 119700, paid: 0, status: 'Upcoming' },
];
const PLAN_0987 = [
  { n: 'Deposit', due: '2026-04-02', amount: 63600, paid: 63600, status: 'Paid' },
  { n: 'Final payment', due: '2026-06-02', amount: 148400, paid: 148400, status: 'Paid' },
];

const PAYMENTS = [
  { ref: 'SB-7Q2K9D', receipt: 'R-2026-0412', trip: 'KE-1048', what: 'Installment 1 of 4', amount: 119700, card: 'Visa •• 4821', payer: 'Tamika Rolle', status: 'Paid', at: '2026-11-28 08:30', balanceAfter: 359100 },
  { ref: 'SB-6M1P3X', receipt: 'R-2026-0377', trip: 'KE-1048', what: 'Deposit', amount: 205200, card: 'Visa •• 4821', payer: 'Tamika Rolle', status: 'Paid', at: '2026-11-14 12:18', balanceAfter: 478800 },
  { ref: 'SB-5R8L2C', receipt: 'R-2026-0198', trip: 'KE-0987', what: 'Final payment', amount: 148400, card: 'Mastercard •• 1180', payer: 'Tamika Rolle', status: 'Paid', at: '2026-06-02 10:41', balanceAfter: 0 },
  { ref: 'SB-4K7N0A', receipt: 'R-2026-0102', trip: 'KE-0987', what: 'Deposit', amount: 63600, card: 'Mastercard •• 1180', payer: 'Tamika Rolle', status: 'Paid', at: '2026-04-02 15:07', balanceAfter: 148400 },
];

// Per-trip detail for Booking details (C07). Component statuses are already in the client shape.
const TRIP_DETAIL = {
  'KE-1048': { items: ITINERARY, people: TRAVELLERS, plan: PLAN },
  'KE-0987': {
    items: [
      { type: 'Resort', title: 'Coral Bay Resort, 3 nights', detail: 'Ocean-view room · breakfast included', ref: 'CBR-55310', dates: 'Jul 17 – 20, 2026', status: 'Confirmed' },
      { type: 'Transport', title: 'Exuma airport to Coral Bay Resort', detail: 'Private car', ref: 'TR-0161', dates: 'Fri, Jul 17, 2026', status: 'Confirmed' },
    ],
    people: TRAVELLERS,
    plan: PLAN_0987,
  },
  'KE-1061': {
    items: [
      { type: 'Flight', title: 'Nassau (NAS) to North Eleuthera (ELH)', detail: 'Pineapple Air · 2 adults', ref: '', dates: 'Fri, May 21, 2027', status: 'Being arranged' },
      { type: 'Resort', title: 'Pink Sands Cottages, 3 nights', detail: 'Garden cottage', ref: '', dates: 'May 21 – 24, 2027', status: 'Being arranged' },
    ],
    people: TRAVELLERS,
    plan: [],
  },
  'KE-0912': {
    items: [{ type: 'Resort', title: 'Bimini Bay Lodge, 2 nights', detail: 'Lodge room · fishing charter', ref: '', dates: 'Sep 11 – 13, 2026', status: 'Cancelled' }],
    people: TRAVELLERS,
    plan: [],
  },
};

// What each document's private preview (C09) shows.
const DOC_PREVIEW = {
  d1: { heading: 'Booking confirmation', issuer: 'Coral Line Cruises', rows: [['Booking', 'CL-77812'], ['Ship', 'Coral Serenade'], ['Sailing', 'Mar 14 – 21, 2027, 7 nights'], ['Cabin', '8142, balcony'], ['Guests', 'Tamika Rolle, Jason Rolle'], ['Embark', 'Port Everglades, from 11:00 AM'], ['All aboard', '3:30 PM']], note: 'Bring this confirmation and a valid passport for each guest to check-in.' },
  d2: { heading: 'Flight itinerary', issuer: 'Caribe Air', rows: [['Booking', 'CB7Q4M'], ['Flight', 'CB 412, Nassau (NAS) to Fort Lauderdale (FLL)'], ['Date', 'Sat, Mar 13, 2027'], ['Departs', '2:10 PM'], ['Arrives', '3:05 PM'], ['Passengers', 'Tamika Rolle, Jason Rolle'], ['Baggage', '1 checked bag each']], note: 'Online check-in opens 24 hours before departure.' },
  d3: { heading: 'Hotel voucher', issuer: 'Harbourline Suites', rows: [['Voucher', 'HLS-220931'], ['Hotel', 'Harbourline Suites, Fort Lauderdale'], ['Check-in', 'Sat, Mar 13, 2027, from 3:00 PM'], ['Check-out', 'Sun, Mar 14, 2027, by 11:00 AM'], ['Room', 'King room, 1 night'], ['Guests', 'Tamika Rolle, Jason Rolle']], note: 'Show this voucher at the front desk. Breakfast is not included.' },
  d4: { heading: 'Travel Booking & Payment Authorization', issuer: 'Ka’Mello Escapes', rows: [['Booking', 'KE-1048'], ['Client', 'Tamika Rolle'], ['Terms', 'Version 1.3'], ['Signed', 'Nov 14, 2026, 12:10 PM'], ['Trip total', '$6,840.00 USD'], ['Payment plan', '30% deposit, then 4 installments every two weeks']], note: 'Signed electronically. A copy was emailed to tamika.rolle@example.com.' },
  d5: { heading: 'Resort voucher', issuer: 'Coral Bay Resort', rows: [['Voucher', 'CBR-55310'], ['Resort', 'Coral Bay Resort, Great Exuma'], ['Check-in', 'Fri, Jul 17, 2026, from 3:00 PM'], ['Check-out', 'Mon, Jul 20, 2026, by 11:00 AM'], ['Room', 'Ocean-view room, breakfast included'], ['Guests', 'Tamika Rolle, Jason Rolle']], note: 'Show this voucher at check-in.' },
};

// Someone Tamika asks to pay for her, and the guest quote from the admin prototype's payment links.
const PAYER = { name: 'Jason Rolle', first: 'Jason', email: 'jason.rolle@example.com', expires: 'Dec 4, 8:30 PM' };
const QUOTE = { id: 'TR-0230', name: 'Mark Ellis', email: 'mark.ellis@example.com', kind: 'Arrival', from: 'Lynden Pindling International Airport (LPIA)', to: 'Paradise Island', date: '2026-12-12', time: '11:45', flight: 'CB 118 from Atlanta', pax: 2, bags: 3, amount: 9500, expires: 'Dec 5, 3:20 PM' };
