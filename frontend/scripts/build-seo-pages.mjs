import assert from 'node:assert/strict';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createServer, loadEnv } from 'vite';

const frontendRoot = process.cwd();
const distDirectory = path.join(frontendRoot, 'dist');
const baseHtml = await readFile(path.join(distDirectory, 'index.html'), 'utf8');
const env = loadEnv('production', frontendRoot, 'VITE_');
const serverUrl = (process.env.VITE_SERVER_URL || env.VITE_SERVER_URL || '')
  .trim()
  .replace(/\/+$/, '');
const imageFallback = 'https://ajangbileheritage.com/images/ajangbile-logo.png';
const siteOrigin = 'https://ajangbileheritage.com';

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (character) => {
    const entities = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };

    return entities[character];
  });

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const upsertTag = (html, attribute, key, content) => {
  const matcher = new RegExp(
    `<meta\\b(?=[^>]*\\b${attribute}=["']${escapeRegExp(key)}["'])[^>]*\\/?\\s*>`,
    'i',
  );
  const tag = `<meta ${attribute}="${escapeHtml(key)}" content="${escapeHtml(content)}" />`;

  return matcher.test(html)
    ? html.replace(matcher, tag)
    : html.replace('</head>', `    ${tag}\n  </head>`);
};

const normalizeDescription = (value) => {
  const normalized = String(value || '').replace(/\s+/g, ' ').trim();

  if (normalized.length <= 160) {
    return normalized;
  }

  const shortened = normalized.slice(0, 157);
  const lastSpace = shortened.lastIndexOf(' ');

  return `${shortened.slice(0, lastSpace > 100 ? lastSpace : 157).trimEnd()}...`;
};

const normalizeCanonicalPath = (pathname) => {
  const pathOnly = String(pathname || '/').split(/[?#]/, 1)[0] || '/';
  const normalized = `/${pathOnly}`.replace(/^\/\/+/, '/').toLowerCase().replace(/\/+$/, '');

  return normalized || '/';
};

const canonicalUrl = (pathname) =>
  `${siteOrigin}${normalizeCanonicalPath(pathname)}`;

const serializeJsonLd = (value) =>
  JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, (character) => {
    const escapes = {
      '<': '\\u003c',
      '>': '\\u003e',
      '&': '\\u0026',
      '\u2028': '\\u2028',
      '\u2029': '\\u2029',
    };

    return escapes[character];
  });

const formatPage = (html, metadata, pathname, getJsonLd) => {
  const title = metadata.title || 'Ajangbile Heritage';
  const description = normalizeDescription(metadata.description || '');
  const canonical = canonicalUrl(pathname);
  const robots = metadata.robots || 'index, follow';
  let image = imageFallback;

  try {
    const candidate = new URL(metadata.image || imageFallback);

    if (candidate.protocol === 'https:') {
      image = candidate.toString();
    }
  } catch {
    image = imageFallback;
  }

  let output = html.replace(/<title>[^<]*<\/title>/i, `<title>${escapeHtml(title)}</title>`);
  output = upsertTag(output, 'name', 'description', description);
  output = upsertTag(output, 'name', 'robots', robots);
  output = upsertTag(output, 'property', 'og:type', metadata.openGraphType || 'website');
  output = upsertTag(output, 'property', 'og:title', title);
  output = upsertTag(output, 'property', 'og:description', description);
  output = upsertTag(output, 'property', 'og:url', canonical);
  output = upsertTag(output, 'property', 'og:site_name', 'Ajangbile Heritage');
  output = upsertTag(output, 'property', 'og:locale', 'en_NG');
  output = upsertTag(output, 'property', 'og:image', image);
  output = upsertTag(
    output,
    'property',
    'og:image:alt',
    metadata.imageAlt || 'Ajangbile Heritage',
  );
  output = upsertTag(output, 'name', 'twitter:card', 'summary_large_image');
  output = upsertTag(output, 'name', 'twitter:title', title);
  output = upsertTag(output, 'name', 'twitter:description', description);
  output = upsertTag(output, 'name', 'twitter:image', image);

  const canonicalMatcher = /<link\b(?=[^>]*\brel=["']canonical["'])[^>]*\/?\s*>/i;
  const canonicalTag = `<link rel="canonical" href="${escapeHtml(canonical)}" />`;
  output = canonicalMatcher.test(output)
    ? output.replace(canonicalMatcher, canonicalTag)
    : output.replace('</head>', `    ${canonicalTag}\n  </head>`);

  const jsonLd = serializeJsonLd(getJsonLd(metadata, canonical));
  const jsonLdTag = `<script type="application/ld+json">${jsonLd}</script>`;
  const jsonLdMatcher = /<script\b(?=[^>]*\btype=["']application\/ld\+json["'])[^>]*>[\s\S]*?<\/script>/i;
  output = jsonLdMatcher.test(output)
    ? output.replace(jsonLdMatcher, jsonLdTag)
    : output.replace('</head>', `    ${jsonLdTag}\n  </head>`);

  return output;
};

const routeMetadata = async () => {
  const vite = await createServer({
    configFile: path.join(frontendRoot, 'vite.config.ts'),
    root: frontendRoot,
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    logLevel: 'error',
  });

  try {
    return await vite.ssrLoadModule('/src/seo/SeoHead.tsx');
  } finally {
    await vite.close();
  }
};

const { PUBLIC_SEO_PATHS, STATIC_NOINDEX_PATHS, getRouteMetadata, getJsonLd, createBlogPostingSchema } =
  await routeMetadata();

const writeRouteHtml = async (routePath, metadata) => {
  const normalizedPath = normalizeCanonicalPath(routePath);
  const segments = normalizedPath.split('/').filter(Boolean);
  const destination = path.join(distDirectory, ...segments, 'index.html');
  const output = formatPage(baseHtml, metadata, normalizedPath, getJsonLd);

  await mkdir(path.dirname(destination), { recursive: true });
  await writeFile(destination, output, 'utf8');
};

const staticRoutes = [...new Set([...PUBLIC_SEO_PATHS, ...STATIC_NOINDEX_PATHS])];

for (const routePath of staticRoutes) {
  await writeRouteHtml(routePath, getRouteMetadata(routePath));
}

const fetchJson = async (resourcePath) => {
  if (!serverUrl) {
    return undefined;
  }

  const response = await fetch(`${serverUrl}${resourcePath}`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    throw new Error('A public content request failed.');
  }

  return response.json();
};

let dynamicPageCount = 0;

try {
  const [blogResponse, ogboniResponse, productResponse] = await Promise.all([
    fetchJson('/api/blog-v2'),
    fetchJson('/api/ogboni-blog'),
    fetchJson('/api/products'),
  ]);
  const publicArticles = Array.isArray(blogResponse?.blogs)
    ? blogResponse.blogs.filter(
        (article) => article?.published === true && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(article.slug || ''),
      )
    : [];
  const publicOgboniArticles = Array.isArray(ogboniResponse?.blogs)
    ? ogboniResponse.blogs.filter(
        (article) => article?.published === true && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(article.slug || ''),
      )
    : [];
  const publicProducts = Array.isArray(productResponse?.data)
    ? productResponse.data.filter(
        (product) => /^[a-f\d]{24}$/i.test(product?._id || '') && product?.active !== false,
      )
    : [];

  for (const article of publicArticles) {
    const pathname = `/blog/${article.slug}`;
    const url = canonicalUrl(pathname);
    const metadata = {
      title: `${article.title} | Ajangbile Heritage`,
      description: article.excerpt || article.title,
      canonicalPath: pathname,
      pageType: 'WebPage',
      openGraphType: 'article',
      image: article.coverImage || imageFallback,
      imageAlt: article.title,
      breadcrumbs: [
        { name: 'Home', path: '/' },
        { name: 'Blog', path: '/blog' },
        { name: article.title, path: pathname },
      ],
      jsonLd: [
        createBlogPostingSchema({
          title: article.title,
          description: article.excerpt || article.title,
          url,
          image: article.coverImage,
          author: article.author,
          datePublished: article.createdAt,
          dateModified: article.updatedAt,
        }),
      ],
    };

    await writeRouteHtml(pathname, metadata);
    dynamicPageCount += 1;
  }

  for (const article of publicOgboniArticles) {
    const pathname = `/ogboni-blog/${article.slug}`;
    const url = canonicalUrl(pathname);
    const metadata = {
      title: `${article.title} | Ogboni | Ajangbile Heritage`,
      description: article.excerpt || article.title,
      canonicalPath: pathname,
      pageType: 'WebPage',
      openGraphType: 'article',
      image: article.coverImage || imageFallback,
      imageAlt: article.title,
      breadcrumbs: [
        { name: 'Home', path: '/' },
        { name: 'COAFN', path: '/ogboni' },
        { name: article.title, path: pathname },
      ],
      jsonLd: [
        createBlogPostingSchema({
          title: article.title,
          description: article.excerpt || article.title,
          url,
          image: article.coverImage,
          author: article.author,
          datePublished: article.createdAt,
          dateModified: article.updatedAt,
        }),
      ],
    };

    await writeRouteHtml(pathname, metadata);
    dynamicPageCount += 1;
  }

  for (const product of publicProducts) {
    const pathname = `/shop/${product._id.toLowerCase()}`;
    const url = canonicalUrl(pathname);
    const image = Array.isArray(product.images)
      ? product.images.filter((candidate) => typeof candidate === 'string' && candidate.startsWith('https://'))
      : [];
    const metadata = {
      title: `${product.productName} | Ajangbile Heritage`,
      description: product.description || product.productName,
      canonicalPath: pathname,
      pageType: 'WebPage',
      image: image[0] || imageFallback,
      imageAlt: product.productName,
      breadcrumbs: [
        { name: 'Home', path: '/' },
        { name: 'Shop', path: '/shop' },
        { name: product.productName, path: pathname },
      ],
      jsonLd: [
        {
          '@type': 'Product',
          '@id': `${url}#product`,
          name: product.productName,
          description: product.description,
          ...(image.length ? { image } : {}),
          category: product.category,
          brand: { '@id': `${siteOrigin}/#organization` },
          offers: {
            '@type': 'Offer',
            url,
            price: Number(product.price).toFixed(2),
            priceCurrency: 'USD',
            availability: `https://schema.org/${
              product.totalQuantity > 0 ? 'InStock' : 'OutOfStock'
            }`,
          },
        },
      ],
    };

    await writeRouteHtml(pathname, metadata);
    dynamicPageCount += 1;
  }
} catch {
  console.warn(
    '[SEO] Dynamic article and product metadata snapshots were skipped because the public API was unavailable during this build.',
  );
}

console.log(
  `[SEO] Generated route metadata for ${staticRoutes.length} static routes and ${dynamicPageCount} published articles and active products.`,
);

const verifyRouteHtml = async (routePath, requiredText) => {
  const segments = normalizeCanonicalPath(routePath).split('/').filter(Boolean);
  const destination = path.join(distDirectory, ...segments, 'index.html');
  const html = await readFile(destination, 'utf8');

  for (const expected of requiredText) {
    assert.ok(
      html.includes(expected),
      `SEO build output for ${routePath} is missing ${expected}.`,
    );
  }
};

await verifyRouteHtml('/', [
  '<title>Ajangbile Heritage | Yoruba Heritage, Ifa and Ogboni</title>',
  '<link rel="canonical" href="https://ajangbileheritage.com/" />',
  'application/ld+json',
]);
await verifyRouteHtml('/ogboni', [
  '<title>COAFN | Confederation of Ogboni Aborigine Fraternity of Nigeria</title>',
  '<link rel="canonical" href="https://ajangbileheritage.com/ogboni" />',
  'Confederation of Ogboni Aborigine Fraternity of Nigeria',
]);
await verifyRouteHtml('/signup', [
  '<link rel="canonical" href="https://ajangbileheritage.com/signup" />',
  'content="noindex, follow"',
]);

for (const routePath of [
  '/blog/example-article',
  '/ogboni-blog/example-article',
  '/shop/507f1f77bcf86cd799439011',
]) {
  assert.notEqual(
    getRouteMetadata(routePath).robots,
    'noindex, follow',
    `Public route ${routePath} must remain indexable while its record is loading.`,
  );
}

const robotsTxt = await readFile(path.join(distDirectory, 'robots.txt'), 'utf8');
assert.match(robotsTxt, /Sitemap:\s+https:\/\/ajangbileheritage\.com\/sitemap\.xml/i);

try {
  await access(path.join(distDirectory, 'sitemap.xml'));
  throw new Error(
    'The frontend sitemap.xml must be routed to the live backend sitemap endpoint in Render.',
  );
} catch (error) {
  if (error?.code !== 'ENOENT') {
    throw error;
  }
}
