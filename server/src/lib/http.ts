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

export type MessageParams = Record<string, string | number>;

export class AppError extends Error {
  /** The client's translation key for `message` (the Uzbek text stays as the fallback), with its {placeholders}. */
  messageKey?: string;
  messageParams?: MessageParams;

  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }

  /** Names the translation of this error: `throw new AppError('LOCKED', 'Oy yopilgan').withKey('err.locked')`. */
  withKey(key: string, params?: MessageParams): this {
    this.messageKey = key;
    this.messageParams = params;
    return this;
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
  if (!result.success) throw new AppError('VALIDATION', "Ma'lumotlar noto'g'ri kiritilgan", result.error.issues).withKey('err.validation');
  return result.data;
}

export function notFound(what = "Ma'lumot", key = 'srv.nf.generic'): AppError {
  return new AppError('NOT_FOUND', `${what} topilmadi`).withKey(key);
}

// Express 5 forwards rejected promises from async handlers here.
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    res.status(err.status).json({
      success: false,
      error: { message: err.message, messageKey: err.messageKey, params: err.messageParams, code: err.code, details: err.details },
    });
    return;
  }
  if (err instanceof ZodError) {
    res
      .status(400)
      .json({ success: false, error: { message: "Ma'lumotlar noto'g'ri kiritilgan", messageKey: 'err.validation', code: 'VALIDATION', details: err.issues } });
    return;
  }
  if (isDuplicateKey(err)) {
    res.status(409).json({ success: false, error: { message: 'Bunday yozuv allaqachon mavjud', messageKey: 'err.duplicate', code: 'CONFLICT' } });
    return;
  }
  if (bodyErrorType(err) === 'entity.too.large') {
    res.status(413).json({ success: false, error: { message: "So'rov hajmi juda katta", messageKey: 'err.tooLarge', code: 'VALIDATION' } });
    return;
  }
  if (bodyErrorType(err) === 'entity.parse.failed') {
    res.status(400).json({ success: false, error: { message: "So'rov tanasi noto'g'ri", messageKey: 'err.badBody', code: 'VALIDATION' } });
    return;
  }
  process.stderr.write(`[api] ${err instanceof Error ? (err.stack ?? err.message) : String(err)}\n`);
  res.status(500).json({ success: false, error: { message: 'Serverda kutilmagan xatolik', messageKey: 'err.internal', code: 'INTERNAL' } });
}

function isDuplicateKey(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000;
}

function bodyErrorType(err: unknown): string | undefined {
  return typeof err === 'object' && err !== null ? (err as { type?: string }).type : undefined;
}
