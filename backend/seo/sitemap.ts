const SITE_ORIGIN = 'https://ajangbileheritage.com';

export const PUBLIC_SITEMAP_PATHS = [
  '/',
  '/about',
  '/contact',
  '/faq',
  '/ifa',
  '/ogboni',
  '/ogboni-blog',
  '/tourism',
  '/consultation',
  '/iledi-ajangbile',
  '/become-member',
  '/shop',
  '/blog',
  '/privacy',
  '/terms-of-use',
] as const;

type PublishedArticle = {
  slug?: unknown;
  published?: unknown;
  updatedAt?: unknown;
};

type PublicProduct = {
  _id?: unknown;
  active?: unknown;
  updatedAt?: unknown;
};

type SitemapEntry = {
  loc: string;
  lastmod?: string;
};

const formatLastModified = (value: unknown): string | undefined => {
  if (!(value instanceof Date) && typeof value !== 'string') {
    return undefined;
  }

  const date = value instanceof Date ? value : new Date(value);

  if (!Number.isFinite(date.getTime())) {
    return undefined;
  }

  return date.toISOString().slice(0, 10);
};

const isSafeSlug = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length <= 180 &&
  value === value.toLowerCase() &&
  /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);

const escapeXml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

const addEntry = (
  entries: Map<string, SitemapEntry>,
  path: string,
  lastmod?: string,
): void => {
  const loc = new URL(path, SITE_ORIGIN).toString();

  if (!entries.has(loc)) {
    entries.set(loc, { loc, lastmod });
  }
};

export const buildSitemapXml = (input: {
  blogArticles?: PublishedArticle[];
  ogboniArticles?: PublishedArticle[];
  products?: PublicProduct[];
} = {}): string => {
  const entries = new Map<string, SitemapEntry>();

  for (const path of PUBLIC_SITEMAP_PATHS) {
    addEntry(entries, path);
  }

  for (const article of input.blogArticles ?? []) {
    if (article.published !== true || !isSafeSlug(article.slug)) {
      continue;
    }

    addEntry(
      entries,
      `/blog/${encodeURIComponent(article.slug)}`,
      formatLastModified(article.updatedAt),
    );
  }

  for (const article of input.ogboniArticles ?? []) {
    if (article.published !== true || !isSafeSlug(article.slug)) {
      continue;
    }

    addEntry(
      entries,
      `/ogboni-blog/${encodeURIComponent(article.slug)}`,
      formatLastModified(article.updatedAt),
    );
  }

  for (const product of input.products ?? []) {
    if (
      product.active === false ||
      typeof product._id !== 'string' ||
      !/^[a-f\d]{24}$/i.test(product._id)
    ) {
      continue;
    }

    addEntry(
      entries,
      `/shop/${product._id.toLowerCase()}`,
      formatLastModified(product.updatedAt),
    );
  }

  const urls = [...entries.values()]
    .map(({ loc, lastmod }) => {
      const lastmodXml = lastmod ? `<lastmod>${lastmod}</lastmod>` : '';

      return `  <url><loc>${escapeXml(loc)}</loc>${lastmodXml}</url>`;
    })
    .join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    urls,
    '</urlset>',
    '',
  ].join('\n');
};
