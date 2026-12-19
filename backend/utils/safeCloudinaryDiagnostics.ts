export type CloudinaryDiagnosticCategory =
  | 'configuration'
  | 'network'
  | 'account restriction'
  | 'unsupported feature'
  | 'provider rejection or request implementation'
  | 'SDK implementation'
  | 'test assertion'
  | 'unknown';

export interface SafeCloudinaryDiagnostic {
  operation: string;
  category: CloudinaryDiagnosticCategory;
  confidence: 'provider-confirmed' | 'local-confirmed' | 'likely' | 'undetermined';
  httpStatus?: number;
  providerErrorCode?: string | number;
  sdkErrorCode?: string;
  networkCode?: string;
  message: string;
  configurationSettings?: string[];
}

const asRecord = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : undefined;

const collectErrorNodes = (error: unknown): Record<string, unknown>[] => {
  const nodes: Record<string, unknown>[] = [];
  const pending: unknown[] = [error];
  const seen = new Set<unknown>();

  while (pending.length > 0 && nodes.length < 12) {
    const value = pending.shift();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    const node = asRecord(value);
    if (!node) continue;
    nodes.push(node);

    for (const key of ['cause', 'error', 'response', 'data', 'body', 'diagnosticDetails']) {
      if (node[key]) pending.push(node[key]);
    }
    if (Array.isArray(node.errors)) pending.push(...node.errors.slice(0, 4));
  }

  return nodes;
};

const getHttpStatus = (nodes: Record<string, unknown>[]): number | undefined => {
  for (const node of nodes) {
    const response = asRecord(node.response);
    const candidates = [
      node.http_code,
      node.statusCode,
      node.status,
      response?.status,
    ];
    for (const candidate of candidates) {
      if (typeof candidate === 'number' && Number.isInteger(candidate)) return candidate;
    }
  }
  return undefined;
};

const getNetworkCode = (nodes: Record<string, unknown>[]): string | undefined => {
  for (const node of nodes) {
    const candidates = [node.code, node.errno, node.syscall];
    for (const candidate of candidates) {
      if (
        typeof candidate === 'string' &&
        /^(?:EAI_AGAIN|ENOTFOUND|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|ERR_NETWORK|UND_ERR_CONNECT_TIMEOUT)$/i.test(
          candidate,
        )
      ) {
        return candidate.toUpperCase();
      }
    }
  }
  return undefined;
};

const getProviderCode = (
  nodes: Record<string, unknown>[],
): string | number | undefined => {
  for (const node of nodes) {
    const nestedError = asRecord(node.error);
    for (const candidate of [
      node.providerErrorCode,
      node.provider_code,
      node.error_code,
      !(node instanceof Error) ? node.code : undefined,
      nestedError?.code,
    ]) {
      if (
        (typeof candidate === 'string' && /^[A-Za-z0-9_.-]{1,64}$/.test(candidate)) ||
        (typeof candidate === 'number' && Number.isFinite(candidate))
      ) {
        return candidate;
      }
    }
  }
  return undefined;
};

const getSdkCode = (
  nodes: Record<string, unknown>[],
  networkCode?: string,
  providerErrorCode?: string | number,
): string | undefined => {
  for (const node of nodes) {
    for (const candidate of [node.code, node.errno]) {
      if (
        typeof candidate === 'string' &&
        candidate !== networkCode &&
        candidate !== providerErrorCode &&
        /^[A-Za-z0-9_.-]{1,64}$/.test(candidate)
      ) {
        return candidate;
      }
    }
  }
  return undefined;
};

const getMessage = (nodes: Record<string, unknown>[]): string => {
  const messages: string[] = [];
  for (const node of nodes) {
    for (const key of ['providerMessage', 'message', 'description', 'detail']) {
      if (typeof node[key] === 'string' && node[key].trim()) {
        messages.push(node[key] as string);
      }
    }
  }
  return messages.sort((a, b) => b.length - a.length)[0] || '';
};

const redactExactValues = (message: string, sensitiveValues: string[]): string => {
  let safe = message;
  for (const value of sensitiveValues.filter(Boolean).sort((a, b) => b.length - a.length)) {
    if (value.length >= 4) safe = safe.split(value).join('[redacted]');
  }
  return safe;
};

export const sanitizeCloudinaryDiagnosticMessage = (
  message: string,
  sensitiveValues: string[] = [],
): string => {
  let safe = redactExactValues(message, sensitiveValues);
  safe = safe
    .replace(/https?:\/\/[^\s"'<>]+/gi, '[URL redacted]')
    .replace(/\b(api[_-]?key|api[_-]?secret|signature|token|password|secret|authorization)\s*[=:]\s*[^\s&,;]+/gi, '$1=[redacted]')
    .replace(/temporary-security-test\/[A-Za-z0-9_./-]+/gi, '[dummy asset ID redacted]')
    .replace(/private-legacy\/[A-Za-z0-9_./-]+/gi, '[asset ID redacted]')
    .replace(/\b[a-f0-9]{32,}\b/gi, '[identifier redacted]')
    .replace(/\b[A-Za-z]:\\[^\s"'<>]+/g, '[local path redacted]')
    .replace(/(?:^|\s)\/(?:tmp|var|home|Users|opt|app)\/[^\s"'<>]+/gi, ' [local path redacted]')
    .replace(/\b[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}\b/g, '[email redacted]')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d{1,5})?\b/g, '[host redacted]')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (!safe) return 'No safe provider message was available.';
  return safe.slice(0, 240);
};

export const buildSafeCloudinaryDiagnostic = (
  operation: string,
  error: unknown,
  options: {
    sensitiveValues?: string[];
    configurationSettings?: string[];
    localCategory?: 'configuration' | 'test assertion';
  } = {},
): SafeCloudinaryDiagnostic => {
  const nodes = collectErrorNodes(error);
  const httpStatus = getHttpStatus(nodes);
  const networkCode = getNetworkCode(nodes);
  const providerErrorCode = getProviderCode(nodes);
  const sdkErrorCode = getSdkCode(nodes, networkCode, providerErrorCode);
  const rawMessage = getMessage(nodes);
  const messageLower = rawMessage.toLowerCase();
  const errorCodeText = String(providerErrorCode || sdkErrorCode || '')
    .toLowerCase()
    .replace(/[_.-]+/g, ' ');
  const errorName = nodes
    .map((node) => (typeof node.name === 'string' ? node.name : ''))
    .join(' ');

  let category: CloudinaryDiagnosticCategory = 'unknown';
  let confidence: SafeCloudinaryDiagnostic['confidence'] = 'undetermined';

  if (options.localCategory) {
    category = options.localCategory;
    confidence = 'local-confirmed';
  } else if (networkCode || /network request failed|fetch failed|socket hang up|timed out/i.test(rawMessage)) {
    category = 'network';
    confidence = networkCode ? 'provider-confirmed' : 'likely';
  } else if (
    httpStatus === 401 && /signature|signed url|delivery url/i.test(messageLower)
  ) {
    category = 'SDK implementation';
    confidence = 'likely';
  } else if (
    httpStatus === 401 ||
    /invalid api key|invalid credentials|authentication failed|unauthorized/i.test(messageLower)
  ) {
    category = 'account restriction';
    confidence = httpStatus || messageLower ? 'provider-confirmed' : 'undetermined';
  } else if (
    /unsupported feature|feature (?:is )?not (?:enabled|available|supported)|plan (?:does not|doesn't) include|upgrade required|not available on (?:the )?(?:free|current) plan/i.test(
      `${messageLower} ${errorCodeText}`,
    )
  ) {
    category = 'unsupported feature';
    confidence = 'provider-confirmed';
  } else if (/usage api reports a plan other than free/i.test(messageLower)) {
    category = 'account restriction';
    confidence = 'provider-confirmed';
  } else if (httpStatus === 403) {
    category = 'account restriction';
    confidence = 'provider-confirmed';
  } else if (
    /TypeError|ReferenceError|ERR_INVALID_ARG|ERR_INVALID_URL|ERR_DLOPEN_FAILED|MODULE_NOT_FOUND|not a function|cannot read propert/i.test(
      `${errorName} ${rawMessage} ${sdkErrorCode || ''}`,
    )
  ) {
    category = 'SDK implementation';
    confidence = 'likely';
  } else if (httpStatus === 400) {
    category = 'provider rejection or request implementation';
    confidence = 'provider-confirmed';
  } else if (httpStatus !== undefined) {
    category = 'provider rejection or request implementation';
    confidence = 'provider-confirmed';
  }

  const safeMessage = networkCode
    ? `Network request failed (${networkCode}).`
    : sanitizeCloudinaryDiagnosticMessage(
        rawMessage || (error instanceof Error ? error.message : ''),
        options.sensitiveValues,
      );

  const safeProviderCode =
    typeof providerErrorCode === 'string'
      ? sanitizeCloudinaryDiagnosticMessage(providerErrorCode, options.sensitiveValues)
      : providerErrorCode;

  return {
    operation: sanitizeCloudinaryDiagnosticMessage(operation, options.sensitiveValues),
    category,
    confidence,
    ...(httpStatus !== undefined ? { httpStatus } : {}),
    ...(safeProviderCode !== undefined
      ? { providerErrorCode: safeProviderCode }
      : {}),
    ...(sdkErrorCode ? { sdkErrorCode } : {}),
    ...(networkCode ? { networkCode } : {}),
    message: safeMessage,
    ...(options.configurationSettings?.length
      ? { configurationSettings: options.configurationSettings }
      : {}),
  };
};

export const getCloudinaryErrorHttpStatus = (error: unknown): number | undefined =>
  getHttpStatus(collectErrorNodes(error));
