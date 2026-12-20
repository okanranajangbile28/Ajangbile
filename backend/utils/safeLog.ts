type ProviderErrorShape = {
  name?: unknown;
  code?: unknown;
  status?: unknown;
  statusCode?: unknown;
  http_code?: unknown;
  response?: { status?: unknown };
  error?: { code?: unknown; http_code?: unknown };
};

const safeLabel = (
  value: unknown,
  maxLength = 39,
): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length <= maxLength && /^[A-Za-z][A-Za-z0-9_.-]*$/.test(trimmed)
    ? trimmed
    : undefined;
};

const safeCode = (value: unknown): string | undefined => {
  if (typeof value === 'number' && Number.isSafeInteger(value)) {
    return String(value);
  }
  return safeLabel(value);
};

const safeStatus = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isInteger(value) && value >= 100 && value <= 599
    ? value
    : undefined;

export const sanitizeErrorForLogs = (error: unknown) => {
  if (!error || typeof error !== 'object') return {};

  const candidate = error as ProviderErrorShape;
  const nested = candidate.error;
  const details = {
    ...(safeLabel(candidate.name) ? { name: safeLabel(candidate.name) } : {}),
    ...(safeCode(candidate.code ?? nested?.code)
      ? { code: safeCode(candidate.code ?? nested?.code) }
      : {}),
    ...(safeStatus(
      candidate.status ??
        candidate.statusCode ??
        candidate.http_code ??
        candidate.response?.status ??
        nested?.http_code,
    ) !== undefined
      ? {
          status: safeStatus(
            candidate.status ??
              candidate.statusCode ??
              candidate.http_code ??
              candidate.response?.status ??
              nested?.http_code,
          ),
        }
      : {}),
  };

  return details;
};

export const sanitizeOperationForLogs = (operation: unknown): string =>
  safeLabel(operation, 120) ?? 'application_operation';

export const logSafeError = (operation: string, error?: unknown): void => {
  const safeOperation = sanitizeOperationForLogs(operation);
  const details = sanitizeErrorForLogs(error);
  if (Object.keys(details).length) {
    console.error(`[${safeOperation}]`, details);
  } else {
    console.error(`[${safeOperation}]`);
  }
};

export const logSafeEvent = (operation: string): void => {
  console.info(`[${sanitizeOperationForLogs(operation)}]`);
};
