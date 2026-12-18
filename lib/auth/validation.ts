import { z } from "zod";

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_REQUIREMENTS = "Use at least 8 characters, including a special character.";

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, "Password must be at least 8 characters")
  .regex(/[^\p{L}\p{N}\s]/u, "Password must contain at least one special character");

export const emailSchema = z
  .string()
  .email("Invalid email address")
  .toLowerCase();

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required"),
});
