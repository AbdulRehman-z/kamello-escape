import { expect, test } from "bun:test";
import { formatCalendarDate, formatDateRange } from "@/lib/format";
import {
  formatMoney,
  formatMoneyChange,
  formatMoneyCompact,
  parseMoney,
  parseMoneyChange,
  toMoneyInput,
} from "@/lib/money";

test("parseMoney turns typed dollars into cents without floating point", () => {
  expect(parseMoney("6,840.5")).toBe(684050);
  expect(parseMoney(" $4980 ")).toBe(498000);
  expect(parseMoney("0.1")).toBe(10);
  expect(parseMoney("1,000,000,000.00")).toBe(100_000_000_000);
  for (const bad of ["", "abc", "4,98", "12.345", "1,2345", "-5"]) {
    expect(parseMoney(bad)).toBeNull();
  }
});

test("formatMoney shows cents as dollars", () => {
  expect(formatMoney(684050, "USD")).toBe("$6,840.50");
  expect(formatMoney(5, "USD")).toBe("$0.05");
  expect(formatMoney(100_000_000_000, "USD")).toBe("$1,000,000,000.00");
  expect(formatMoney(1205, "BSD")).toBe("BSD 12.05");
  expect(formatMoneyChange(14000, "USD")).toBe("+$140.00");
  expect(formatMoneyChange(-14000, "USD")).toBe("−$140.00");
  expect(toMoneyInput(684050)).toBe("6840.50");
});

test("calendar dates keep their day whatever the time zone", () => {
  expect(formatCalendarDate("2027-03-14")).toBe("Mar 14, 2027");
  expect(formatDateRange("2027-03-14", "2027-03-21")).toBe("Mar 14 – 21, 2027");
  expect(formatDateRange("2027-03-14", null)).toBe("Mar 14, 2027");
});

test("parseMoneyChange keeps the sign of a typed change", () => {
  expect(parseMoneyChange("-120.00")).toBe(-12000);
  expect(parseMoneyChange("−50")).toBe(-5000);
  expect(parseMoneyChange("+45.5")).toBe(4550);
  expect(parseMoneyChange("$1,000")).toBe(100000);
  for (const bad of ["", "-", "--5", "abc"]) expect(parseMoneyChange(bad)).toBeNull();
});

test("formatMoneyCompact shortens large amounts for charts", () => {
  expect(formatMoneyCompact(3260000)).toBe("$32.6K");
  expect(formatMoneyCompact(45000)).toBe("$450");
  expect(formatMoneyCompact(75760)).toBe("$757.60");
});
