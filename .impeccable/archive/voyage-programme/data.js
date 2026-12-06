// Sample data for the client portal design review. Amounts are integer cents (USD).
// It matches the admin prototype's client Tamika Rolle and booking KE-1048, but holds only what the
// client-safe /api/v1/me/... shapes return: no supplier costs, commission, driver payable or profit.
const TODAY = '2026-12-02';

const ME = { name: 'Tamika Rolle', first: 'Tamika', email: 'tamika.rolle@example.com', phone: '+1 242 555 0142', address: '14 Village Road, Nassau', verified: '2026-11-14' };
const AGENCY = { phone: '+1 242 555 0100', tel: 'tel:+12425550100', email: 'hello@kamello.example', hours: 'Mon–Fri, 9am–5pm Bahamas time' };

const TRIPS = [
  { ref: 'KE-1048', title: 'Western Caribbean cruise', type: 'Cruise', dest: 'Cozumel & Roatán', start: '2027-03-14', end: '2027-03-21', pax: 2, total: 684000, paid: 324900, status: 'Confirmed', agent: 'Simone Knowles' },
  { ref: 'KE-0987', title: 'Exuma birthday weekend', type: 'Resort', dest: 'Great Exuma', start: '2026-07-17', end: '2026-07-20', pax: 2, total: 212000, paid: 212000, status: 'Completed', agent: 'Jade Wilson' },
];

// KE-1048 components in the client shape. The supplier's internal payment status ("Partially paid") becomes "Booked".
const ITINERARY = [
  { type: 'Flight', when: 'Mar 13', title: 'Nassau (NAS) to Fort Lauderdale (FLL)', detail: 'Caribe Air · 2 adults', ref: 'CB7Q4M', dates: 'Sat, Mar 13, 2027', status: 'Confirmed' },
  { type: 'Hotel', when: 'Mar 13', title: 'Harbourline Suites, Fort Lauderdale', detail: 'Pre-cruise night · king room', ref: 'HLS-220931', dates: 'Mar 13 – 14, 2027', status: 'Booked' },
  { type: 'Cruise', when: 'Mar 14', title: 'Coral Serenade, 7 nights', detail: 'Coral Line Cruises · balcony cabin 8142', ref: 'CL-77812', dates: 'Mar 14 – 21, 2027', status: 'Booked' },
  { type: 'Transport', when: 'Mar 14', title: 'FLL airport to Port Everglades', detail: 'Private car', ref: 'TR-0233', dates: 'Sun, Mar 14, 2027', status: 'Being arranged' },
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

// Someone Tamika asks to pay for her, and the guest quote from the admin prototype's payment links.
const PAYER = { name: 'Jason Rolle', first: 'Jason', email: 'jason.rolle@example.com', expires: 'Dec 4, 8:30 PM' };
const QUOTE = { id: 'TR-0230', name: 'Mark Ellis', email: 'mark.ellis@example.com', kind: 'Arrival', from: 'Lynden Pindling International Airport (LPIA)', to: 'Paradise Island', date: '2026-12-12', time: '11:45', flight: 'CB 118 from Atlanta', pax: 2, bags: 3, amount: 9500, expires: 'Dec 5, 3:20 PM' };
