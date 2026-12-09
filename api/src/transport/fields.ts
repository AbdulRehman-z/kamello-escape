import { z } from "zod";
import { todayInNassau } from "../dates";

export const RATE_LIMIT_MESSAGE =
  "Too many requests from this connection. Try again in 15 minutes.";
export const FIFTEEN_MINUTES = 15 * 60 * 1000;

// "14:10", 24-hour.
export const localTime = (message: string) =>
  z.string({ error: message }).regex(/^([01]\d|2[0-3]):[0-5]\d$/, message);

// A calendar date that is today or later in Nassau.
export const upcomingDate = (message: string) =>
  z.iso
    .date({ error: message })
    .refine((value) => value >= todayInNassau(), "Pick today or a later date.");

export const requiredText = (max: number, empty: string, tooLong: string) =>
  z.string({ error: empty }).trim().min(1, empty).max(max, tooLong);

// A blank value stores null.
export const optionalText = (max: number, tooLong: string) =>
  z
    .string()
    .trim()
    .max(max, tooLong)
    .transform((value) => value || null)
    .optional();
