// Sample data for the design review. Amounts are integer cents (USD).
const TODAY = '2026-12-02';

const CLIENTS = [
  { id: 'c01', name: 'Tamika Rolle', email: 'tamika.rolle@example.com', phone: '+1 242 555 0142', island: 'New Providence', ver: 'Approved', portal: 'Active', last: '2026-12-01' },
  { id: 'c02', name: 'Desmond Ferguson', email: 'd.ferguson@example.com', phone: '+1 242 555 0178', island: 'Grand Bahama', ver: 'Approved', portal: 'Active', last: '2026-11-28' },
  { id: 'c03', name: 'Kendra Knowles', email: 'kendra.knowles@example.com', phone: '+1 242 555 0119', island: 'New Providence', ver: 'Approved', portal: 'Active', last: '2026-12-02' },
  { id: 'c04', name: 'Andre Cartwright', email: 'andre.c@example.com', phone: '+1 242 555 0165', island: 'New Providence', ver: 'Approved', portal: 'Active', last: '2026-11-20' },
  { id: 'c05', name: 'Shanice Moss', email: 'shanice.moss@example.com', phone: '+1 242 555 0133', island: 'New Providence', ver: 'Approved', portal: 'Active', last: '2026-11-30' },
  { id: 'c06', name: 'Marcus Pinder', email: 'm.pinder@example.com', phone: '+1 242 555 0190', island: 'Abaco', ver: 'Pending', portal: 'Invited', last: '2026-12-02' },
  { id: 'c07', name: 'Latoya Bethel', email: 'latoya.bethel@example.com', phone: '+1 242 555 0127', island: 'New Providence', ver: 'Review', portal: 'Active', last: '2026-12-02' },
  { id: 'c08', name: 'Jerome Saunders', email: 'jsaunders@example.com', phone: '+1 242 555 0151', island: 'Eleuthera', ver: 'Approved', portal: 'Active', last: '2026-11-12' },
  { id: 'c09', name: 'Patrice Munnings', email: 'patrice.m@example.com', phone: '+1 242 555 0184', island: 'New Providence', ver: 'Approved', portal: 'Active', last: '2026-11-26' },
  { id: 'c10', name: 'Dwight Strachan', email: 'dwight.strachan@example.com', phone: '+1 242 555 0108', island: 'Grand Bahama', ver: 'Approved', portal: 'Active', last: '2026-11-19' },
  { id: 'c11', name: 'Alicia Major', email: 'alicia.major@example.com', phone: '+1 242 555 0146', island: 'New Providence', ver: 'Approved', portal: 'Active', last: '2026-12-01' },
  { id: 'c12', name: 'Cedric Thompson', email: 'cedric.t@example.com', phone: '+1 242 555 0172', island: 'Andros', ver: 'Approved', portal: 'Active', last: '2026-11-18' },
  { id: 'c13', name: 'Nadia Johnson', email: 'nadia.johnson@example.com', phone: '+1 242 555 0115', island: 'New Providence', ver: 'Approved', portal: 'Active', last: '2026-11-24' },
  { id: 'c14', name: 'Kirk Hanna', email: 'kirk.hanna@example.com', phone: '+1 242 555 0139', island: 'Long Island', ver: 'Approved', portal: 'Invite expired', last: '2026-11-10' },
  { id: 'c15', name: 'Renee Sweeting', email: 'renee.sweeting@example.com', phone: '+1 242 555 0161', island: 'New Providence', ver: 'Not started', portal: 'Not invited', last: '2026-12-02' },
];

const BOOKINGS = [
  { ref: 'KE-1048', client: 'Tamika Rolle', title: 'Western Caribbean cruise', type: 'Cruise', dest: 'Cozumel & Roatán', start: '2027-03-14', end: '2027-03-21', pax: 2, total: 684000, paid: 324900, status: 'Confirmed', supplier: 'Coral Line Cruises', owner: 'Simone K.' },
  { ref: 'KE-1047', client: 'Desmond Ferguson', title: 'Family week in Orlando', type: 'Package', dest: 'Orlando, FL', start: '2027-01-09', end: '2027-01-16', pax: 4, total: 932000, paid: 932000, status: 'Confirmed', supplier: 'Sunstate Vacations', owner: 'Jade W.' },
  { ref: 'KE-1046', client: 'Kendra Knowles', title: 'Anniversary in Santorini', type: 'Package', dest: 'Santorini, Greece', start: '2027-05-22', end: '2027-05-30', pax: 2, total: 1240000, paid: 372000, status: 'Pending', supplier: 'Aegean Escapes DMC', owner: 'Simone K.' },
  { ref: 'KE-1045', client: 'Andre Cartwright', title: 'Exuma long weekend', type: 'Resort', dest: 'Great Exuma', start: '2026-12-18', end: '2026-12-21', pax: 2, total: 286000, paid: 286000, status: 'Confirmed', supplier: 'Coral Bay Resort', owner: 'Jade W.' },
  { ref: 'KE-1044', client: 'Shanice Moss', title: "Montego Bay girls' trip", type: 'Resort', dest: 'Montego Bay, Jamaica', start: '2027-02-11', end: '2027-02-15', pax: 5, total: 745000, paid: 447000, status: 'Confirmed', supplier: 'Azure Bay Resort', owner: 'Simone K.' },
  { ref: 'KE-1043', client: 'Marcus Pinder', title: 'Dubai stopover', type: 'Hotel', dest: 'Dubai, UAE', start: '2027-04-02', end: '2027-04-06', pax: 2, total: 498000, paid: 0, status: 'Draft', supplier: 'Harbourline Suites', owner: 'Jade W.' },
  { ref: 'KE-1042', client: 'Latoya Bethel', title: 'Honeymoon in Saint Lucia', type: 'Resort', dest: 'Soufrière, Saint Lucia', start: '2027-06-05', end: '2027-06-12', pax: 2, total: 1060000, paid: 318000, status: 'Pending', supplier: 'Azure Bay Resort', owner: 'Simone K.' },
  { ref: 'KE-1041', client: 'Jerome Saunders', title: 'Christmas in New York', type: 'Hotel', dest: 'New York, NY', start: '2026-12-22', end: '2026-12-28', pax: 3, total: 564000, paid: 564000, status: 'Confirmed', supplier: 'Harbourline Suites', owner: 'Jade W.' },
  { ref: 'KE-1040', client: 'Patrice Munnings', title: 'Mediterranean cruise', type: 'Cruise', dest: 'Barcelona to Rome', start: '2027-07-10', end: '2027-07-17', pax: 2, total: 892000, paid: 267600, status: 'Confirmed', supplier: 'Coral Line Cruises', owner: 'Simone K.' },
  { ref: 'KE-1039', client: 'Dwight Strachan', title: 'Business trip to Miami', type: 'Hotel', dest: 'Miami, FL', start: '2026-11-16', end: '2026-11-19', pax: 1, total: 124000, paid: 124000, status: 'Completed', supplier: 'Harbourline Suites', owner: 'Jade W.' },
  { ref: 'KE-1038', client: 'Alicia Major', title: 'Cancún family break', type: 'Resort', dest: 'Cancún, Mexico', start: '2027-03-27', end: '2027-04-03', pax: 4, total: 818000, paid: 245400, status: 'Confirmed', supplier: 'Azure Bay Resort', owner: 'Simone K.' },
  { ref: 'KE-1037', client: 'Cedric Thompson', title: 'Bahamas weekend cruise', type: 'Cruise', dest: 'Nassau round trip', start: '2027-01-22', end: '2027-01-25', pax: 2, total: 396000, paid: 118800, status: 'Cancelled', supplier: 'Coral Line Cruises', owner: 'Jade W.' },
  { ref: 'KE-1036', client: 'Nadia Johnson', title: 'London and Paris', type: 'Package', dest: 'London & Paris', start: '2027-08-12', end: '2027-08-22', pax: 2, total: 1475000, paid: 442500, status: 'Confirmed', supplier: 'Atlas Rail & Tours', owner: 'Simone K.' },
  { ref: 'KE-1035', client: 'Kirk Hanna', title: 'Harbour Island retreat', type: 'Resort', dest: 'Harbour Island', start: '2027-01-29', end: '2027-02-01', pax: 2, total: 338000, paid: 101400, status: 'Pending', supplier: 'Coral Bay Resort', owner: 'Jade W.' },
];

// The booking used on every detail screen.
const FOCUS = 'KE-1048';

const COMPONENTS = [
  { type: 'Flight', desc: 'Nassau (NAS) to Fort Lauderdale (FLL), 2 adults', supplier: 'Caribe Air', ref: 'CB7Q4M', dates: 'Mar 13, 2027', status: 'Confirmed', cost: 61800 },
  { type: 'Hotel', desc: 'Pre-cruise night, king room', supplier: 'Harbourline Suites', ref: 'HLS-220931', dates: 'Mar 13 – 14, 2027', status: 'Booked', cost: 24600 },
  { type: 'Cruise', desc: 'Coral Serenade, 7 nights, balcony cabin 8142', supplier: 'Coral Line Cruises', ref: 'CL-77812', dates: 'Mar 14 – 21, 2027', status: 'Partially paid', cost: 512400 },
  { type: 'Transport', desc: 'FLL airport to Port Everglades, private car', supplier: "Ka'Mello Transport", ref: 'TR-0233', dates: 'Mar 14, 2027', status: 'Pending', cost: 9500 },
];

const PASSENGERS = [
  { name: 'Tamika Rolle', type: 'Adult', dob: '1988-04-17', lead: true, docs: 'Passport on file' },
  { name: 'Jason Rolle', type: 'Adult', dob: '1986-09-02', lead: false, docs: 'Passport on file' },
];

const DOCUMENTS = [
  { name: 'Cruise confirmation, Coral Serenade.pdf', cat: 'Confirmation', size: '412 KB', by: 'Simone K.', date: '2026-11-15', visible: true },
  { name: 'Flight itinerary NAS to FLL.pdf', cat: 'Itinerary', size: '186 KB', by: 'Simone K.', date: '2026-11-15', visible: true },
  { name: 'Hotel voucher, Harbourline Suites.pdf', cat: 'Voucher', size: '128 KB', by: 'Simone K.', date: '2026-11-16', visible: true },
  { name: 'Travel Booking & Payment Authorization, signed.pdf', cat: 'Signed agreement', size: '902 KB', by: 'Jade W.', date: '2026-11-14', visible: true },
  { name: 'Supplier invoice CL-77812.pdf', cat: 'Supplier record', size: '240 KB', by: 'Simone K.', date: '2026-11-15', visible: false },
];

// Payment plan for KE-1048: 30% deposit, rest over 4 biweekly installments.
const PLAN = [
  { n: 'Deposit', due: '2026-11-14', amount: 205200, paid: 205200, status: 'Paid' },
  { n: 'Installment 1 of 4', due: '2026-11-28', amount: 119700, paid: 119700, status: 'Paid' },
  { n: 'Installment 2 of 4', due: '2026-12-12', amount: 119700, paid: 0, status: 'Upcoming' },
  { n: 'Installment 3 of 4', due: '2026-12-26', amount: 119700, paid: 0, status: 'Upcoming' },
  { n: 'Installment 4 of 4', due: '2027-01-09', amount: 119700, paid: 0, status: 'Upcoming' },
];

const TRANSACTIONS = [
  { ref: 'SB-8H55TA', booking: 'KE-1044', who: 'Shanice Moss', kind: 'Installment', amount: 37250, method: 'Visa •• 3307', status: 'Pending', date: '2026-12-02 09:41' },
  { ref: 'SB-8F31C2', booking: 'KE-1046', who: 'Kendra Knowles', kind: 'Deposit', amount: 372000, method: 'Mastercard •• 1907', status: 'Captured', date: '2026-11-30 16:12' },
  { ref: 'SB-8D10NV', booking: 'TR-0219', who: 'Michelle Adderley', kind: 'Transport', amount: 18500, method: 'Visa •• 6620', status: 'Captured', date: '2026-11-29 10:05' },
  { ref: 'SB-7Q2K9D', booking: 'KE-1048', who: 'Tamika Rolle', kind: 'Installment', amount: 119700, method: 'Visa •• 4821', status: 'Captured', date: '2026-11-28 08:30' },
  { ref: 'SB-8G02LW', booking: 'KE-1038', who: 'Alicia Major', kind: 'Deposit', amount: 245400, method: 'Visa •• 0954', status: 'Captured', date: '2026-11-27 13:47' },
  { ref: 'SB-8E77RB', booking: 'KE-1042', who: 'Gregory Bethel (third-party payer)', kind: 'Deposit', amount: 318000, method: 'Amex •• 1005', status: 'Captured', date: '2026-11-25 19:20' },
  { ref: 'SB-8C44QM', booking: 'KE-1036', who: 'Nadia Johnson', kind: 'Deposit', amount: 442500, method: 'Mastercard •• 7713', status: 'Captured', date: '2026-11-22 11:02' },
  { ref: 'SB-8B93JK', booking: 'KE-1040', who: 'Patrice Munnings', kind: 'Installment', amount: 89200, method: 'Visa •• 2268', status: 'Failed', date: '2026-11-21 07:55' },
  { ref: 'SB-8A21FE', booking: 'KE-1037', who: 'Cedric Thompson', kind: 'Refund', amount: -79200, method: 'Visa •• 5512', status: 'Refunded', date: '2026-11-18 15:30' },
  { ref: 'SB-6M1P3X', booking: 'KE-1048', who: 'Tamika Rolle', kind: 'Deposit', amount: 205200, method: 'Visa •• 4821', status: 'Captured', date: '2026-11-14 12:18' },
  { ref: 'SB-89X0TT', booking: 'KE-1045', who: 'Andre Cartwright', kind: 'Final payment', amount: 200200, method: 'Mastercard •• 4410', status: 'Captured', date: '2026-11-10 17:44' },
  { ref: 'SB-88W4PL', booking: 'KE-1041', who: 'Jerome Saunders', kind: 'Final payment', amount: 394800, method: 'Visa •• 8836', status: 'Captured', date: '2026-11-06 09:12' },
];

const OVERDUE = [
  { who: 'Kirk Hanna', booking: 'KE-1035', n: 'Installment 1 of 3', due: '2026-11-15', amount: 78866, reminded: '2026-11-25', note: 'Two reminders sent' },
  { who: 'Patrice Munnings', booking: 'KE-1040', n: 'Installment 2 of 6', due: '2026-11-21', amount: 89200, reminded: '2026-11-28', note: 'Card declined Nov 21' },
  { who: 'Shanice Moss', booking: 'KE-1044', n: 'Installment 2 of 4', due: '2026-11-28', amount: 37250, reminded: '2026-11-29', note: 'Payment pending at gateway' },
  { who: 'Alicia Major', booking: 'KE-1038', n: 'Installment 1 of 4', due: '2026-11-30', amount: 143150, reminded: '2026-12-01', note: 'Reminder opened' },
];

const UPCOMING_DUE = [
  { who: 'Kendra Knowles', booking: 'KE-1046', n: 'Installment 1 of 4', due: '2026-12-07', amount: 217000 },
  { who: 'Nadia Johnson', booking: 'KE-1036', n: 'Installment 1 of 5', due: '2026-12-08', amount: 206500 },
  { who: 'Tamika Rolle', booking: 'KE-1048', n: 'Installment 2 of 4', due: '2026-12-12', amount: 119700 },
  { who: 'Latoya Bethel', booking: 'KE-1042', n: 'Installment 1 of 6', due: '2026-12-15', amount: 123667 },
];

const SUPPLIERS = [
  { name: 'Coral Line Cruises', cat: 'Cruise line', contact: 'Rita Vasquez', email: 'groups@coralline.example', bookings: 3, rule: '12% of fare' },
  { name: 'Azure Bay Resort', cat: 'Resort', contact: 'Owen Clarke', email: 'reservations@azurebay.example', bookings: 3, rule: '11% of room rate' },
  { name: 'Coral Bay Resort', cat: 'Resort', contact: 'Lisa Rahming', email: 'agents@coralbay.example', bookings: 2, rule: '12% of room rate' },
  { name: 'Aegean Escapes DMC', cat: 'Tour operator', contact: 'Nikos Pappas', email: 'trade@aegeanescapes.example', bookings: 1, rule: '10% of package' },
  { name: 'Sunstate Vacations', cat: 'Package', contact: 'Brian Holt', email: 'agents@sunstate.example', bookings: 1, rule: '9% of package' },
  { name: 'Harbourline Suites', cat: 'Hotel', contact: 'Maya Chen', email: 'trade@harbourline.example', bookings: 3, rule: '8% of room rate' },
  { name: 'Atlas Rail & Tours', cat: 'Tour operator', contact: 'Claire Dubois', email: 'partners@atlasrail.example', bookings: 1, rule: '10% of package' },
  { name: 'Caribe Air', cat: 'Airline', contact: 'Agency desk', email: 'agency@caribeair.example', bookings: 2, rule: 'No commission' },
  { name: 'Horizon Travel Network', cat: 'Host agency', contact: 'Paula Greene', email: 'support@horizontn.example', bookings: 0, rule: 'Takes 20% host share' },
];

const COMMISSIONS = [
  { booking: 'KE-1036', client: 'Nadia Johnson', supplier: 'Atlas Rail & Tours', base: 1380000, rule: '10%', gross: 138000, host: 27600, status: 'Pending', expected: '2027-08-30' },
  { booking: 'KE-1040', client: 'Patrice Munnings', supplier: 'Coral Line Cruises', base: 790000, rule: '12%', gross: 94800, host: 18960, status: 'Pending', expected: '2027-07-31' },
  { booking: 'KE-1046', client: 'Kendra Knowles', supplier: 'Aegean Escapes DMC', base: 1180000, rule: '10%', gross: 118000, host: 23600, status: 'Pending', expected: '2027-06-15' },
  { booking: 'KE-1038', client: 'Alicia Major', supplier: 'Azure Bay Resort', base: 760000, rule: '11%', gross: 83600, host: 16720, status: 'Pending', expected: '2027-04-20' },
  { booking: 'KE-1048', client: 'Tamika Rolle', supplier: 'Coral Line Cruises', base: 598000, rule: '12%', gross: 71760, host: 14352, status: 'Pending', expected: '2027-04-05' },
  { booking: 'KE-1044', client: 'Shanice Moss', supplier: 'Azure Bay Resort', base: 745000, rule: 'Fixed $600', gross: 60000, host: 12000, status: 'Pending', expected: '2027-03-01' },
  { booking: 'KE-1047', client: 'Desmond Ferguson', supplier: 'Sunstate Vacations', base: 880000, rule: '9%', gross: 79200, host: 15840, status: 'Received', expected: '2026-11-30' },
  { booking: 'KE-1041', client: 'Jerome Saunders', supplier: 'Harbourline Suites', base: 520000, rule: '8%', gross: 41600, host: 8320, status: 'Received', expected: '2026-11-25' },
  { booking: 'KE-1045', client: 'Andre Cartwright', supplier: 'Coral Bay Resort', base: 286000, rule: '12%', gross: 34320, host: 6864, status: 'Received', expected: '2026-11-20' },
  { booking: 'KE-1039', client: 'Dwight Strachan', supplier: 'Harbourline Suites', base: 124000, rule: 'Fixed $90', gross: 9000, host: 1800, status: 'Received', expected: '2026-11-22' },
];

const TRANSPORT_REQUESTS = [
  { id: 'TR-0231', name: 'Grace Albury', kind: 'Round trip', route: 'LPIA ↔ Westwind Villas, Cable Beach', date: '2026-12-18', time: '14:10', flight: 'CB 214 from Miami', pax: 4, bags: 6, status: 'New', received: '2026-12-02 08:52' },
  { id: 'TR-0230', name: 'Mark Ellis', kind: 'Arrival', route: 'LPIA → Paradise Island', date: '2026-12-12', time: '11:45', flight: 'CB 118 from Atlanta', pax: 2, bags: 3, status: 'Quoted', received: '2026-12-01 15:20' },
  { id: 'TR-0229', name: 'Sophie Laurent', kind: 'Departure', route: 'Downtown Nassau → LPIA', date: '2026-12-09', time: '06:30', flight: 'CB 305 to Toronto', pax: 1, bags: 2, status: 'Accepted', received: '2026-11-30 10:14' },
  { id: 'TR-0228', name: 'Andre Cartwright', kind: 'Round trip', route: 'Lyford Cay ↔ LPIA', date: '2026-12-18', time: '07:15', flight: 'Exuma connection', pax: 2, bags: 2, status: 'Paid', received: '2026-11-21 12:40' },
  { id: 'TR-0226', name: 'Jerome Saunders', kind: 'Departure', route: 'Gregory Town → North Eleuthera Airport', date: '2026-12-22', time: '05:45', flight: 'CB 402 to New York', pax: 3, bags: 4, status: 'Paid', received: '2026-11-18 09:02' },
  { id: 'TR-0227', name: 'Darnell Russell', kind: 'Private transfer', route: 'Nassau Cruise Port → Clifton Heritage Park', date: '2026-12-05', time: '09:00', flight: 'Cruise call', pax: 6, bags: 0, status: 'Expired', received: '2026-11-19 17:31' },
  { id: 'TR-0219', name: 'Michelle Adderley', kind: 'Arrival', route: 'LPIA → Love Beach', date: '2026-11-29', time: '13:20', flight: 'CB 122 from Charlotte', pax: 2, bags: 3, status: 'Completed', received: '2026-11-20 11:11' },
];

const DRIVERS = [
  { name: 'Ricardo Fox', phone: '+1 242 555 0201', vehicle: 'Toyota HiAce, 12 seats', plate: 'NP 4821', status: 'Active', legs: 14 },
  { name: 'Dion Clarke', phone: '+1 242 555 0202', vehicle: 'Chevrolet Suburban, 7 seats', plate: 'NP 7710', status: 'Active', legs: 11 },
  { name: 'Keno Smith', phone: '+1 242 555 0203', vehicle: 'Honda Odyssey, 7 seats', plate: 'NP 3094', status: 'Active', legs: 9 },
  { name: 'Vernon Pratt', phone: '+1 242 555 0204', vehicle: 'Ford Transit, 14 seats', plate: 'NP 5562', status: 'Off this week', legs: 3 },
];

const LEGS_DEC18 = [
  { time: '07:15', req: 'TR-0228', who: 'Andre Cartwright', route: 'Lyford Cay → LPIA', pax: 2, driver: 'Dion Clarke', ends: '08:05' },
  { time: '09:20', req: 'TR-0222', who: 'Bianca Neely', route: 'LPIA → Paradise Island', pax: 2, driver: 'Keno Smith', ends: '10:20' },
  { time: '13:30', req: 'TR-0225', who: 'Owen Rahming', route: 'Cable Beach → LPIA', pax: 3, driver: 'Ricardo Fox', ends: '14:20' },
  { time: '14:10', req: 'TR-0231', who: 'Grace Albury', route: 'LPIA → Westwind Villas, Cable Beach', pax: 4, driver: '', ends: '15:10' },
  { time: '17:40', req: 'TR-0224', who: 'Kayla Ingraham', route: 'Paradise Island → LPIA', pax: 2, driver: 'Dion Clarke', ends: '18:40' },
];

const VERIFICATIONS = [
  { who: 'Marcus Pinder', role: 'Client', booking: 'KE-1043', status: 'Pending', ref: 'dv_ses_9c41e7', started: '2026-12-02 10:12', done: '' },
  { who: 'Latoya Bethel', role: 'Client', booking: 'KE-1042', status: 'Review', ref: 'dv_ses_8f2a10', started: '2026-12-02 07:48', done: '2026-12-02 07:55' },
  { who: 'Mark Ellis', role: 'Transport guest', booking: 'TR-0230', status: 'Not started', ref: '', started: '', done: '' },
  { who: 'Gregory Bethel', role: 'Third-party payer', booking: 'KE-1042', status: 'Approved', ref: 'dv_ses_7d03bc', started: '2026-11-25 19:02', done: '2026-11-25 19:09' },
  { who: 'Unnamed payer', role: 'Third-party payer', booking: 'KE-1043', status: 'Declined', ref: 'dv_ses_7a9921', started: '2026-11-24 22:10', done: '2026-11-24 22:16' },
  { who: 'Kendra Knowles', role: 'Client', booking: 'KE-1046', status: 'Approved', ref: 'dv_ses_6e5512', started: '2026-11-30 15:40', done: '2026-11-30 15:47' },
  { who: 'Alicia Major', role: 'Client', booking: 'KE-1038', status: 'Approved', ref: 'dv_ses_6b0284', started: '2026-11-27 13:20', done: '2026-11-27 13:29' },
  { who: 'Sophie Laurent', role: 'Transport guest', booking: 'TR-0229', status: 'Expired', ref: 'dv_ses_69f6c1', started: '2026-11-30 10:30', done: '' },
];

const RISK = [
  { txn: 'SB-8H55TA', who: 'Shanice Moss', booking: 'KE-1044', amount: 37250, flags: ['Cardholder name differs', 'New card'], detail: 'Gateway returned cardholder "S. MOSS-CLARKE". Client profile name is "Shanice Moss".', status: 'Open', age: '3 hours' },
  { txn: 'SB-8E77RB', who: 'Gregory Bethel for Latoya Bethel', booking: 'KE-1042', amount: 318000, flags: ['Third-party payer'], detail: 'Payer verified by Didit on Nov 25. Booking client verification is in review.', status: 'Held', age: '7 days' },
  { txn: 'SB-8B93JK', who: 'Patrice Munnings', booking: 'KE-1040', amount: 89200, flags: ['Declined by issuer'], detail: 'Issuer declined. Client asked to retry with another card.', status: 'Released', age: '11 days' },
];

const AUTHS = [
  { who: 'Shanice Moss', booking: 'KE-1044', amount: 37250, terms: 'v1.3', at: '2026-12-02 09:40', txn: 'SB-8H55TA', mode: 'Manual checkout' },
  { who: 'Kendra Knowles', booking: 'KE-1046', amount: 372000, terms: 'v1.3', at: '2026-11-30 16:11', txn: 'SB-8F31C2', mode: 'Manual checkout' },
  { who: 'Michelle Adderley', booking: 'TR-0219', amount: 18500, terms: 'v1.3', at: '2026-11-29 10:04', txn: 'SB-8D10NV', mode: 'Payment link' },
  { who: 'Tamika Rolle', booking: 'KE-1048', amount: 119700, terms: 'v1.3', at: '2026-11-28 08:29', txn: 'SB-7Q2K9D', mode: 'Manual checkout' },
  { who: 'Alicia Major', booking: 'KE-1038', amount: 245400, terms: 'v1.3', at: '2026-11-27 13:46', txn: 'SB-8G02LW', mode: 'Manual checkout' },
  { who: 'Gregory Bethel', booking: 'KE-1042', amount: 318000, terms: 'v1.3', at: '2026-11-25 19:18', txn: 'SB-8E77RB', mode: 'Third-party payer' },
  { who: 'Nadia Johnson', booking: 'KE-1036', amount: 442500, terms: 'v1.2', at: '2026-11-22 11:01', txn: 'SB-8C44QM', mode: 'Manual checkout' },
];

const NOTIFICATIONS = [
  { kind: 'Payments', icon: 'card', tone: 'ok', title: 'Kendra Knowles paid the $3,720.00 deposit on KE-1046', when: '2 hours ago', unread: true },
  { kind: 'Verification', icon: 'shield', tone: 'info', title: 'Didit returned “review” for Latoya Bethel', when: '3 hours ago', unread: true },
  { kind: 'Payments', icon: 'alert', tone: 'bad', title: 'Shanice Moss: $372.50 left on an installment, 4 days overdue', when: 'Today, 07:00', unread: true },
  { kind: 'Transport', icon: 'car', tone: 'gold', title: 'New round-trip request from Grace Albury for Dec 18', when: '5 hours ago', unread: true },
  { kind: 'Payments', icon: 'alert', tone: 'warn', title: 'Gateway event for SB-8H55TA held for risk review', when: '5 hours ago', unread: false },
  { kind: 'Transport', icon: 'check', tone: 'ok', title: 'Sophie Laurent accepted quote TR-0229 ($65.00)', when: 'Yesterday, 16:20', unread: false },
  { kind: 'Payments', icon: 'x', tone: 'bad', title: 'Card declined for Patrice Munnings ($892.00, KE-1040)', when: 'Nov 21', unread: false },
  { kind: 'Clients', icon: 'mail', tone: 'mute', title: 'Portal invitation for Kirk Hanna expired unused', when: 'Nov 10', unread: false },
];

const ADMINS = [
  { name: 'Simone Knowles', email: 'simone@kamello.example', role: 'Privileged admin', mfa: true, last: 'Active now', status: 'Active' },
  { name: 'Jade Wilson', email: 'jade@kamello.example', role: 'Admin', mfa: true, last: 'Today, 09:14', status: 'Active' },
  { name: 'Terrence Moss', email: 'terrence@kamello.example', role: 'Admin', mfa: false, last: 'Nov 27', status: 'Active' },
  { name: 'Ashley Pratt', email: 'ashley@kamello.example', role: 'Admin', mfa: false, last: 'Oct 2', status: 'Deactivated' },
];

const AUDIT = [
  { at: '2026-12-02 10:31', actor: 'Simone Knowles', action: 'Held fulfillment', target: 'Risk review SB-8H55TA', ip: '196.0.112.24' },
  { at: '2026-12-02 09:58', actor: 'Jade Wilson', action: 'Sent reminder', target: 'KE-1044 installment 2 of 4', ip: '196.0.112.31' },
  { at: '2026-12-02 09:12', actor: 'Simone Knowles', action: 'Created client', target: 'Renee Sweeting', ip: '196.0.112.24' },
  { at: '2026-12-01 17:45', actor: 'System', action: 'Webhook processed', target: 'Gateway event evt_31c2 (SB-8F31C2)', ip: 'Gateway' },
  { at: '2026-12-01 16:02', actor: 'Jade Wilson', action: 'Changed document visibility', target: 'KE-1048 hotel voucher: visible', ip: '196.0.112.31' },
  { at: '2026-12-01 11:20', actor: 'Simone Knowles', action: 'Edited booking total', target: 'KE-1046: $12,150.00 to $12,400.00', ip: '196.0.112.24' },
  { at: '2026-11-30 08:00', actor: 'System', action: 'Nightly backup completed', target: 'Database, 1.2 GB', ip: 'Scheduler' },
  { at: '2026-11-29 14:37', actor: 'Simone Knowles', action: 'Revoked sessions', target: 'Ashley Pratt', ip: '196.0.112.24' },
];

// Chart series
const WEEKS = ['Sep 7', 'Sep 14', 'Sep 21', 'Sep 28', 'Oct 5', 'Oct 12', 'Oct 19', 'Oct 26', 'Nov 2', 'Nov 9', 'Nov 16', 'Nov 23'];
const COLLECTED_K = [3.1, 4.6, 2.8, 5.2, 3.9, 6.9, 4.1, 5.8, 5.1, 6.9, 4.8, 6.4];
const SCHEDULED_K = [3.6, 4.8, 3.4, 5.6, 4.4, 6.6, 4.9, 6.2, 5.6, 7.4, 5.9, 7.0];
const MONTHS = ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const BOOKINGS_BY_STATUS = [
  { name: 'Confirmed', values: [12, 15, 11, 18, 21, 6] },
  { name: 'Pending', values: [4, 5, 6, 5, 7, 3] },
  { name: 'Draft', values: [2, 1, 3, 2, 2, 2] },
  { name: 'Cancelled', values: [1, 0, 1, 2, 1, 0] },
];
const COMMISSION_MONTHLY = { gross: [4.2, 5.1, 3.8, 6.4, 7.2, 5.9], host: [0.84, 1.02, 0.76, 1.28, 1.44, 1.18] };
const COMMISSION_BY_CAT = [
  { name: 'Cruise', value: 1168 },
  { name: 'Resort', value: 1094 },
  { name: 'Package', value: 1738 },
  { name: 'Hotel', value: 333 },
];
const TRANSPORT_FUNNEL = [
  { name: 'Requests', value: 64 }, { name: 'Quoted', value: 51 }, { name: 'Accepted', value: 37 }, { name: 'Paid', value: 33 }, { name: 'Completed', value: 29 },
];
const PICKUP_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const PICKUP_SLOTS = ['5–8', '8–11', '11–14', '14–17', '17–20', '20–23'];
const PICKUP_HEAT = [
  [2, 1, 2, 1, 1, 0], [1, 1, 2, 1, 0, 0], [1, 2, 3, 2, 1, 0], [2, 2, 4, 3, 2, 1],
  [3, 4, 7, 6, 3, 1], [2, 5, 9, 7, 2, 1], [3, 3, 5, 6, 4, 0],
];
const TRANSPORT_WEEKS = ['Oct 12', 'Oct 19', 'Oct 26', 'Nov 2', 'Nov 9', 'Nov 16', 'Nov 23', 'Nov 30'];
const TRANSPORT_STACK = [
  { name: 'Driver payable', values: [420, 510, 380, 600, 560, 640, 590, 310] },
  { name: 'Expenses', values: [90, 120, 70, 140, 110, 150, 130, 60] },
  { name: 'Estimated profit', values: [290, 350, 260, 410, 380, 450, 420, 215] },
];
const AGING = [
  { name: '1–7 days', amount: 180400, count: 2 },
  { name: '8–30 days', amount: 168066, count: 2 },
  { name: '31–60 days', amount: 0, count: 0 },
  { name: 'Over 60 days', amount: 0, count: 0 },
];
const DUE_WEEKS = ['Nov 30', 'Dec 7', 'Dec 14', 'Dec 21', 'Dec 28', 'Jan 4'];
// Dollars due per day (Mon to Sun) for the next six weeks.
const DUE_HEAT = [
  [0, 0, 0, 0, 0, 0, 0],
  [2170, 2065, 0, 0, 0, 1197, 0],
  [0, 1237, 0, 846, 0, 0, 0],
  [0, 0, 1490, 0, 0, 3120, 0],
  [0, 1197, 0, 0, 2170, 0, 0],
  [0, 0, 846, 0, 0, 1197, 0],
];
const VERIF_WEEKS = ['Oct 19', 'Oct 26', 'Nov 2', 'Nov 9', 'Nov 16', 'Nov 23', 'Nov 30'];
const VERIF_APPROVED = [5, 7, 4, 8, 6, 9, 4];
const VERIF_FAILED = [1, 0, 2, 1, 1, 2, 1];
const REPORT_MONTHS = ['Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov'];
const REPORT_BOOKED_K = [48.2, 61.5, 55.0, 72.4, 80.9, 94.3];
const REPORT_COLLECTED_K = [31.0, 38.6, 41.2, 47.9, 55.3, 62.8];
const REPORT_REFUNDS_K = [0.0, 1.2, 0.0, 2.4, 0.6, 0.8];

// Installment plan for KE-1044, used on the installment details screen.
const PLAN_1044 = [
  { n: 'Deposit (30%)', due: '2026-10-31', amount: 223500, paid: 223500, status: 'Paid' },
  { n: 'Installment 1 of 4', due: '2026-11-14', amount: 130375, paid: 130375, status: 'Paid' },
  { n: 'Installment 2 of 4', due: '2026-11-28', amount: 130375, paid: 93125, status: 'Overdue' },
  { n: 'Installment 3 of 4', due: '2026-12-12', amount: 130375, paid: 0, status: 'Upcoming' },
  { n: 'Installment 4 of 4', due: '2026-12-26', amount: 130375, paid: 0, status: 'Upcoming' },
];
