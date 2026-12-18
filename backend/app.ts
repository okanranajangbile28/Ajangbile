import path from 'path';
import express from 'express';
import morgan from 'morgan';
import helmet from 'helmet';
import mongoSanitize from 'express-mongo-sanitize';
import { JSDOM } from 'jsdom';
import createDOMPurify from 'dompurify';
import hpp from 'hpp';
import cookieParser from 'cookie-parser';
import session from 'express-session';
import compression from 'compression';
import cors from 'cors';
import rateLimit from 'express-rate-limit';

import AppError from './utils/appError';
import globalErrorHandler from './controllers/errorController';

import { protect, restrictTo } from './controllers/authControllers';

import productRouter from './routes/productRoutes';
import userRouter from './routes/userRoutes';
import blogRouter from './routes/blogRoute';
import blogV2Router from './routes/blogV2Routes';
import ogboniBlogRouter from './routes/ogboniBlogRoutes';
import membershipApplicationRouter from './routes/membershipApplicationRoutes';
import memberSignupRouter from './routes/memberSignupRoutes';
import orderRouter from './routes/orderRoute';
import ogboniRouter from './routes/ogboniRoutes';
import contactRouter from './routes/contactRoutes';
import paymentRoutes from './routes/paymentRoutes';
import consultationPaymentRoutes from './routes/consultationPaymentRoutes';
import pricingRoutes from './routes/pricingRoutes';
import analyticsRouter from './routes/analyticsRoutes';

import adminConsultationRoutes from './routes/adminConsultationRoutes';
import adminInitiationPaymentRoutes from './routes/adminInitiationPaymentRoutes';

import announcementRouter from './routes/announcementRoutes';
import soroRouter from './routes/soroRoutes';
import ilediOgboniPostRouter from './routes/ilediOgboniPostRoutes';
import seoRouter from './routes/seoRoutes';

// ======================================================
// START EXPRESS APP
// ======================================================

const app = express();

const isProduction = process.env.NODE_ENV === 'production';

app.disable('x-powered-by');

// Render reverse proxy configuration
if (isProduction) {
  app.set('trust proxy', 1);
}

// ======================================================
// SESSION SECRET VALIDATION
// ======================================================

const sessionSecret = process.env.SESSION_SECRET;

if (!sessionSecret || sessionSecret.length < 32) {
  throw new Error('SESSION_SECRET is missing or insufficiently secure.');
}

// ======================================================
// DOMPURIFY
// ======================================================

const window = new JSDOM('').window;
const DOMPurify = createDOMPurify(window);

// ======================================================
// SECURITY HEADERS
// ======================================================

app.use(helmet());

// ======================================================
// CORS
// ======================================================

const allowedOrigins = [
  'https://ajangbileheritage.com',
  'https://www.ajangbileheritage.com',
  'https://ajangbile-frontend.onrender.com',
];

const configuredOrigins = (process.env.CLIENT_URLS || process.env.CLIENT_URL || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

for (const origin of configuredOrigins) {
  if (!allowedOrigins.includes(origin)) {
    allowedOrigins.push(origin);
  }
}

if (!isProduction) {
  allowedOrigins.push('http://localhost:5173');
}

app.use(
  cors({
    origin: allowedOrigins,

    methods: ['GET', 'HEAD', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],

    credentials: true,
  }),
);

// ======================================================
// DEVELOPMENT LOGGER
// ======================================================

if (!isProduction) {
  app.use(morgan('dev'));
}

// ======================================================
// PAYMENT WEBHOOK PATHS
// ======================================================

const webhookPaths = new Set([
  '/api/order/stripe/webhook',
  '/api/payments/stripe/webhook',
  '/api/consultations/stripe/webhook',
  '/api/order/paystack/webhook',
]);

const isWebhookRequest = (requestPath: string) =>
  webhookPaths.has(requestPath.toLowerCase().replace(/\/+$/, ''));

// Browsers attach an Origin header to cross-site writes. CORS alone does not
// stop a browser from sending a request, so reject state-changing API requests
// from origins that are not allowed to use this API. Keep server-to-server
// bearer-token clients working when they do not send an Origin header, while
// requiring an Origin for requests authenticated by the browser JWT cookie.
const stateChangingMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

app.use((req, res, next) => {
  if (
    !req.path.startsWith('/api/') ||
    !stateChangingMethods.has(req.method) ||
    isWebhookRequest(req.path)
  ) {
    return next();
  }

  const origin = req.get('origin');

  if (origin && !allowedOrigins.includes(origin)) {
    return res.status(403).json({
      status: 'fail',
      message: 'Request origin is not allowed.',
    });
  }

  const hasBrowserAuthCookie = /(?:^|;\s*)(?:jwt|ajangbile\.sid)=/.test(
    req.headers.cookie || '',
  );

  if (!origin && hasBrowserAuthCookie) {
    return res.status(403).json({
      status: 'fail',
      message: 'An origin is required for browser-authenticated requests.',
    });
  }

  return next();
});

// ======================================================
// API RATE LIMITING
// ======================================================

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,

  limit: 500,

  standardHeaders: true,

  legacyHeaders: false,

  skip: (req) => isWebhookRequest(req.originalUrl.split('?')[0]),

  message: {
    status: 'fail',
    message: 'Too many requests. Please try again later.',
  },
});

app.use('/api', apiLimiter);

// ======================================================
// STATIC FILES
// ======================================================

app.use(
  express.static(path.join(__dirname, 'public'), {
    maxAge: 31557600000,
  }),
);

// ======================================================
// COMPRESSION
// ======================================================

app.use(compression());

// ======================================================
// PAYMENT WEBHOOK RAW BODY
// ======================================================

app.use((req, res, next) => {
  if (isWebhookRequest(req.path)) {
    return express.raw({
      type: 'application/json',
      limit: '1mb',
    })(req, res, next);
  }

  next();
});

// ======================================================
// BODY PARSERS
// ======================================================

app.use(
  express.json({
    limit: '10kb',
  }),
);

app.use(
  express.urlencoded({
    extended: true,
    limit: '10kb',
    parameterLimit: 100,
  }),
);

// ======================================================
// COOKIE PARSER
// ======================================================

app.use(cookieParser());

// ======================================================
// SESSION CONFIGURATION
// ======================================================

const sessionMiddleware = session({
  name: 'ajangbile.sid',

  secret: sessionSecret,

  resave: false,

  saveUninitialized: false,

  cookie: {
    secure: isProduction,
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 360000,
  },
});

app.use((req, res, next) => {
  if (isWebhookRequest(req.path)) {
    return next();
  }

  return sessionMiddleware(req, res, next);
});

// ======================================================
// PREVENT MONGO INJECTION
// ======================================================

const mongoSanitizeMiddleware = mongoSanitize();

app.use((req, res, next) => {
  if (isWebhookRequest(req.path)) {
    return next();
  }

  return mongoSanitizeMiddleware(req, res, next);
});

// ======================================================
// PREVENT HTTP PARAMETER POLLUTION
// ======================================================

const hppMiddleware = hpp({
  whitelist: [],
});

app.use((req, res, next) => {
  if (isWebhookRequest(req.path)) {
    return next();
  }

  return hppMiddleware(req, res, next);
});

// ======================================================
// SANITIZE HTML INPUT
// ======================================================

const protectedInputFields = new Set([
  'password',
  'passwordconfirm',
  'passwordcurrent',
  'currentpassword',
  'newpassword',
  'confirmpassword',
  'token',
  'resettoken',
  'accesstoken',
  'refreshtoken',
  'secret',
  'code',
  'otp',
]);

app.use((req, res, next) => {
  if (isWebhookRequest(req.path) || Buffer.isBuffer(req.body)) {
    return next();
  }

  if (req.body && typeof req.body === 'object') {
    Object.keys(req.body).forEach((key) => {
      if (
        typeof req.body[key] === 'string' &&
        !protectedInputFields.has(key.toLowerCase())
      ) {
        req.body[key] = DOMPurify.sanitize(req.body[key]);
      }
    });
  }

  next();
});

// ======================================================
// REQUEST TIMESTAMP
// ======================================================

app.use((req, res, next) => {
  req.requestTime = new Date().toISOString();
  next();
});

// ======================================================
// ROOT TEST ROUTE
// ======================================================

app.get('/', (_req, res) => {
  res.status(200).send('Backend server is running successfully!');
});

// ======================================================
// PRODUCTS
// ======================================================

app.use('/api/products', productRouter);

// ======================================================
// USERS / AUTHENTICATION
// ======================================================

app.use('/api/user', userRouter);

// ======================================================
// BLOG
// ======================================================

app.use('/api/blogs', blogRouter);

// ======================================================
// ORDERS / STRIPE / PAYPAL / PAYSTACK
// ======================================================

app.use('/api/order', orderRouter);

// ======================================================
// ILEDI OGBONI POSTS
// ======================================================

app.use('/api/ogboni/posts', ilediOgboniPostRouter);

// ======================================================
// OGBONI
// ======================================================

app.use('/api/ogboni', ogboniRouter);

// ======================================================
// CONTACT
// ======================================================

app.use('/api/contact', contactRouter);

// ======================================================
// MEMBERSHIP APPLICATIONS
// ======================================================

app.use('/api/membership-applications', membershipApplicationRouter);

// ======================================================
// ANNOUNCEMENTS
// ======================================================

app.use('/api/announcements', announcementRouter);

// ======================================================
// PUBLIC PAYMENT ROUTES
// ======================================================

app.use('/api/payments', paymentRoutes);

// ======================================================
// CONSULTATION PAYMENT ROUTES
// ======================================================

app.use('/api/consultations', consultationPaymentRoutes);

// ======================================================
// PRICING
// ======================================================

app.use('/api/pricing', pricingRoutes);

// ======================================================
// WEBSITE ANALYTICS
// ======================================================

app.use('/api/analytics', analyticsRouter);

// ======================================================
// ADMIN CONSULTATIONS
// ======================================================

app.use('/api/admin/consultations', adminConsultationRoutes);

// ======================================================
// ADMIN INITIATION PAYMENTS
// ======================================================

app.use('/api/admin/initiation-payments', adminInitiationPaymentRoutes);

// ======================================================
// SORO RSS — ADMIN AND DEVELOPER ONLY
// ======================================================

app.use('/api/soro', soroRouter);

// ======================================================
// BLOG CMS
// ======================================================

app.use('/api/blog-v2', blogV2Router);

// ======================================================
// OGBONI BLOG CMS
// ======================================================

app.use('/api/ogboni-blog', ogboniBlogRouter);

// ======================================================
// PUBLIC SEO ENDPOINTS
// ======================================================

app.use('/api/seo', seoRouter);

// ======================================================
// MEMBER SIGNUP
// ======================================================

app.use('/api/member-signup', memberSignupRouter);

// ======================================================
// UNKNOWN ROUTES
// ======================================================

app.all('*', (req, res, next) => {
  next(new AppError(`Can't find ${req.originalUrl} on this server!`, 404));
});

// ======================================================
// GLOBAL ERROR HANDLER
// ======================================================

app.use(globalErrorHandler);

export default app;
