import { z } from 'zod';
import { parseIsoDate } from '../domain/time.js';
import { brigadeNumberSchema, coreBrigadeSchema } from '../services/settings.js';

export { brigadeNumberSchema, coreBrigadeSchema };

export const MIN_YEAR = 2020;
export const MAX_YEAR = 2100;

export const dateSchema = z.string().refine((value) => {
  try {
    const { year } = parseIsoDate(value);
    return year >= MIN_YEAR && year <= MAX_YEAR;
  } catch {
    return false;
  }
}, "Sana YYYY-MM-DD ko'rinishida bo'lishi kerak");

export const shiftSchema = z.enum(['day', 'night']);
/** Exactly 24 hex chars, normalized to lowercase so string comparisons of ids are reliable. */
export const objectIdSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, "Noto'g'ri identifikator")
  .transform((v) => v.toLowerCase());

const MAX_QTY = 1e9;
export const qtyValueSchema = z.number().finite().min(0, "Miqdor manfiy bo'lishi mumkin emas").max(MAX_QTY).nullable();
export const qtyRecordSchema = z.record(objectIdSchema, qtyValueSchema).default({});
/** Opening balances may be negative (a shortage carried from a previous month); 0 is a real override. */
export const openingRecordSchema = z
  .record(objectIdSchema, z.number().finite().min(-MAX_QTY).max(MAX_QTY).nullable())
  .default({});

export const yearMonthSchema = z.object({
  year: z.coerce.number().int().min(MIN_YEAR).max(MAX_YEAR),
  month: z.coerce.number().int().min(1).max(12),
});

/** Passwords that meet the letter-and-digit rule but are the first ones anybody tries. */
const COMMON_PASSWORDS = new Set([
  'password1', 'password12', 'password123', 'qwerty123', 'qwerty1234', 'qwerty12345', 'qwertyui1', '12345678a', 'a1234567',
  'a12345678', 'abc12345', 'abcd1234', 'abcd12345', 'admin123', 'admin1234', 'admin12345', 'welcome1', 'welcome123', '1q2w3e4r',
  '1qaz2wsx', 'q1w2e3r4', 'zxcvbnm1', 'iloveyou1', 'letmein123', 'basaltium1', 'basaltium123', 'parol123', 'parol1234',
  'parol12345', 'salom123', 'salom1234', 'user1234', 'test1234', 'temp1234', 'qwe12345', 'asd12345', 'zaq12wsx',
]);

/** At least 8 characters with a letter and a digit, and not a well-known one; the cap keeps bcrypt (72 bytes) and the request size sane. */
export const passwordSchema = z
  .string()
  .min(8, "Parol kamida 8 belgidan iborat bo'lsin")
  .max(128)
  .regex(/[A-Za-zЀ-ӿ]/, "Parolda kamida bitta harf bo'lsin")
  .regex(/[0-9]/, "Parolda kamida bitta raqam bo'lsin")
  .refine((value) => !COMMON_PASSWORDS.has(value.toLowerCase()), "Bu parol juda oson topiladi, boshqasini tanlang");
export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Login kamida 3 belgi')
  .max(40)
  .regex(/^[a-z0-9._-]+$/, "Login faqat lotin harflari, raqam, '.', '_' yoki '-' dan iborat bo'lsin");
