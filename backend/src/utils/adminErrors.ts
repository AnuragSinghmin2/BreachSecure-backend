import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../services/auth.service';

export interface AdminErrorBody {
  error: {
    code: string;
    message: string;
  };
}

export function adminError(code: string, message: string): AdminErrorBody {
  return { error: { code, message } };
}

export function statusToCode(status: number): string {
  if (status === 401) return 'UNAUTHORIZED';
  if (status === 403) return 'FORBIDDEN';
  if (status === 404) return 'NOT_FOUND';
  if (status === 409) return 'CONFLICT';
  if (status === 400 || status === 422) return 'VALIDATION_ERROR';
  return 'ERROR';
}

function isLegacyFailure(body: unknown): body is { success: false; message: string } {
  return Boolean(
    body &&
      typeof body === 'object' &&
      'success' in body &&
      (body as { success: unknown }).success === false &&
      'message' in body &&
      !('error' in body)
  );
}

export function adminResponseShape(_req: Request, res: Response, next: NextFunction): void {
  const originalJson = res.json.bind(res);
  res.json = ((body: unknown) => {
    if (isLegacyFailure(body) && res.statusCode >= 400) {
      return originalJson(adminError(statusToCode(res.statusCode), body.message));
    }
    return originalJson(body);
  }) as Response['json'];
  next();
}

export function adminErrorHandler(err: unknown, _req: Request, res: Response, next: NextFunction): void {
  if (res.headersSent) {
    next(err);
    return;
  }

  if (err instanceof ZodError) {
    const message = err.issues[0]?.message || 'Invalid request.';
    res.status(400).json(adminError('VALIDATION_ERROR', message));
    return;
  }

  if (err instanceof AppError) {
    res.status(err.statusCode).json(adminError(statusToCode(err.statusCode), err.message));
    return;
  }

  const status = typeof err === 'object' && err && 'status' in err ? Number((err as { status: number }).status) : 500;
  const message =
    err instanceof Error ? err.message : 'An unexpected error occurred.';
  res.status(status >= 400 ? status : 500).json(
    adminError(statusToCode(status >= 400 ? status : 500), status >= 500 ? 'An unexpected error occurred.' : message)
  );
}
