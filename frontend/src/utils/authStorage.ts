const sessionKeys = ['token', 'accessToken', 'ogboniToken', 'user', 'ogboniMember'];

const isUsableBearerToken = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length <= 8192 &&
  /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value);

export const getApiBaseUrl = (): string => {
  const configuredServer = import.meta.env.VITE_SERVER_URL?.trim();
  const server = configuredServer || 'https://ajangbile.onrender.com';
  return `${server.replace(/\/+$/, '')}/api`;
};

const getBrowserStorage = (kind: 'localStorage' | 'sessionStorage') => {
  if (typeof window === 'undefined') return null;

  try {
    return window[kind];
  } catch {
    return null;
  }
};

export const migrateLegacyAuthStorage = (): void => {
  const localStorage = getBrowserStorage('localStorage');
  const sessionStorage = getBrowserStorage('sessionStorage');

  if (!localStorage || !sessionStorage) return;

  for (const key of sessionKeys) {
    try {
      if (key === 'token' || key === 'accessToken' || key === 'ogboniToken') {
        if (sessionStorage.getItem(key) === null) {
          const legacyValue = localStorage.getItem(key);
          if (isUsableBearerToken(legacyValue)) {
            sessionStorage.setItem(key, legacyValue);
          }
        }
      }
      localStorage.removeItem(key);
      if (key === 'user' || key === 'ogboniMember') {
        sessionStorage.removeItem(key);
      }
    } catch {
      // Authentication remains server-verified when browser storage is blocked.
    }
  }
};

export const getStoredAuthToken = (key: 'token' | 'ogboniToken' | 'accessToken') => {
  migrateLegacyAuthStorage();

  try {
    const token = getBrowserStorage('sessionStorage')?.getItem(key) ?? null;
    return isUsableBearerToken(token) ? token : null;
  } catch {
    return null;
  }
};

export const getBearerAuthHeaders = (
  key: 'token' | 'ogboniToken' | 'accessToken',
): Record<string, string> => {
  const token = getStoredAuthToken(key);
  return token ? { Authorization: `Bearer ${token}` } : {};
};

export const getApiAuthConfig = (
  key: 'token' | 'ogboniToken' | 'accessToken' = 'token',
) => ({
  headers: getBearerAuthHeaders(key),
  withCredentials: true,
});

export const setStoredAuthToken = (
  key: 'token' | 'ogboniToken' | 'accessToken',
  token: string,
): void => {
  if (!isUsableBearerToken(token)) return;

  const sessionStorage = getBrowserStorage('sessionStorage');
  const localStorage = getBrowserStorage('localStorage');

  try {
    sessionStorage?.setItem(key, token);
    localStorage?.removeItem(key);
  } catch {
    // The HttpOnly cookie remains the primary authentication mechanism.
  }
};

export const removeStoredAuthToken = (
  key: 'token' | 'ogboniToken' | 'accessToken',
): void => {
  try {
    getBrowserStorage('sessionStorage')?.removeItem(key);
    getBrowserStorage('localStorage')?.removeItem(key);
  } catch {
    // The server continues to enforce expiry and account authorization.
  }
};

export const removeSessionScopedValue = (key: 'user' | 'ogboniMember') => {
  try {
    getBrowserStorage('sessionStorage')?.removeItem(key);
    getBrowserStorage('localStorage')?.removeItem(key);
  } catch {
    // These values are convenience data and can be reloaded from the server.
  }
};

export const clearStoredAuthSession = (key: 'token' | 'ogboniToken') => {
  removeStoredAuthToken(key);
  removeSessionScopedValue(key === 'token' ? 'user' : 'ogboniMember');
};
