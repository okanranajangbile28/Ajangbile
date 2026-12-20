import { Request, Response, NextFunction } from 'express';

import AppError from '../utils/appError';
import { logSafeError } from '../utils/safeLog';

interface ErrorDetails {
  name?: string;
  message?: string;
  code?: number | string;
  statusCode?: number;
  status?: number | string;
  type?: string;
  isOperational?: boolean;
}

// Normalize HTTP error status codes.
const getStatusCode = (value: unknown): number => {
  if (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 400 &&
    value <= 599
  ) {
    return value;
  }

  return 500;
};

// Return safe default messages.
const getSafeMessage = (statusCode: number): string => {
  switch (statusCode) {
    case 400:
      return 'Invalid request. Please check your input.';
    case 401:
      return 'Authentication required. Please log in again.';
    case 403:
      return 'You do not have permission to perform this action.';
    case 404:
      return 'The requested resource was not found.';
    case 405:
      return 'This request method is not allowed.';
    case 409:
      return 'The request conflicts with an existing record.';
    case 413:
      return 'The request is too large.';
    case 415:
      return 'Unsupported content type.';
    case 422:
      return 'The submitted information is invalid.';
    case 429:
      return 'Too many requests. Please try again later.';
    case 502:
      return 'An external service is temporarily unavailable.';
    case 503:
      return 'Service temporarily unavailable. Please try again later.';
    default:
      return statusCode >= 500
        ? 'Something went wrong. Please try again later.'
        : 'The request could not be completed.';
  }
};

// Global error handler.
export default (
  err: ErrorDetails,
  _req: Request,
  res: Response,
  next: NextFunction,
): void => {
  // Avoid sending a second response.
  if (res.headersSent) {
    next(err);
    return;
  }

  let statusCode = getStatusCode(err?.statusCode ?? err?.status);

  let message = getSafeMessage(statusCode);

  // Invalid MongoDB identifiers.
  if (err?.name === 'CastError') {
    statusCode = 400;
    message = 'Invalid resource identifier.';
  }

  // Duplicate database records.
  else if (err?.code === 11000) {
    statusCode = 409;
    message = 'A record with these details already exists.';
  }

  // Database validation failures.
  else if (err?.name === 'ValidationError') {
    statusCode = 400;
    message = 'Invalid information. Please check your input.';
  }

  // Invalid authentication tokens.
  else if (
    err?.name === 'JsonWebTokenError' ||
    err?.name === 'NotBeforeError'
  ) {
    statusCode = 401;
    message = 'Invalid token. Please log in again.';
  }

  // Expired authentication tokens.
  else if (err?.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Your session has expired. Please log in again.';
  }

  // Malformed JSON.
  else if (err?.type === 'entity.parse.failed') {
    statusCode = 400;
    message = 'Invalid JSON request.';
  }

  // Oversized requests.
  else if (
    err?.type === 'entity.too.large' ||
    err?.code === 'LIMIT_FILE_SIZE'
  ) {
    statusCode = 413;
    message = 'The submitted data or file is too large.';
  }

  // Other upload validation errors.
  else if (err?.name === 'MulterError') {
    statusCode = 400;
    message = 'Invalid file upload.';
  }

  // Preserve safe, explicitly approved application messages.
  else if (err instanceof AppError && err.isOperational && statusCode < 500) {
    message = getSafeMessage(statusCode);
  }

  // Unexpected server errors.
  if (statusCode >= 500) {
    logSafeError('errorController.unhandled_error', err);
  }

  // Prevent caching of error responses.
  res.setHeader('Cache-Control', 'no-store');

  // Never expose stack traces, raw errors or database values.
  res.status(statusCode).json({
    status: statusCode >= 500 ? 'error' : 'fail',
    message,
  });
};
