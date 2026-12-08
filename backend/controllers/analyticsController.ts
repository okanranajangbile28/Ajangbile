import { Request, Response } from 'express';
import { google } from 'googleapis';
import WebsiteAnalytics from '../models/WebsiteAnalytics';
import catchAsync from '../utils/catchAsync';
import AppError from '../utils/appError';

interface GoogleAnalyticsReportData {
  range: {
    days: number;
    from: string;
    to: string;
  };
  totals: {
    activeUsers: number;
    sessions: number;
    pageViews: number;
    engagementRate: number;
  };
  topPages: {
    path: string;
    views: number;
  }[];
  realtime: {
    available: boolean;
    activeUsers: number;
    pageViews: number;
  };
}

const googleAnalyticsReportCache = new Map<
  string,
  { expiresAt: number; data: GoogleAnalyticsReportData }
>();

const toAnalyticsNumber = (value: string | null | undefined): number => {
  const parsed = Number(value ?? 0);

  return Number.isFinite(parsed) ? parsed : 0;
};

const dateInTimeZone = (date: Date, timeZone: string): string => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(
    parts
      .filter((part) => part.type !== 'literal')
      .map((part) => [part.type, part.value]),
  );

  return `${values.year}-${values.month}-${values.day}`;
};

const addCalendarDays = (date: string, days: number): string => {
  const [year, month, day] = date.split('-').map(Number);

  return new Date(Date.UTC(year, month - 1, day + days))
    .toISOString()
    .slice(0, 10);
};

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

// ======================================================
// GOOGLE ANALYTICS 4 ADMIN REPORT
// ======================================================

export const getGoogleAnalyticsReport = catchAsync(
  async (req: Request, res: Response) => {
    const requestedDays = Number(req.query.days ?? 30);
    const days =
      Number.isInteger(requestedDays) &&
      requestedDays >= 1 &&
      requestedDays <= 365
        ? requestedDays
        : 30;

    const propertyId = process.env.GA4_PROPERTY_ID?.trim();
    const serviceAccountJson = process.env.GA4_SERVICE_ACCOUNT_JSON;

    res.set('Cache-Control', 'no-store');

    if (!propertyId || !serviceAccountJson) {
      res.status(200).json({
        status: 'success',
        data: { configured: false },
      });

      return;
    }

    if (!/^\d+$/.test(propertyId)) {
      res.status(503).json({
        status: 'error',
        message: 'Google Analytics is not configured correctly.',
      });

      return;
    }

    const cacheKey = `${propertyId}:${days}`;
    const cachedReport = googleAnalyticsReportCache.get(cacheKey);

    if (cachedReport && cachedReport.expiresAt > Date.now()) {
      res.status(200).json({
        status: 'success',
        data: { configured: true, ...cachedReport.data },
      });

      return;
    }

    let credentials: {
      type?: string;
      project_id?: string;
      client_email: string;
      private_key: string;
    };

    try {
      const parsed: unknown = JSON.parse(serviceAccountJson);

      if (
        !parsed ||
        typeof parsed !== 'object' ||
        !('client_email' in parsed) ||
        typeof parsed.client_email !== 'string' ||
        !('private_key' in parsed) ||
        typeof parsed.private_key !== 'string'
      ) {
        throw new Error('Invalid Google service account configuration.');
      }

      credentials = parsed as typeof credentials;
    } catch {
      res.status(503).json({
        status: 'error',
        message: 'Google Analytics is not configured correctly.',
      });

      return;
    }

    try {
      const auth = new google.auth.GoogleAuth({
        credentials,
        scopes: ['https://www.googleapis.com/auth/analytics.readonly'],
      });

      const analyticsData = google.analyticsdata({
        version: 'v1beta',
        auth,
      });

      const property = `properties/${propertyId}`;
      // Relative dates are resolved in the GA4 property's reporting timezone.
      // Include today so recently collected traffic can appear in the admin report.
      const dateRanges = [
        {
          startDate: days === 1 ? 'today' : `${days - 1}daysAgo`,
          endDate: 'today',
        },
      ];

      const [overviewResponse, pagesResponse, realtimeResponse] =
        await Promise.all([
          analyticsData.properties.runReport({
            property,
            requestBody: {
              dateRanges,
              metrics: [
                { name: 'activeUsers' },
                { name: 'sessions' },
                { name: 'screenPageViews' },
                { name: 'engagementRate' },
              ],
            },
          }),
          analyticsData.properties.runReport({
            property,
            requestBody: {
              dateRanges,
              dimensions: [{ name: 'pagePath' }],
              metrics: [{ name: 'screenPageViews' }],
              orderBys: [
                {
                  metric: { metricName: 'screenPageViews' },
                  desc: true,
                },
              ],
              limit: '10',
            },
          }),
          analyticsData.properties
            .runRealtimeReport({
              property,
              requestBody: {
                minuteRanges: [{ startMinutesAgo: 29, endMinutesAgo: 0 }],
                metrics: [
                  { name: 'activeUsers' },
                  { name: 'screenPageViews' },
                ],
              },
            })
            .catch(() => {
              console.error('Google Analytics realtime report request failed.');
              return null;
            }),
        ]);

      const metrics = overviewResponse.data.rows?.[0]?.metricValues ?? [];
      const realtimeMetrics =
        realtimeResponse?.data.rows?.[0]?.metricValues ?? [];
      const timeZone = overviewResponse.data.metadata?.timeZone || 'UTC';
      const to = dateInTimeZone(new Date(), timeZone);
      const from = addCalendarDays(to, -(days - 1));
      const data: GoogleAnalyticsReportData = {
        range: { days, from, to },
        totals: {
          activeUsers: toAnalyticsNumber(metrics[0]?.value),
          sessions: toAnalyticsNumber(metrics[1]?.value),
          pageViews: toAnalyticsNumber(metrics[2]?.value),
          engagementRate: toAnalyticsNumber(metrics[3]?.value),
        },
        topPages: (pagesResponse.data.rows ?? []).map((row) => ({
          path: row.dimensionValues?.[0]?.value ?? '/',
          views: toAnalyticsNumber(row.metricValues?.[0]?.value),
        })),
        realtime: {
          available: Boolean(realtimeResponse),
          activeUsers: toAnalyticsNumber(realtimeMetrics[0]?.value),
          pageViews: toAnalyticsNumber(realtimeMetrics[1]?.value),
        },
      };

      googleAnalyticsReportCache.set(cacheKey, {
        expiresAt: Date.now() + 60 * 1000,
        data,
      });

      res.status(200).json({
        status: 'success',
        data: { configured: true, ...data },
      });
    } catch {
      console.error('Google Analytics report request failed.');

      res.status(503).json({
        status: 'error',
        message:
          'Google Analytics data is unavailable. Verify the Data API is enabled and the service account has Viewer access to the property.',
      });
    }
  },
);
