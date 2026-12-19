import { Request, Response, NextFunction } from 'express';
import { AppError } from '../services/auth.service';
import { logger } from '../utils/logger';
import { env } from '../config/env';
import { adminError, statusToCode } from '../utils/adminErrors';

export { AppError };

export function errorHandler(
  err: any,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  let statusCode = err instanceof AppError ? err.statusCode : err.status || 500;
  let message = err.message || 'Internal Server Error';

  // Handle MongoDB Duplicate Key Error (e.g. unique email or slug)
  if (err.code === 11000) {
    statusCode = 409;
    const fields = Object.keys(err.keyValue || {}).join(', ');
    message = `Duplicate field value entered for ${fields || 'resource'}. Please use another value.`;
  }

  // Handle Mongoose Validation Error
  if (err.name === 'ValidationError') {
    statusCode = 400;
    message = Object.values(err.errors || {})
      .map((val: any) => val.message)
      .join(', ');
  }

  // Handle Invalid JWT
  if (err.name === 'JsonWebTokenError') {
    statusCode = 401;
    message = 'Invalid authentication token.';
  }

  // Handle Expired JWT
  if (err.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Authentication token has expired.';
  }

  logger.error(`[Error] ${req.method} ${req.originalUrl} - Status: ${statusCode} - ${message}`);
  const isAdmin = req.originalUrl.startsWith('/api/admin');
  const showStack = !isAdmin && !env.IS_PRODUCTION && process.env.NODE_ENV !== 'test' && Boolean(err.stack);
  if (showStack) {
    logger.error(err.stack);
  }

  if (isAdmin) {
    res.status(statusCode).json(adminError(statusToCode(statusCode), message));
    return;
  }

  res.status(statusCode).json({
    success: false,
    message,
    ...(showStack ? { stack: err.stack } : {}),
  });
}
