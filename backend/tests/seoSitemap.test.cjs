const test = require('node:test');
const assert = require('node:assert/strict');

const { PUBLIC_SITEMAP_PATHS, buildSitemapXml } = require('../dist/seo/sitemap');
const BlogV2 = require('../dist/models/BlogV2').default;
const OgboniBlog = require('../dist/models/OgboniBlog').default;
const Product = require('../dist/models/productsModel').default;
const seoRouter = require('../dist/routes/seoRoutes').default;
const { getSitemap } = require('../dist/controllers/seoController');

test('the sitemap includes canonical public pages and the COAFN page', () => {
  const xml = buildSitemapXml();

  assert.match(xml, /<loc>https:\/\/ajangbileheritage\.com\/ogboni<\/loc>/);
  assert.match(xml, /<loc>https:\/\/ajangbileheritage\.com\/faq<\/loc>/);
  assert.ok(PUBLIC_SITEMAP_PATHS.includes('/ogboni'));
  assert.doesNotMatch(xml, /\/admin|\/signup|\/checkout|\/member-directory/);
  for (const privatePath of [
    '/ogboni-membership-check',
    '/iledi-ajangbile',
    '/become-member',
    '/login',
    '/signup',
    '/ogboni-dashboard',
    '/ogboni-community',
    '/events',
    '/checkout',
  ]) {
    assert.ok(!PUBLIC_SITEMAP_PATHS.includes(privatePath), privatePath);
    assert.doesNotMatch(xml, new RegExp(privatePath.replaceAll('/', '\\/')));
  }
});

test('the sitemap includes only published articles and active products', () => {
  const xml = buildSitemapXml({
    blogArticles: [
      {
        slug: 'public-article',
        published: true,
        updatedAt: new Date('2026-12-17T10:00:00.000Z'),
      },
      { slug: 'draft-article', published: false },
      { slug: 'invalid/slug', published: true },
    ],
    ogboniArticles: [
      { slug: 'public-ogboni-article', published: true },
      { slug: 'private-ogboni-draft', published: false },
    ],
    products: [
      { _id: '507f1f77bcf86cd799439011', updatedAt: '2026-12-16T00:00:00Z' },
      { _id: '507f1f77bcf86cd799439012', active: false },
      { _id: 'invalid-id' },
    ],
  });

  assert.match(xml, /\/blog\/public-article<\/loc>/);
  assert.match(xml, /<lastmod>2026-12-17<\/lastmod>/);
  assert.match(xml, /\/ogboni-blog\/public-ogboni-article<\/loc>/);
  assert.match(xml, /\/shop\/507f1f77bcf86cd799439011<\/loc>/);
  assert.doesNotMatch(xml, /draft-article|private-ogboni-draft|invalid%2Fslug/);
  assert.doesNotMatch(xml, /507f1f77bcf86cd799439012|invalid-id/);
});

test('the sitemap safely escapes URL content and skips invalid modification dates', () => {
  const xml = buildSitemapXml({
    blogArticles: [
      { slug: 'title-with-dash', published: true, updatedAt: 'not-a-date' },
    ],
  });

  assert.match(xml, /<loc>https:\/\/ajangbileheritage\.com\/blog\/title-with-dash<\/loc>/);
  assert.doesNotMatch(xml, /<lastmod>Invalid Date<\/lastmod>/);
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(xml, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
});

test('the public sitemap route returns XML and queries only publishable records', async () => {
  const originalFinds = [BlogV2.find, OgboniBlog.find, Product.find];
  const query = (records) => ({
    select() {
      return this;
    },
    lean() {
      return Promise.resolve(records);
    },
  });

  BlogV2.find = (filter) => {
    assert.deepEqual(filter, { published: true });
    return query([{ slug: 'published-blog', published: true }]);
  };
  OgboniBlog.find = (filter) => {
    assert.deepEqual(filter, { published: true });
    return query([{ slug: 'published-ogboni', published: true }]);
  };
  Product.find = (filter) => {
    assert.deepEqual(filter, { active: { $ne: false } });
    return query([{ _id: '507f1f77bcf86cd799439011' }]);
  };

  try {
    assert.ok(
      seoRouter.stack.some(
        (layer) => layer.route?.path === '/sitemap.xml' && layer.route.methods.get,
      ),
    );

    const response = {
      statusCode: 0,
      headers: {},
      body: '',
      status(code) {
        this.statusCode = code;
        return this;
      },
      set(headers) {
        this.headers = headers;
        return this;
      },
      send(body) {
        this.body = body;
        return this;
      },
    };

    await getSitemap({}, response);

    assert.equal(response.statusCode, 200);
    assert.match(response.headers['Content-Type'], /application\/xml/);
    assert.match(response.body, /\/blog\/published-blog<\/loc>/);
    assert.match(response.body, /\/ogboni-blog\/published-ogboni<\/loc>/);
    assert.match(response.body, /\/shop\/507f1f77bcf86cd799439011<\/loc>/);
  } finally {
    [BlogV2.find, OgboniBlog.find, Product.find] = originalFinds;
  }
});
