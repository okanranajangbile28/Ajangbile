/**
 * Ajangbile Heritage
 * Public pages eligible for Google Analytics tracking.
 *
 * Private, admin, payment, and membership portal
 * routes are excluded by default.
 */

const PUBLIC_EXACT_PATHS = new Set([
  "/",
  "/blog",
  "/shop",
  "/about",
  "/contact",
  "/faq",
  "/ifa",
  "/ogboni",
  "/tourism",
  "/consultation",
  "/iledi-ajangbile",
  "/become-member",
  "/privacy",
  "/terms-of-use",
]);

const PUBLIC_DETAIL_ROUTES = [
  /^\/blog\/[^/]+$/,
  /^\/ogboni-blog\/[^/]+$/,
  /^\/shop\/[^/]+$/,
];

export function isPublicAnalyticsPage(pathname: string): boolean {
  const normalizedPath = pathname.toLowerCase().replace(/\/+$/, "") || "/";

  if (PUBLIC_EXACT_PATHS.has(normalizedPath)) {
    return true;
  }

  return PUBLIC_DETAIL_ROUTES.some((pattern) => pattern.test(normalizedPath));
}
