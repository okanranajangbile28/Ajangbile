import axios from 'axios';
import {
  getApiBaseUrl,
  getStoredAuthToken,
} from './authStorage';

const serverOrigin =
  typeof window === 'undefined' ? null : new URL(getApiBaseUrl()).origin;

const getAuthStorageKey = (pathname: string, method: string) => {
  const path = pathname.replace(/\/+$/, '') || '/';
  const requestMethod = method.toUpperCase();

  if (
    /^\/api\/ogboni\/(session|learning|directory)(?:\/|$)/i.test(path) ||
    /^\/api\/ogboni\/update-profile(?:\/|$)/i.test(path)
  ) {
    return 'ogboniToken' as const;
  }

  if (
    path === '/api/announcements' ||
    path === '/api/announcements/member-events'
  ) {
    return 'ogboniToken' as const;
  }

  if (
    path === '/api/ogboni/posts' &&
    requestMethod === 'GET'
  ) {
    return 'ogboniToken' as const;
  }

  if (
    /^\/api\/ogboni\/posts\/[a-f\d]{24}\/(like|comments)$/i.test(path) ||
    /^\/api\/ogboni\/posts\/[a-f\d]{24}\/comments\/[a-f\d]{24}$/i.test(
      path,
    )
  ) {
    return 'ogboniToken' as const;
  }

  return 'token' as const;
};

axios.interceptors.request.use((config) => {
  if (!serverOrigin) return config;

  try {
    const requestUrl = new URL(
      config.url || '',
      config.baseURL || window.location.origin,
    );

    if (requestUrl.origin === serverOrigin) {
      config.withCredentials = true;

      const authorizationAlreadySet = Boolean(
        config.headers?.Authorization || config.headers?.authorization,
      );

      if (!authorizationAlreadySet) {
        const token = getStoredAuthToken(
          getAuthStorageKey(requestUrl.pathname, config.method || 'GET'),
        );

        if (token) {
          config.headers = config.headers || {};
          config.headers.Authorization = `Bearer ${token}`;
        }
      }
    }
  } catch {
    // Leave malformed or non-API requests unchanged.
  }

  return config;
});
