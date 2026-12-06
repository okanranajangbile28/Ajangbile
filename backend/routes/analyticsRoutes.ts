import express from 'express';

import { protect, restrictTo } from '../controllers/authControllers';

import {
  collectWebsiteActivity,
  getWebsiteAnalytics,
  getGoogleAnalyticsReport,
} from '../controllers/analyticsController';

const router = express.Router();

// Public endpoint for receiving permitted aggregate analytics events.
router.post('/collect', collectWebsiteActivity);

// Protected endpoint for the admin analytics dashboard.
router.get(
  '/report',
  protect,
  restrictTo('admin', 'developer'),
  getWebsiteAnalytics,
);

// Protected report sourced from Google Analytics 4.
router.get(
  '/google-report',
  protect,
  restrictTo('admin', 'developer'),
  getGoogleAnalyticsReport,
);

export default router;
