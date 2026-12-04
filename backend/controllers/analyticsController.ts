import { Request, Response } from 'express';
import WebsiteAnalytics from '../models/WebsiteAnalytics';
import catchAsync from '../utils/catchAsync';
import AppError from '../utils/appError';

const allowedEvents = new Set([
  'page_view',
  'blog_view',
  'product_view',
  'whatsapp_click',
  'phone_click',
  'enquiry_click',
  'outbound_click',
  'custom_click',
]);

const allowedExactPaths = new Set([
  '/',
  '/blog',
  '/shop',
  '/about',
  '/contact',
  '/faq',
  '/ifa',
  '/ogboni',
  '/tourism',
  '/consultation',
  '/iledi-ajangbile',
  '/become-member',
  '/privacy',
  '/terms-of-use',
]);

function normalizePublicPath(input: unknown): string | null {
  if (typeof input !== 'string' || input.length > 180) {
    return null;
  }

  const path = input
    .split('?')[0]
    .split('#')[0]
    .trim()
    .replace(/\/{2,}/g, '/');

  if (!path.startsWith('/') || path.startsWith('//')) {
    return null;
  }

  const normalized = path.toLowerCase().replace(/\/$/, '') || '/';

  const allowedDetail = /^\/(blog|ogboni-blog|shop)\/[a-z0-9-]{1,120}$/.test(
    normalized,
  );

  return allowedExactPaths.has(normalized) || allowedDetail ? normalized : null;
}

// ======================================================
// COLLECT WEBSITE ACTIVITY
// ======================================================

export const collectWebsiteActivity = catchAsync(
  async (req: Request, res: Response) => {
    const { path: rawPath, event, consent } = req.body ?? {};

    const path = normalizePublicPath(rawPath);

    if (!path || typeof event !== 'string' || !allowedEvents.has(event)) {
      throw new AppError('Invalid analytics event.', 400);
    }

    if (consent !== 'accepted' && consent !== 'rejected') {
      throw new AppError('Invalid consent state.', 400);
    }

    // Rejected-consent collection stays disabled unless explicitly enabled
    // after the applicable privacy requirements have been reviewed.
    if (
      consent === 'rejected' &&
      process.env.ANALYTICS_REJECTED_AGGREGATE_ENABLED !== 'true'
    ) {
      res.status(204).send();
      return;
    }

    const day = new Date().toISOString().slice(0, 10);

    await WebsiteAnalytics.updateOne(
      {
        day,
        path,
        event,
        consent,
      },
      {
        $inc: { count: 1 },
        $setOnInsert: {
          day,
          path,
          event,
          consent,
        },
      },
      {
        upsert: true,
      },
    );

    res.status(204).send();
  },
);

// ======================================================
// ADMIN ANALYTICS REPORT
// ======================================================

export const getWebsiteAnalytics = catchAsync(
  async (req: Request, res: Response) => {
    const range = Number(req.query.days ?? 30);

    const days =
      Number.isInteger(range) && range >= 1 && range <= 365 ? range : 30;

    const from = new Date();

    from.setUTCHours(0, 0, 0, 0);
    from.setUTCDate(from.getUTCDate() - (days - 1));

    const fromDay = from.toISOString().slice(0, 10);
    const toDay = new Date().toISOString().slice(0, 10);

    const [totals, daily, pages, interactions] = await Promise.all([
      WebsiteAnalytics.aggregate([
        {
          $match: {
            day: { $gte: fromDay, $lte: toDay },
          },
        },
        {
          $group: {
            _id: '$event',
            total: { $sum: '$count' },
          },
        },
      ]),

      WebsiteAnalytics.aggregate([
        {
          $match: {
            day: { $gte: fromDay, $lte: toDay },
          },
        },
        {
          $group: {
            _id: {
              day: '$day',
              consent: '$consent',
            },
            total: { $sum: '$count' },
          },
        },
        {
          $sort: { '_id.day': 1 },
        },
      ]),

      WebsiteAnalytics.aggregate([
        {
          $match: {
            day: { $gte: fromDay, $lte: toDay },
            event: {
              $in: ['page_view', 'blog_view', 'product_view'],
            },
          },
        },
        {
          $group: {
            _id: '$path',
            total: { $sum: '$count' },
          },
        },
        {
          $sort: { total: -1 },
        },
        {
          $limit: 20,
        },
      ]),

      WebsiteAnalytics.aggregate([
        {
          $match: {
            day: { $gte: fromDay, $lte: toDay },
            event: {
              $nin: ['page_view', 'blog_view', 'product_view'],
            },
          },
        },
        {
          $group: {
            _id: '$event',
            total: { $sum: '$count' },
          },
        },
        {
          $sort: { total: -1 },
        },
      ]),
    ]);

    const totalFor = (event: string): number =>
      totals.find((item) => item._id === event)?.total ?? 0;

    res.set('Cache-Control', 'no-store');

    res.status(200).json({
      status: 'success',

      data: {
        range: {
          days,
          from: fromDay,
          to: toDay,
        },

        totals: {
          pageViews:
            totalFor('page_view') +
            totalFor('blog_view') +
            totalFor('product_view'),

          blogViews: totalFor('blog_view'),

          productViews: totalFor('product_view'),

          interactions: interactions.reduce((sum, item) => sum + item.total, 0),
        },

        daily: daily.map((item) => ({
          day: item._id.day,
          consent: item._id.consent,
          count: item.total,
        })),

        topPages: pages.map((item) => ({
          path: item._id,
          views: item.total,
        })),

        interactions: interactions.map((item) => ({
          event: item._id,
          count: item.total,
        })),

        privacy: {
          visitorProfilesCreated: false,
          persistentVisitorIdentifiersStored: false,

          rejectedConsentCollectionEnabled:
            process.env.ANALYTICS_REJECTED_AGGREGATE_ENABLED === 'true',

          note: 'Counts are aggregate event totals, not unique visitor counts.',
        },
      },
    });
  },
);
