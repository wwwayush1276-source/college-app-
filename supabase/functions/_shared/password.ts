import { z } from 'https://esm.sh/zod@3.24.2';

export const MIN_PASSWORD_LENGTH = 10;

export const PasswordSchema = z
  .string()
  .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`)
  .max(72, 'Password must be 72 characters or fewer');
