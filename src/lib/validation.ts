import { z } from "zod";

/** Shared validation schemas (client + server). */

export const emailSchema = z.email("Enter a valid email").trim().toLowerCase().max(200);
export const passwordSchema = z
  .string()
  .min(8, "At least 8 characters")
  .max(128)
  .regex(/[A-Za-z]/, "Include a letter")
  .regex(/[0-9]/, "Include a number");
export const phPhoneSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(/^(\+639|09)\d{9}$/, "Use a PH mobile number, e.g. 09171234567"))
  // Stored as 09XXXXXXXXX so one number can't register twice in two formats.
  .transform((v) => (v.startsWith("+63") ? "0" + v.slice(3) : v));

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(80),
  email: emailSchema,
  password: passwordSchema,
  referralCode: z.string().trim().max(40).optional().or(z.literal("")),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password").max(128),
  next: z.string().optional(),
});

export const addressSchema = z.object({
  label: z.string().trim().min(1).max(30).default("Home"),
  recipient: z.string().trim().min(2, "Recipient name required").max(80),
  phone: phPhoneSchema,
  line1: z.string().trim().min(3, "Street / building required").max(200),
  line2: z.string().trim().max(200).optional().or(z.literal("")),
  barangay: z.string().trim().min(2, "Barangay required").max(80),
  city: z.string().trim().min(2, "City / municipality required").max(80),
  province: z.string().trim().min(2, "Province required").max(80),
  region: z.string().trim().min(2, "Region required").max(80),
  postalCode: z.string().trim().regex(/^\d{4}$/, "4-digit postal code"),
  isDefault: z.coerce.boolean().optional(),
});
export type AddressInput = z.infer<typeof addressSchema>;

export const storeApplicationSchema = z.object({
  name: z.string().trim().min(3, "Store name too short").max(60),
  description: z.string().trim().max(1000).optional().or(z.literal("")),
  businessType: z.enum(["INDIVIDUAL", "SOLE_PROPRIETOR", "CORPORATION"]),
  businessName: z.string().trim().max(120).optional().or(z.literal("")),
  taxId: z.string().trim().max(40).optional().or(z.literal("")),
  businessAddress: z.string().trim().min(5, "Pickup address required").max(300),
  city: z.string().trim().min(2).max(80),
  province: z.string().trim().min(2).max(80),
});

export const riderApplicationSchema = z.object({
  vehicleType: z.enum(["MOTORCYCLE", "BICYCLE", "CAR", "VAN"]),
  plateNumber: z.string().trim().max(20).optional().or(z.literal("")),
  licenseNumber: z.string().trim().min(5, "Driver's license number required").max(30),
  serviceArea: z.string().trim().min(2, "Service area required").max(80),
});

export const pesoInput = z.coerce
  .number({ error: "Enter an amount" })
  .min(0, "Must be positive")
  .max(10_000_000)
  .transform((v) => Math.round(v * 100));

export const pageParam = z.coerce.number().int().min(1).max(10_000).catch(1);
