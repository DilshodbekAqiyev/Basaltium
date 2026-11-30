import type { NextFunction, Request, Response } from 'express';
import { ZodError, type ZodType } from 'zod';

export type ErrorCode =
  | 'VALIDATION'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'LOCKED'
  | 'RATE_LIMITED'
  | 'INTERNAL';

const STATUS: Record<ErrorCode, number> = {
  VALIDATION: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  LOCKED: 409,
  RATE_LIMITED: 429,
  INTERNAL: 500,
};

export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }

  get status(): number {
    return STATUS[this.code];
  }
}

export function ok<T>(res: Response, data: T, status = 200): void {
  res.status(status).json({ success: true, data });
}

export function parse<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new AppError('VALIDATION', "Ma'lumotlar noto'g'ri kiritilgan", result.error.issues);
  return result.data;
}

export function notFound(what = "Ma'lumot"): AppError {
  return new AppError('NOT_FOUND', `${what} topilmadi`);
}

// Express 5 forwards rejected promises from async handlers here.
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    res.status(err.status).json({ success: false, error: { message: err.message, code: err.code, details: err.details } });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({ success: false, error: { message: "Ma'lumotlar noto'g'ri kiritilgan", code: 'VALIDATION', details: err.issues } });
    return;
  }
  if (isDuplicateKey(err)) {
    res.status(409).json({ success: false, error: { message: 'Bunday yozuv allaqachon mavjud', code: 'CONFLICT' } });
    return;
  }
  if (bodyErrorType(err) === 'entity.too.large') {
    res.status(413).json({ success: false, error: { message: "So'rov hajmi juda katta", code: 'VALIDATION' } });
    return;
  }
  if (bodyErrorType(err) === 'entity.parse.failed') {
    res.status(400).json({ success: false, error: { message: "So'rov tanasi noto'g'ri", code: 'VALIDATION' } });
    return;
  }
  process.stderr.write(`[api] ${err instanceof Error ? (err.stack ?? err.message) : String(err)}\n`);
  res.status(500).json({ success: false, error: { message: 'Serverda kutilmagan xatolik', code: 'INTERNAL' } });
}

function isDuplicateKey(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000;
}

function bodyErrorType(err: unknown): string | undefined {
  return typeof err === 'object' && err !== null ? (err as { type?: string }).type : undefined;
}
