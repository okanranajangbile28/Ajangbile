import { Response } from 'express';

import { logSafeError } from './safeLog';

interface SafeErrorShape {
  name?: unknown;
  code?: unknown;
  status?: unknown;
  statusCode?: unknown;
  type?: unknown;
}

const isHttpErrorStatus = (value: unknown): value is number =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= 400 &&
  value <= 599;

const getSafeStatusCode = (error: unknown): number => {
  if (!error || typeof error !== 'object') return 500;

  const candidate = error as SafeErrorShape;

  if (candidate.name === 'CastError' || candidate.name === 'ValidationError') {
    return 400;
  }

  if (candidate.code === 11000) return 409;

  if (
    candidate.name === 'JsonWebTokenError' ||
    candidate.name === 'TokenExpiredError' ||
    candidate.name === 'NotBeforeError'
  ) {
    return 401;
  }

  if (
    candidate.type === 'entity.parse.failed' ||
    candidate.type === 'entity.too.large' ||
    candidate.code === 'LIMIT_FILE_SIZE'
  ) {
    return candidate.type === 'entity.too.large' ||
      candidate.code === 'LIMIT_FILE_SIZE'
      ? 413
      : 400;
  }

  if (candidate.name === 'MulterError') return 400;

  const statusCode = candidate.statusCode ?? candidate.status;
  return isHttpErrorStatus(statusCode) ? statusCode : 500;
};

const getSafeMessage = (statusCode: number): string => {
  switch (statusCode) {
    case 400:
      return 'The request could not be processed. Check the submitted information and try again.';
    case 401:
      return 'Your session or authorization has expired. Please try again.';
    case 403:
      return 'You do not have permission to perform this action.';
    case 404:
      return 'The requested record could not be found.';
    case 409:
      return 'The request conflicts with the current record. Refresh and try again.';
    case 413:
      return 'The submitted file or request is too large.';
    case 415:
      return 'The submitted file type is not supported.';
    case 422:
      return 'The submitted information is invalid.';
    case 429:
      return 'Too many requests. Please wait and try again.';
    case 502:
    case 503:
      return 'A required service is temporarily unavailable. Please try again later.';
    default:
      return 'The request could not be completed. Please try again later.';
  }
};

export const sendSafeControllerError = (
  res: Response,
  error: unknown,
  operation: string,
): void => {
  const statusCode = getSafeStatusCode(error);

  logSafeError(operation, error);
  res.setHeader('Cache-Control', 'no-store');
  res.status(statusCode).json({
    success: false,
    message: getSafeMessage(statusCode),
  });
};
