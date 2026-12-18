import { Request, Response } from 'express';

import BlogV2 from '../models/BlogV2';
import OgboniBlog from '../models/OgboniBlog';
import Product from '../models/productsModel';
import { buildSitemapXml } from '../seo/sitemap';

export const getSitemap = async (
  _req: Request,
  res: Response,
): Promise<void> => {
  try {
    const [blogArticles, ogboniArticles, products] = await Promise.all([
      BlogV2.find({ published: true }).select('slug published updatedAt').lean(),
      OgboniBlog.find({ published: true })
        .select('slug published updatedAt')
        .lean(),
      Product.find({ active: { $ne: false } })
        .select('_id updatedAt')
        .lean(),
    ]);

    const sitemap = buildSitemapXml({
      blogArticles,
      ogboniArticles,
      products,
    });

    res
      .status(200)
      .set({
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, max-age=300, stale-while-revalidate=3600',
        'X-Content-Type-Options': 'nosniff',
      })
      .send(sitemap);
  } catch {
    console.error('[SEO] Unable to generate the public sitemap.');

    res
      .status(503)
      .set({
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      })
      .send('Sitemap is temporarily unavailable.');
  }
};
