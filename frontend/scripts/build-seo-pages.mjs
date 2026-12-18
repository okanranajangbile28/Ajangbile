import assert from 'node:assert/strict';
import { access, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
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
  const normalized = String(value || '')
    .replace(/\s+/g, ' ')
    .trim();

  if (normalized.length <= 160) {
    return normalized;
  }

  const shortened = normalized.slice(0, 157);
  const lastSpace = shortened.lastIndexOf(' ');

  return `${shortened.slice(0, lastSpace > 100 ? lastSpace : 157).trimEnd()}...`;
};

const normalizeCanonicalPath = (pathname) => {
  const pathOnly = String(pathname || '/').split(/[?#]/, 1)[0] || '/';
  const normalized = `/${pathOnly}`
    .replace(/^\/\/+/, '/')
    .toLowerCase()
    .replace(/\/+$/, '');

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

  let output = html.replace(
    /<title>[^<]*<\/title>/i,
    `<title>${escapeHtml(title)}</title>`,
  );
  output = upsertTag(output, 'name', 'description', description);
  output = upsertTag(output, 'name', 'robots', robots);
  output = upsertTag(
    output,
    'property',
    'og:type',
    metadata.openGraphType || 'website',
  );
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

  const canonicalMatcher =
    /<link\b(?=[^>]*\brel=["']canonical["'])[^>]*\/?\s*>/i;
  const canonicalTag = `<link rel="canonical" href="${escapeHtml(canonical)}" />`;
  output = canonicalMatcher.test(output)
    ? output.replace(canonicalMatcher, canonicalTag)
    : output.replace('</head>', `    ${canonicalTag}\n  </head>`);

  const jsonLd = serializeJsonLd(getJsonLd(metadata, canonical));
  const jsonLdTag = `<script id="seo-json-ld" type="application/ld+json">${jsonLd}</script>`;
  const jsonLdMatcher =
    /<script\b(?=[^>]*\btype=["']application\/ld\+json["'])[^>]*>[\s\S]*?<\/script>/i;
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

const {
  PUBLIC_SEO_PATHS,
  STATIC_NOINDEX_PATHS,
  getRouteMetadata,
  getJsonLd,
  createBlogPostingSchema,
} = await routeMetadata();

const renderOgboniPage = async () => {
  const vite = await createServer({
    configFile: path.join(frontendRoot, 'vite.config.ts'),
    root: frontendRoot,
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    logLevel: 'error',
  });

  try {
    const previousLocalStorage = globalThis.localStorage;
    globalThis.localStorage = {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
      clear: () => {},
    };

    try {
      const [
        react,
        reactDomServer,
        reactRouter,
        reactRedux,
        appModule,
        storeModule,
        translationModule,
        pageModule,
      ] = await Promise.all([
        import('react'),
        import('react-dom/server'),
        import('react-router-dom'),
        import('react-redux'),
        vite.ssrLoadModule('/src/App/App.tsx'),
        vite.ssrLoadModule('/src/App/store.ts'),
        vite.ssrLoadModule('/src/translation/TranslationContext.tsx'),
        vite.ssrLoadModule('/src/pages/OgboniPage.tsx'),
      ]);
      const { createElement, StrictMode } = react;
      const tree = createElement(
        StrictMode,
        null,
        createElement(
          reactRedux.Provider,
          { store: storeModule.default },
          createElement(
            translationModule.TranslationProvider,
            { deferStoredLanguage: true },
            createElement(
              reactRouter.StaticRouter,
              { location: '/ogboni' },
              createElement(appModule.AppRoutes, {
                prerenderedOgboniPage: createElement(pageModule.default),
              }),
            ),
          ),
        ),
      );

      return reactDomServer.renderToString(tree);
    } finally {
      if (typeof previousLocalStorage === 'undefined') {
        delete globalThis.localStorage;
      } else {
        globalThis.localStorage = previousLocalStorage;
      }
    }
  } finally {
    await vite.close();
  }
};

const ogboniPageHtml = await renderOgboniPage();

const writeRouteHtml = async (routePath, metadata, options = {}) => {
  const normalizedPath = normalizeCanonicalPath(routePath);
  const segments = normalizedPath.split('/').filter(Boolean);
  const destination =
    normalizedPath === '/ogboni'
      ? path.join(distDirectory, 'seo-snapshots', 'ogboni.html')
      : path.join(distDirectory, ...segments, 'index.html');
  let html = baseHtml;

  if (options.prerenderedBody) {
    const rootMarkup = `<div id="root" data-prerendered-path="${escapeHtml(normalizedPath)}">${options.prerenderedBody}</div>`;
    const rootMatcher = /<div\s+id="root"><\/div>/i;

    assert.match(
      html,
      rootMatcher,
      'The Vite entry HTML must contain an empty root element.',
    );
    html = html.replace(rootMatcher, rootMarkup);
  }

  const output = formatPage(html, metadata, normalizedPath, getJsonLd);

  await mkdir(path.dirname(destination), { recursive: true });
  await writeFile(destination, output, 'utf8');
};

const staticRoutes = [
  ...new Set([...PUBLIC_SEO_PATHS, ...STATIC_NOINDEX_PATHS]),
];

for (const routePath of staticRoutes) {
  await writeRouteHtml(
    routePath,
    getRouteMetadata(routePath),
    routePath === '/ogboni' ? { prerenderedBody: ogboniPageHtml } : {},
  );
}

let dynamicPageCount = 0;
const snapshotEndpoints = [
  { path: '/api/blog-v2', valid: (data) => Array.isArray(data?.blogs) },
  { path: '/api/ogboni-blog', valid: (data) => Array.isArray(data?.blogs) },
  { path: '/api/products', valid: (data) => Array.isArray(data?.data) },
];
const requireDynamicSnapshots =
  process.env.SEO_REQUIRE_DYNAMIC_SNAPSHOTS?.trim().toLowerCase() === 'true';
const snapshotResults = await Promise.all(
  snapshotEndpoints.map(async ({ path: endpointPath, valid }) => {
    try {
      if (!serverUrl) {
        throw new Error('VITE_SERVER_URL is not configured.');
      }

      const response = await fetch(`${serverUrl}${endpointPath}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(90000),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = await response.json();

      if (!valid(data)) {
        throw new Error('Unexpected public API response shape.');
      }

      return { endpointPath, data };
    } catch (error) {
      let reason = 'request failed before a valid response was received';
      const causeCode =
        typeof error === 'object' && error !== null && 'cause' in error
          ? error.cause?.code
          : undefined;

      if (error instanceof Error && /^HTTP \d{3}$/.test(error.message)) {
        reason = error.message;
      } else if (error instanceof Error && error.name === 'TimeoutError') {
        reason = 'request timed out after 90 seconds';
      } else if (
        typeof causeCode === 'string' &&
        /^[A-Z0-9_]{1,32}$/.test(causeCode)
      ) {
        reason = `network connection failed (${causeCode})`;
      } else if (
        error instanceof Error &&
        error.message === 'VITE_SERVER_URL is not configured.'
      ) {
        reason = 'VITE_SERVER_URL is not configured for the build';
      } else if (
        error instanceof Error &&
        error.message === 'Unexpected public API response shape.'
      ) {
        reason = error.message;
      }

      console.warn(
        `[SEO] Dynamic snapshots for ${endpointPath} were skipped because ${reason}. This does not distinguish a build-network restriction from a production API outage.`,
      );

      return { endpointPath, error };
    }
  }),
);

const snapshotFailures = snapshotResults.filter((result) => result.error);

if (requireDynamicSnapshots && snapshotFailures.length > 0) {
  throw new Error(
    `[SEO] SEO_REQUIRE_DYNAMIC_SNAPSHOTS=true and ${snapshotFailures.length} public content endpoint(s) did not return valid data.`,
  );
}

const snapshotData = new Map(
  snapshotResults
    .filter((result) => result.data)
    .map((result) => [result.endpointPath, result.data]),
);
const articleSlugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const uniquePublishedArticles = (articles) => {
  const seenSlugs = new Set();

  return articles.filter((article) => {
    const slug = typeof article?.slug === 'string' ? article.slug : '';
    const validArticle =
      article?.published === true &&
      articleSlugPattern.test(slug) &&
      typeof article.title === 'string' &&
      article.title.trim().length > 0 &&
      !seenSlugs.has(slug);

    if (validArticle) {
      seenSlugs.add(slug);
    }

    return validArticle;
  });
};
const blogResponse = snapshotData.get('/api/blog-v2');
const ogboniResponse = snapshotData.get('/api/ogboni-blog');
const productResponse = snapshotData.get('/api/products');
const publicArticles = uniquePublishedArticles(blogResponse?.blogs || []);
const publicOgboniArticles = uniquePublishedArticles(
  ogboniResponse?.blogs || [],
);
const publicProducts = (productResponse?.data || []).filter(
  (product) =>
    /^[a-f\d]{24}$/i.test(product?._id || '') &&
    product?.active !== false &&
    typeof product?.productName === 'string' &&
    product.productName.trim().length > 0 &&
    Number.isFinite(Number(product?.price)) &&
    Number(product.price) >= 0,
);

if (productResponse) {
  const ignoredProducts = productResponse.data.length - publicProducts.length;

  if (ignoredProducts > 0) {
    console.warn(
      `[SEO] ${ignoredProducts} product record(s) were excluded from metadata snapshots because they are inactive or lack valid public metadata fields.`,
    );
  }
}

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
    ? product.images.filter(
        (candidate) =>
          typeof candidate === 'string' && candidate.startsWith('https://'),
      )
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
        description: product.description || product.productName,
        ...(image.length ? { image } : {}),
        ...(product.category ? { category: product.category } : {}),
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

console.log(
  `[SEO] Generated route metadata for ${staticRoutes.length} static routes and ${dynamicPageCount} published articles and active products.`,
);

const verifyRouteHtml = async (routePath, requiredText) => {
  const normalizedPath = normalizeCanonicalPath(routePath);
  const segments = normalizedPath.split('/').filter(Boolean);
  const destination =
    normalizedPath === '/ogboni'
      ? path.join(distDirectory, 'seo-snapshots', 'ogboni.html')
      : path.join(distDirectory, ...segments, 'index.html');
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
  '<title>Confederation of Ogboni Aborigine Fraternity of Nigeria | COAFN</title>',
  '<link rel="canonical" href="https://ajangbileheritage.com/ogboni" />',
  'Confederation of Ogboni Aborigine Fraternity of Nigeria',
  'data-prerendered-path="/ogboni"',
  'src="/images/ogboni-elders.jpg"',
  'About COAFN and Ajangbile Heritage',
  'Iledi Ajangbile members&#x27; portal',
  'Ogboni Articles',
  'Our Core Values',
  'Wisdom',
  'Integrity',
  'Growth',
  'Unity',
]);

const prerenderedOgboniHtml = await readFile(
  path.join(distDirectory, 'seo-snapshots', 'ogboni.html'),
  'utf8',
);
assert.ok(
  !prerenderedOgboniHtml.includes('/src/assets/'),
  'COAFN HTML must not contain Vite development asset URLs.',
);
const jsonLdMatch = prerenderedOgboniHtml.match(
  /<script\b(?=[^>]*\bid="seo-json-ld")(?=[^>]*\btype="application\/ld\+json")[^>]*>([\s\S]*?)<\/script>/i,
);
assert.ok(
  jsonLdMatch,
  'COAFN page must include one identifiable JSON-LD script.',
);
const coafnGraph = JSON.parse(jsonLdMatch[1])['@graph'];
const coafnId = 'https://ajangbileheritage.com/ogboni#organization';
const ajangbileNode = coafnGraph.find(
  (node) => node['@id'] === 'https://ajangbileheritage.com/#organization',
);
const coafnNode = coafnGraph.find((node) => node['@id'] === coafnId);
const coafnPageNode = coafnGraph.find(
  (node) => node['@id'] === 'https://ajangbileheritage.com/ogboni#webpage',
);
assert.equal(coafnGraph.filter((node) => node['@id'] === coafnId).length, 1);
assert.equal(
  ajangbileNode?.department,
  undefined,
  'Do not classify COAFN as a department without administrator confirmation.',
);
assert.equal(
  coafnNode?.name,
  'Confederation of Ogboni Aborigine Fraternity of Nigeria',
);
assert.equal(coafnNode?.alternateName, 'COAFN');
assert.equal(coafnNode?.url, 'https://ajangbileheritage.com/ogboni');
assert.equal(
  coafnNode?.logo?.url,
  'https://ajangbileheritage.com/images/coafn-logo.png',
);
assert.equal(coafnPageNode?.about?.['@id'], coafnId);
assert.equal(coafnPageNode?.mainEntity?.['@id'], coafnId);
assert.equal(
  coafnPageNode?.publisher?.['@id'],
  'https://ajangbileheritage.com/#organization',
);
assert.equal(
  coafnPageNode?.relatedLink,
  'https://ajangbileheritage.com/ogboni-membership-check',
);
assert.ok(
  coafnGraph.some((node) => node['@type'] === 'BreadcrumbList'),
  'COAFN JSON-LD must include a breadcrumb list.',
);
assert.ok(
  !coafnGraph.some(
    (node) => node.parentOrganization || node.memberOf || node.owns,
  ),
  'COAFN JSON-LD must not imply unverified ownership or parentage.',
);
await verifyRouteHtml('/signup', [
  '<link rel="canonical" href="https://ajangbileheritage.com/signup" />',
  'content="noindex, follow"',
]);

for (const routePath of [
  '/ogboni-membership-check',
  '/iledi-ajangbile',
  '/become-member',
]) {
  const routeHtmlPath = path.join(
    distDirectory,
    ...routePath.split('/').filter(Boolean),
    'index.html',
  );
  const routeHtml = await readFile(routeHtmlPath, 'utf8');

  assert.ok(
    routeHtml.includes('content="noindex, follow"'),
    `${routePath} must be noindex in its initial HTML.`,
  );
  assert.ok(
    !PUBLIC_SEO_PATHS.includes(routePath),
    `${routePath} must not be listed as an indexable public SEO route.`,
  );
}

assert.ok(STATIC_NOINDEX_PATHS.includes('/iledi-ajangbile'));
assert.ok(STATIC_NOINDEX_PATHS.includes('/become-member'));

for (const routePath of STATIC_NOINDEX_PATHS) {
  const routeHtmlPath = path.join(
    distDirectory,
    ...routePath.split('/').filter(Boolean),
    'index.html',
  );
  const routeHtml = await readFile(routeHtmlPath, 'utf8');

  assert.ok(
    routeHtml.includes('content="noindex, follow"'),
    `${routePath} must be noindex in its initial HTML.`,
  );
  assert.ok(
    !PUBLIC_SEO_PATHS.includes(routePath),
    `${routePath} must be excluded from indexable public SEO routes.`,
  );
}

const membershipCheckSource = await readFile(
  path.join(frontendRoot, 'src', 'pages', 'OgboniMembershipCheck.tsx'),
  'utf8',
);
assert.ok(membershipCheckSource.includes('Are You an Ogboni Member?'));
assert.ok(
  membershipCheckSource.includes(
    'Please confirm your membership status to continue. Select the option',
  ),
  'The existing membership-check instructions must remain unchanged.',
);
assert.ok(
  membershipCheckSource.includes('to="/iledi-ajangbile"') &&
    membershipCheckSource.includes('Yes, I am an Ogboni member'),
  'The existing Yes membership-check destination must remain unchanged.',
);
assert.ok(
  membershipCheckSource.includes('to="/become-member"') &&
    membershipCheckSource.includes('No, I want to become a member'),
  'The existing No membership-check destination must remain unchanged.',
);
assert.ok(
  membershipCheckSource.includes(
    'Membership applications and account access remain subject to',
  ),
  'The existing administrative-review notice must remain present.',
);

const ogboniPageSource = await readFile(
  path.join(frontendRoot, 'src', 'pages', 'OgboniPage.tsx'),
  'utf8',
);
assert.ok(!ogboniPageSource.includes('to="/iledi-ajangbile"'));
assert.ok(ogboniPageSource.includes('to="/ogboni-membership-check"'));
assert.ok(
  (ogboniPageSource.match(/to="\/ogboni-membership-check"/g) || []).length >=
    2,
  'Public Login and Apply buttons must use the membership-check workflow.',
);

for (const [sourcePath, forbiddenPattern] of [
  [
    'src/pages/OgboniLoginPage.tsx',
    /localStorage\.setItem\(["']ogboniMember["']/,
  ],
  [
    'src/pages/OgboniEditProfile.tsx',
    /localStorage\.setItem\(["']ogboniMember["']/,
  ],
  [
    'src/pages/OgboniCommunityHome.tsx',
    /localStorage\.getItem\(["']ogboniMember["']/,
  ],
  [
    'src/features/userFeature/user/OgboniMemberRoutes.tsx',
    /localStorage\.setItem\(["']ogboniMember["']/,
  ],
]) {
  const source = await readFile(path.join(frontendRoot, sourcePath), 'utf8');
  assert.ok(
    !forbiddenPattern.test(source),
    `Verified member profile data must not be persisted in localStorage: ${sourcePath}`,
  );
}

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

for (const routePath of [
  '/member-directory/507f1f77bcf86cd799439011',
  '/ogboni-reset-password/opaque-token',
  '/admin-reset-password/opaque-token',
]) {
  assert.equal(
    getRouteMetadata(routePath).robots,
    'noindex, follow',
    `Private dynamic route ${routePath} must remain noindex.`,
  );
}

const robotsTxt = await readFile(
  path.join(distDirectory, 'robots.txt'),
  'utf8',
);
assert.match(
  robotsTxt,
  /Sitemap:\s+https:\/\/ajangbileheritage\.com\/sitemap\.xml/i,
);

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

const listFiles = async (directory) => {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const entryPath = path.join(directory, entry.name);
      return entry.isDirectory() ? listFiles(entryPath) : [entryPath];
    }),
  );

  return nested.flat();
};

const distributedFiles = await listFiles(distDirectory);
const learningContentMarkers = [
  'The Character, Responsibility & Legacy of an Ogboni',
  'When others are overwhelmed by anger, fear or confusion',
  'The Ajangbile Heritage is a responsibility entrusted',
];

for (const filePath of distributedFiles.filter((file) =>
  /\.(?:html|js)$/i.test(file),
)) {
  const fileContents = await readFile(filePath, 'utf8');

  for (const marker of learningContentMarkers) {
    assert.ok(
      !fileContents.includes(marker),
      `Member-only learning copy must not ship in public frontend assets: ${path.relative(distDirectory, filePath)}`,
    );
  }
}
